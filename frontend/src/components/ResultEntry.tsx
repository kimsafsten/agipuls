"use client";

import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import ConnectionNotice from "@/components/ConnectionNotice";
import FinishClassButton from "@/components/FinishClassButton";
import ReferenceTime, { REFERENCE_TIME_WARNING } from "@/components/ReferenceTime";
import ResultControls,{ type ResultAction } from "@/components/ResultControls";
import SortableList from "@/components/SortableList";
import Struck from "@/components/Struck";
import { ApiError, apiFetch, NetworkError } from "@/lib/api";
import { CLASS_STATUS } from "@/lib/classEnums";
import { formatSeconds, parseDecimal } from "@/lib/parseDecimal";
import type { ClassResultsDto, ResultClassInfoDto, ResultDto, ResultEntryDto } from "@/lib/secretary";
import { hasUnsavedChanges, setUnsavedChanges } from "@/lib/unsavedChanges";
import { useBackButtonGuard } from "@/lib/useBackButtonGuard";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { useMoveEntry } from "@/lib/useMoveEntry";

const NOT_ARRIVED = 1;

function savedTimeText(entry: ResultEntryDto): string {
  const seconds = entry.result?.timeSeconds;
  return seconds === null || seconds === undefined ? "" : formatSeconds(seconds);
}

// A disqualified run or a dog that hasn't arrived takes no time, so one typed before that is kept
// aside: it comes back if that is undone.
function typedTime(entry: ResultEntryDto, drafts: Record<string, string>): string | undefined {
  const takesNoTime = entry.result?.isDisqualified || entry.result?.attendanceStatus === NOT_ARRIVED;
  return takesNoTime ? undefined : drafts[entry.entryId];
}

// Compared by value, so typing "32,5" over a saved 32.50 is not reported as an unsaved change.
function hasUnsavedTime(entry: ResultEntryDto, drafts: Record<string, string>): boolean {
  const draft = typedTime(entry, drafts)?.trim();
  if (draft === undefined) return false;
  const saved = entry.result?.timeSeconds ?? null;
  if (draft === "") return saved !== null;
  return parseDecimal(draft) !== saved;
}

// Still to be finished: not completed, not disqualified, not struck and actually there.
function isUnscored(entry: ResultEntryDto): boolean {
  const r = entry.result;
  return !entry.isStruck && r !== null && !r.isCompleted && !r.isDisqualified && r.attendanceStatus !== NOT_ARRIVED;
}

// The next dog to score after `currentId` in running order, wrapping around to one that was skipped.
function nextUnscored(entries: ResultEntryDto[], currentId: string): ResultEntryDto | undefined {
  const index = entries.findIndex((e) => e.entryId === currentId);
  return [...entries.slice(index + 1), ...entries.slice(0, index)].find(isUnscored);
}

function statusText(entry: ResultEntryDto, drafts: Record<string, string>): string {
  const r = entry.result;
  if (entry.isStruck) return "Struken";
  if (hasUnsavedTime(entry, drafts)) return "Tid ej sparad";
  if (r?.isDisqualified) return "Diskvalificerad";
  if (r?.attendanceStatus === NOT_ARRIVED) return "Ej ankommen";
  if (r?.timeSeconds !== null && r?.timeSeconds !== undefined) return `${formatSeconds(r.timeSeconds)} s`;
  // Rule sets that take no time have no time to show, only that the run is done.
  if (r?.isCompleted) return "Klar";
  return "–";
}

// Only completed, non-disqualified entries are ranked by the backend.
function placementText(entry: ResultEntryDto): string {
  const score = entry.score;
  if (!score || score.placement === null) return "";
  return `Plats ${score.placement} · ${formatSeconds(score.totalFaults)} fel`;
}

// Refusals are tracked when they add faults or when reaching a limit disqualifies the dog.
function tracksRefusals(classInfo: ResultClassInfoDto): boolean {
  return classInfo.refusalCounts || classInfo.maxRefusalsBeforeDQ !== null;
}

// Only non-zero counts are shown, so an untouched row stays quiet. Refusals are left out when
// the class's rule set neither counts nor limits them.
function faultsText(entry: ResultEntryDto, showRefusals: boolean): string {
  const r = entry.result;
  if (!r) return "";
  const parts: string[] = [];
  if (showRefusals && r.refusals > 0) parts.push(`Vägringar ${r.refusals}`);
  if (r.courseFaults > 0) parts.push(`5-fel ${r.courseFaults}`);
  return parts.join(" · ");
}

