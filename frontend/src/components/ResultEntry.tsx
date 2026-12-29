"use client";

import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import ConnectionNotice from "@/components/ConnectionNotice";
import FinishClassButton from "@/components/FinishClassButton";
import ReferenceTime, { REFERENCE_TIME_WARNING } from "@/components/ReferenceTime";
import ReorderHint from "@/components/ReorderHint";
import ResultControls, { type ResultAction } from "@/components/ResultControls";
import SortableList from "@/components/SortableList";
import Struck from "@/components/Struck";
import Toast from "@/components/Toast";
import { ApiError, apiFetch, isSignedOut, NetworkError, SIGNED_OUT_CHANGE_MESSAGE, SIGNED_OUT_MESSAGE } from "@/lib/api";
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

// The run is over: completed (a saved time, or marked as such), disqualified, or the dog didn't show up.
function isRunOver(entry: ResultEntryDto): boolean {
  const r = entry.result;
  return r !== null && (r.isCompleted || r.isDisqualified || r.attendanceStatus === NOT_ARRIVED);
}

function isDisqualified(entry: ResultEntryDto): boolean {
  return entry.result?.isDisqualified === true;
}

// Still to be finished: not over, not struck and with a result to fill in.
function isUnscored(entry: ResultEntryDto): boolean {
  return !entry.isStruck && entry.result !== null && !isRunOver(entry);
}

// The next dog to score after `currentId` in running order, wrapping around to one that was skipped.
function nextUnscored(entries: ResultEntryDto[], currentId: string): ResultEntryDto | undefined {
  const index = entries.findIndex((e) => e.entryId === currentId);
  return [...entries.slice(index + 1), ...entries.slice(0, index)].find(isUnscored);
}