// Counters are relative (+1/-1); the setters carry the RowVersion the secretary last saw, so a
// stale tab gets a 409 instead of silently overwriting another device's change.
function requestFor(entryId: string, result: ResultDto, action: ResultAction) {
  const base = `/api/entries/${entryId}/result`;
  switch (action.type) {
    case "refusals":
      return { path: `${base}/refusals`, method: "POST", body: { delta: action.delta } };
    case "courseFaults":
      return { path: `${base}/course-faults`, method: "POST", body: { delta: action.delta } };
    case "disqualified":
      return {
        path: `${base}/disqualified`,
        method: "PUT",
        body: { isDisqualified: action.value, rowVersion: result.rowVersion },
      };
    case "completed":
      return {
        path: `${base}/completed`,
        method: "PUT",
        body: { isCompleted: action.value, rowVersion: result.rowVersion },
      };
    case "time":
      return {
        path: `${base}/time`,
        method: "PUT",
        body: { timeSeconds: action.seconds, rowVersion: result.rowVersion },
      };
    case "attendance":
      return {
        path: `${base}/attendance`,
        method: "PUT",
        body: { attendanceStatus: action.notArrived ? NOT_ARRIVED : 0, rowVersion: result.rowVersion },
      };
  }
}

// isCorrection is the admin correcting a finished class. To the secretary a finished class is locked.
export default function ResultEntry({ classId, isCorrection = false }: { classId: string; isCorrection?: boolean }) {
  const { data, mutate } = useSWR<ClassResultsDto>(`/api/classes/${classId}/results`, apiFetch);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [timeDrafts, setTimeDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The latest automatic move to the next dog, for the confirmation with the way back. `from` is
  // emptied when that confirmation is out of date; `to` stays, so that its space does too.
  const [advance, setAdvance] = useState<{ from: ResultEntryDto | null; to: ResultEntryDto } | null>(null);

  // Once the class has started the secretary handles what happens on the day, including a dog
  // that has to run later or earlier than planned.
  const canReorder = data?.classInfo.status === CLASS_STATUS.Started;
  const { move, moving, error: moveError } = useMoveEntry(`/api/classes/${classId}/running-order/move`, data, mutate);
  // Decides where the result panel goes: beside the list, or in it, above the selected dog.
  // lg rather than md: a tablet held upright is too narrow for the names beside the panel.
  const isWide = useMediaQuery("(min-width: 64rem)"); // Tailwind's lg, as used by the grid

  const anyUnsavedTime = data?.entries.some((e) => hasUnsavedTime(e, timeDrafts)) ?? false;

  // A typed time is the one input that can sit unsaved; warn before the page is left.
  useEffect(() => {
    if (!anyUnsavedTime) return;
    setUnsavedChanges(true);
    // Checks the flag so that leaving is not questioned twice after the log out button has asked.
    const warn = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges()) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      setUnsavedChanges(false);
      window.removeEventListener("beforeunload", warn);
    };
  }, [anyUnsavedTime]);
  // The back button is not a page unload, so it needs its own guard.
  useBackButtonGuard(anyUnsavedTime);

  // Worked out before the early return, so that the scroll effect can follow it.
  const entries = data?.entries ?? [];
  const selected =
    entries.find((e) => e.entryId === selectedId) ?? entries.find(isUnscored) ?? entries[0] ?? null;
  const rowRef = useRef<HTMLButtonElement>(null); // the selected dog's row
  const panelRef = useRef<HTMLDivElement>(null); // the panel above it, on narrow screens
  const sideRef = useRef<HTMLDivElement>(null); // the panel beside the list, on wide screens
  const shownKeys = useRef(new Set<string>()); // the dogs that have been selected so far
  const selectedKey = selected?.entryId;

  // Brings the selected dog into view when the selection changes, not on every save.
  useEffect(() => {
    const row = rowRef.current;
    if (!row || !selectedKey) return; // nothing is shown yet
    // The page opens at the top. While the first dog is the only one that has been selected, scrolling
    // would only hide the headings. A set, so that running the effect twice changes nothing.
    shownKeys.current.add(selectedKey);
    if (shownKeys.current.size === 1 && row.closest("li")?.previousElementSibling === null) return;
    if (isWide) {
      // The panel keeps its own scroll position, which would hide the top of the next dog's controls.
      if (sideRef.current) sideRef.current.scrollTop = 0;
      row.scrollIntoView({ block: "nearest" });
    } else {
      panelRef.current?.scrollIntoView({ block: "start" });
    }
  }, [selectedKey, isWide]);

  if (!data) return null;

  const { classInfo } = data;
  const finished = classInfo.status === CLASS_STATUS.Finished;
  const locked = finished && !isCorrection;

  // Shown only while the dog that was moved to is still the selected one.
  const movedHere = advance !== null && advance.to.entryId === selected?.entryId;
  const justSaved = movedHere && advance.from ? { from: advance.from, to: advance.to } : null;
  // On narrow screens an empty space above the dog's name is only kept for a dog that was moved to.
  const showConfirmationSpace = isWide || movedHere;

  function select(entryId: string) {
    setSelectedId(entryId);
    setError(null);
    setAdvance(null);
  }

  async function perform(entry: ResultEntryDto, action: ResultAction) {
    if (!entry.result) return;
    const { path, method, body } = requestFor(entry.entryId, entry.result, action);

    // Pin the selection to the entry being worked on: without an explicit selection it is derived
    // ("first unscored"), which would move on even when the save fails.
    setSelectedId(entry.entryId);
    setBusy(true);
    setError(null);
    try {
      const updated = await apiFetch<ResultDto>(path, { method, body: JSON.stringify(body) });
      // Show the saved result at once; placements depend on every entry in the class, so refetch,
      // as a rule in the background instead of keeping the controls locked until it returns.
      await mutate(
        (current) =>
          current && {
            ...current,
            entries: current.entries.map((e) => (e.entryId === entry.entryId ? { ...e, result: updated } : e)),
          },
        { revalidate: false },
      );
      const finishedRun = isUnscored(entry) && !isUnscored({ ...entry, result: updated });
      // The reference time warning arrives with the refetch and takes room above the controls. While
      // it can still appear, wait for it, so that it doesn't push them down under the next dog.
      const { usesReferenceTime, referenceTimeConfirmed, referenceTimeDue } = data!.classInfo;
      if (finishedRun && usesReferenceTime && !referenceTimeConfirmed && !referenceTimeDue) {
        await mutate();
      } else {
        void mutate();
      }
      // Move on only when this action finished the dog's run, so that correcting an entry that was
      // already scored (or undoing a disqualification) stays on it.
      if (finishedRun) {
        // A typed time that wasn't part of this save would be left behind, so stay with it.
        const leavesUnsavedTime = action.type !== "time" && hasUnsavedTime(entry, timeDrafts);
        const nextEntry = leavesUnsavedTime ? undefined : nextUnscored(entries, entry.entryId);
        if (nextEntry) {
          // Stays put if the secretary selected another row while this one was being saved.
          setSelectedId((current) => (current === entry.entryId ? nextEntry.entryId : current));
        }
        // Without a move, the confirmation of an earlier one is out of date and is removed.
        setAdvance((current) => (nextEntry ? { from: entry, to: nextEntry } : current && { ...current, from: null }));
      }
      if (action.type === "time") {
        setTimeDrafts((drafts) => {
          const next = { ...drafts };
          delete next[entry.entryId];
          return next;
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(
          "Resultatet har ändrats av någon annan eller av en sparning som inte bekräftades, anmälan har strukits eller klassen är låst. Uppdaterar…",
        );
        await mutate();
      } else if (err instanceof NetworkError) {
        // The typed time is still in the field. A count may have reached the server without the
        // answer getting back, so it is checked before tapping again; it is refetched when back.
        const isCounter = action.type === "refusals" || action.type === "courseFaults";
        setError(
          `Ingen anslutning: ändringen är inte bekräftad som sparad.${isCounter ? " Kontrollera antalet innan du trycker igen." : " Försök igen när anslutningen är tillbaka."}`,
        );
      } else {
        setError("Kunde inte spara. Försök igen.");
      }
    } finally {
      setBusy(false);
    }
  }

  // The public results only list runs that are over, so a correction can make a dog drop out of them.
  const withoutResult = entries.filter(isUnscored).length;

  // Refetches when the connection is back, so that the screen shows what the server actually has.
  const connectionNotice = <ConnectionNotice onRestored={() => void mutate()} />;

  const finishedNotice = finished && (
    <>
      <p className="mb-4 rounded border border-gray-400 bg-gray-100 px-4 py-2 font-medium">
        Klassen är avslutad.{" "}
        {isCorrection
          ? "Ändringar sparas direkt. Skriv ut resultatlistan igen om den redan är utskriven."
          : "Resultaten är låsta."}
      </p>
      {/* Always there when correcting, so that screen readers announce the warning when it appears. */}
      {isCorrection && (
        <p
          role="status"
          className={
            withoutResult > 0 ? "mb-4 rounded border border-amber-500 bg-amber-50 px-4 py-2 font-medium" : undefined
          }
        >
          {withoutResult > 0 &&
            `${withoutResult} ${withoutResult === 1 ? "hund" : "hundar"} saknar resultat och visas inte i resultatlistan.`}
        </p>
      )}
    </>
  );

  const referenceTimeProps = { classId, classInfo, isCorrection, onChanged: () => mutate() };
  const referenceTimeLine = <ReferenceTime variant="line" {...referenceTimeProps} />;
  // First in the panel on wide screens, where the panel stays in view while the list scrolls. Below
  // the controls on narrow ones, which scroll to the top of the panel for each dog.
  const referenceTimeBox = (
    <ReferenceTime variant="box" announce={isWide} className={isWide ? "mb-4" : "mt-6"} {...referenceTimeProps} />
  );

  // Built before the empty-class return below: a started class without entries must still be
  // possible to finish.
  const finishButton = classInfo.status === CLASS_STATUS.Started && (
    <FinishClassButton
      classId={classId}
      unscoredCount={withoutResult}
      notArrivedCount={entries.filter((e) => e.result?.attendanceStatus === NOT_ARRIVED).length}
      hasUnsavedTime={anyUnsavedTime}
      referenceTimeToConfirm={
        classInfo.usesReferenceTime && !classInfo.referenceTimeConfirmed ? classInfo.referenceTime : null
      }
      disabled={busy}
      // Refetching returns the class as Finished (so the screen locks) and without the entries
      // that didn't show up.
      onFinished={async () => {
        await mutate();
      }}
      // The class may have changed all the same: finished elsewhere, or its reference time confirmed
      // before the finish failed. Show its current state.
      onFailed={async () => {
        await mutate();
      }}
    />
  );

  // A finished class leaves out the entries that didn't show up, so it can end up empty even
  // though it had entries.
  if (entries.length === 0) {
    return (
      <div>
        {connectionNotice}
        {finishedNotice}
        {referenceTimeLine}
        <p className="text-gray-600">
          {locked ? "Inga ankomna anmälningar i den här klassen." : "Inga anmälningar i den här klassen."}
        </p>
        {finishButton}
      </div>
    );
  }

  const savedText = justSaved && `Sparat: ${justSaved.from.dogName}. Nu: ${justSaved.to.dogName}.`;

  const panel = selected && (
    <>
      {isWide && referenceTimeBox}
      {/* On wide screens the status region is always there, so that screen readers announce what appears
          in it. Its height is fixed, so that the controls below don't move when it is filled. */}
      {showConfirmationSpace && (
        <div data-testid="saved-confirmation" className="mb-4 flex h-14 items-center gap-3">
          {/* On narrow screens the panel moves between rows, so the region outside the list announces instead. */}
          <p
            role={isWide ? "status" : undefined}
            aria-hidden={!isWide}
            className="line-clamp-2 font-medium text-green-800"
          >
            {savedText}
          </p>
          {justSaved && (
            <button
              type="button"
              onClick={() => select(justSaved.from.entryId)}
              className="h-14 max-w-[60%] shrink-0 truncate rounded border px-5 font-medium"
            >
              Tillbaka till {justSaved.from.dogName}
            </button>
          )}
        </div>
      )}
      {/* Keyed per dog, so an error message or a focused button doesn't carry over to the next. */}
      <ResultControls
        key={selected.entryId}
        entry={selected}
        showRefusals={tracksRefusals(classInfo)}
        showTime={!classInfo.allowNoTimeResults}
        referenceTime={classInfo.referenceTime}
        maxRefusalsBeforeDQ={classInfo.maxRefusalsBeforeDQ}
        locked={locked}
        busy={busy}
        error={error}
        timeText={typedTime(selected, timeDrafts) ?? savedTimeText(selected)}
        onTimeTextChange={(text) => setTimeDrafts((drafts) => ({ ...drafts, [selected.entryId]: text }))}
        onAction={(action) => perform(selected, action)}
      />
      {!isWide && referenceTimeBox}
    </>
  );

  return (
    <div>
      {connectionNotice}
      {finishedNotice}
      {referenceTimeLine}

      {classInfo.status === CLASS_STATUS.Started && (
        // Only dogs still to run: not arrived, disqualified and struck ones are not waiting for a result.
        <p role="status" className="mb-2 font-medium text-navy">
          {withoutResult} kvar att köra
        </p>
      )}
      {canReorder && (
        <p className="mb-2 text-sm text-gray-600">
          Dra i handtaget eller använd pilarna för att ändra löpordningen. Hundar som redan gått går inte att flytta.
        </p>
      )}
      {moveError && (
        <p role="alert" className="mb-2 text-sm text-red-700">
          {moveError}
        </p>
      )}

      {/* The one column on narrow screens needs a zero minimum too, or a long dog name widens the page. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <SortableList
          items={entries}
          getId={(entry) => entry.entryId}
          getLabel={(entry) => entry.dogName}
          isLocked={(entry) => entry.result?.isCompleted === true}
          reorderable={canReorder}
          busy={moving}
          onMove={(entryId, newPosition) => {
            // Without an explicit selection it is derived ("first unscored"), and a move can change
            // who that is. Keep the panel on the dog being scored instead of jumping to another.
            if (selected) setSelectedId(selected.entryId);
            void move(entryId, newPosition);
          }}
          className="divide-y rounded border"
          // With the panel in it, the selected item is too tall to drag: a short drag does nothing.
          hideHandle={(entry) => !isWide && entry.entryId === selected?.entryId}
          // Touch-sized buttons take room, so only the selected dog has them.
          hideMoveButtons={(entry) => entry.entryId !== selected?.entryId}
          touch
          renderAbove={
            isWide
              ? undefined
              : (entry) =>
                  entry.entryId === selected?.entryId && (
                    <div ref={panelRef} className="min-w-0 scroll-mt-4 border-b bg-white p-3">
                      {panel}
                    </div>
                  )
          }
          renderItem={(entry) => (
            <button
              type="button"
              ref={entry.entryId === selected?.entryId ? rowRef : undefined}
              onClick={() => select(entry.entryId)}
              aria-current={entry.entryId === selected?.entryId ? "true" : undefined}
              className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left aria-[current=true]:bg-purple/10 aria-[current=true]:font-medium"
            >
              <span className="w-8 font-medium text-navy">{entry.startNumber ?? "–"}</span>
              {/* The handler on a line of their own: in a narrow column one line broke in the middle of the
                  names. The dot between them is kept for screen readers, which read the row as one sentence. */}
              <span className="min-w-28 flex-1 break-words">
                <Struck struck={entry.isStruck}>{entry.dogName}</Struck>{" "}
                <span className="block text-sm font-normal text-gray-700">
                  <span className="sr-only">·</span> {entry.handlerName}
                </span>
              </span>
              <span className="text-right text-sm text-gray-700">
                <span className="block">{statusText(entry, timeDrafts)}</span>
                <span className="block">{faultsText(entry, tracksRefusals(classInfo))}</span>
                <span className="block font-medium text-navy">{placementText(entry)}</span>
              </span>
            </button>
          )}
        />

        {isWide && selected && (
          // min-w-0 lets a long dog name in the confirmation be cut off instead of widening the page.
          // The panel stays in view while the list scrolls. self-start keeps the grid from stretching it
          // to the list's height, and it scrolls on its own if the screen is too low for it.
          <div
            ref={sideRef}
            className="min-w-0 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:self-start lg:overflow-y-auto"
          >
            {panel}
          </div>
        )}
      </div>

      {!isWide && (
        <p role="status" className="sr-only">
          {[savedText, classInfo.referenceTimeDue && REFERENCE_TIME_WARNING].filter(Boolean).join(" ")}
        </p>
      )}

      {finishButton}
    </div>
  );
}