// Green once the run is over, disqualified or not, red for a dog that did not come, so that the rows
// still to run are the ones left uncoloured. The status text says the same in words, so colour is not the only cue.
function rowColor(entry: ResultEntryDto): string {
  const r = entry.result;
  if (entry.isStruck || !r) return "";
  if (r.attendanceStatus === NOT_ARRIVED) return "bg-red-100";
  if (r.isCompleted || r.isDisqualified) return "bg-green-100";
  return "";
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

// The line shown once a save has gone through. A disqualification says why when the refusals caused it,
// and a correction says so, also when the run is not over (a time cleared, a dog marked as arrived).
// A correction adds the faults, so that a second tap on the same counter changes the line too.
function confirmationText(entry: ResultEntryDto, classInfo: ResultClassInfoDto, isCorrection: boolean): string | null {
  const over = isRunOver(entry);
  if (!over && !isCorrection) return null;
  const limit = classInfo.maxRefusalsBeforeDQ;
  const byRefusals = entry.result?.isDisqualified && limit !== null && entry.result.refusals >= limit;
  const status = statusText(entry, {}) + (byRefusals ? ` (${entry.result?.refusals} vägringar)` : "");
  const prefix = isCorrection ? "Ändringen sparad" : "Sparat";
  // The refusals are already in the text of a disqualification that they caused.
  const faults = isCorrection && !byRefusals ? faultsText(entry, tracksRefusals(classInfo)) : "";
  const parts = [`${prefix}: ${entry.dogName}`, ...(over ? [status] : []), ...(faults ? [faults] : [])];
  return parts.join(" · ");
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
  // The dog whose last save went through. The confirmation is worked out from it, so it can't go
  // out of date: it is only shown while that dog's run is over.
  const [savedId, setSavedId] = useState<string | null>(null);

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

  // The next dog left to score, which the "Nästa" button goes to.
  const next = selected ? nextUnscored(entries, selected.entryId) : undefined;
  // A locked class has no panel, so nothing from before it was finished is left to show.
  const savedText =
    selected && selected.entryId === savedId && !locked ? confirmationText(selected, classInfo, isCorrection) : null;

  function select(entryId: string) {
    setSelectedId(entryId);
    setError(null);
    setSavedId(null);
  }

  async function perform(entry: ResultEntryDto, action: ResultAction) {
    if (!entry.result) return;
    const { path, method, body } = requestFor(entry.entryId, entry.result, action);

    // Pin the selection to the entry being worked on: without an explicit selection it is derived
    // ("first unscored"), which would move on to the next dog as soon as this run is over.
    setSelectedId(entry.entryId);
    setBusy(true);
    setError(null);
    setSavedId(null);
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
      // it can still appear, wait for it: the controls stay disabled until then, so that it doesn't
      // push "Nästa" down under a finger.
      const { usesReferenceTime, referenceTimeConfirmed, referenceTimeDue } = data!.classInfo;
      if (finishedRun && usesReferenceTime && !referenceTimeConfirmed && !referenceTimeDue) {
        await mutate();
      } else {
        void mutate();
      }
      setSavedId(entry.entryId);
      if (action.type === "time") {
        setTimeDrafts((drafts) => {
          const next = { ...drafts };
          delete next[entry.entryId];
          return next;
        });
      }
    } catch (err) {
      if (isSignedOut(err)) {
        // Nothing is refetched: it would be refused too. The typed time is still in the field.
        // Only a time is something to write down; the other actions are single taps.
        setError(action.type === "time" ? SIGNED_OUT_MESSAGE : SIGNED_OUT_CHANGE_MESSAGE);
      } else if (err instanceof ApiError && err.status === 409) {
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

  // A finished class is locked for the secretary: controls that can't be used are left out.
  const panel = selected && !locked && (
    <>
      {isWide && referenceTimeBox}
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
        nextDisabled={busy || !isRunOver(selected) || !next}
        onNext={() => next && select(next.entryId)}
      />
      {/* Under the buttons that were just pressed, in a space of fixed height (room for two lines of text,
          padding and a border), so that nothing moves when it is filled or goes. It is not over the controls, the time field or the keyboard. On narrow
          screens the panel moves between rows, so the region outside the list announces instead. */}
      <div data-testid="saved-confirmation" className="mt-4 flex h-[4.5rem] items-center">
        <Toast className="min-w-0 flex-1" message={savedText} announce={isWide} onDismiss={() => setSavedId(null)} />
      </div>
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
        <ReorderHint className="mb-2">
          Dra i handtaget eller använd pilarna för att ändra löpordningen. Hundar som redan gått går inte att flytta.
        </ReorderHint>
      )}
      {moveError && (
        <p role="alert" className="mb-2 text-sm text-red-700">
          {moveError}
        </p>
      )}

      {/* The one column on narrow screens needs a zero minimum too, or a long dog name widens the page.
          On a very wide screen the panel keeps one width (45rem, room for two columns of controls)
          instead of being pulled out with the screen. */}
      <div
        className={`grid grid-cols-[minmax(0,1fr)] gap-6 ${panel ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] min-[75rem]:grid-cols-[minmax(0,1fr)_45rem]" : ""}`}
      >
        <SortableList
          items={entries}
          getId={(entry) => entry.entryId}
          getLabel={(entry) => entry.dogName}
          isLocked={(entry) => entry.result?.isCompleted === true}
          // A disqualified dog can't be moved, as the backend refuses it, but it can have gone out
          // of turn, so the dogs that have not run yet may still be moved past it.
          isImmovable={isDisqualified}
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
            isWide || !panel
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
              // Nothing is shown for the selected dog in a locked class, so there is nothing to point at.
              aria-current={entry.entryId === selected?.entryId && !locked ? "true" : undefined}
              // The selected row's tint comes later in the stylesheet, so it wins over the colour of the status.
              className={`flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left aria-[current=true]:bg-purple/10 aria-[current=true]:font-medium ${rowColor(entry)}`}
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

        {isWide && panel && (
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
          {[savedText && `${savedText}.`, classInfo.referenceTimeDue && REFERENCE_TIME_WARNING]
            .filter(Boolean)
            .join(" ")}
        </p>
      )}

      {finishButton}
    </div>
  );
}
