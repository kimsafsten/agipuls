"use client";

import { useId, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { awardsFrom, UNSET_CHOICES, type AwardChoices } from "@/components/AwardSettingsFields";
import ClassAwards from "@/components/ClassAwards";
import DraftAwards from "@/components/DraftAwards";
import LoadError from "@/components/LoadError";
import ReorderHint from "@/components/ReorderHint";
import Skeleton from "@/components/Skeleton";
import SortableList from "@/components/SortableList";
import Struck from "@/components/Struck";
import { ApiError, apiFetch } from "@/lib/api";
import { COMPACT_BUTTON_CLASS } from "@/lib/buttonStyles";
import { CLASS_STATUS, levelLabel } from "@/lib/classEnums";
import { choiceFrom, hasSpreadableChange, spreadQuestion, UNSET_AWARD, type AwardsDto } from "@/lib/awards";
import type { StartListDto } from "@/lib/startList";
import { useMoveEntry } from "@/lib/useMoveEntry";

// ClassStatus.Draft = 0 — the start order can only be drawn and the list published before it's published
const DRAFT_STATUS = 0;

// Before publishing the start numbers follow the order, the same way the server numbers them.
function numberInOrder(list: StartListDto): StartListDto {
  return { ...list, entries: list.entries.map((entry, index) => ({ ...entry, startNumber: index + 1 })) };
}

// What decides whether the buttons can be used, for writing out why one can't. A class without entries needs
// no start order, so it is never held back for lack of one: it can be drawn and published.
type ButtonState = {
  isLoaded: boolean;
  canEdit: boolean;
  isDrawn: boolean;
  hasGeneratedStartOrder: boolean;
  hasValidAwards: boolean;
};

const ALREADY_PUBLISHED = "Startlistan är redan publicerad.";
const DREW_NOTHING = "Lottningen är klar. Det fanns inga anmälningar att lotta, så klassen kan publiceras som den är.";

// Why the start order can't be drawn, or null when it can (or while the list is loading).
function generateBlockedReason(state: ButtonState): string | null {
  if (!state.isLoaded) return null;
  if (!state.canEdit) return ALREADY_PUBLISHED;
  if (state.isDrawn) return "Startordningen är redan lottad.";
  return null;
}

// Why the start list can't be published, or null when it can (or while the list is loading).
function publishBlockedReason(state: ButtonState): string | null {
  if (!state.isLoaded) return null;
  if (!state.canEdit) return ALREADY_PUBLISHED;
  if (!state.hasGeneratedStartOrder) {
    return state.isDrawn
      ? "Flytta en hund i listan så får alla ett startnummer."
      : "Lotta startordningen innan du publicerar startlistan.";
  }
  if (!state.hasValidAwards) return "Fyll i ett antal mellan 0 och 1000 för pris och rosett, eller avböj.";
  return null;
}

// onClassMayHaveChanged tells the page around the list that the class may have changed, so it can update what it
// shows. That is so after the start order is drawn, which the page names its row after, and after a publish. It
// is also so when the server refuses either with 409, since the class has then been changed by someone else.
export default function StartList({
  classId,
  onClassMayHaveChanged,
}: {
  classId: string;
  onClassMayHaveChanged?: () => void;
}) {
  const { data, error, isLoading, mutate } = useSWR<StartListDto>(
    `/api/classes/${classId}/start-list`,
    apiFetch,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  // Drawing a class with no entries numbers nothing, so nothing on the page changes. This says that it went through.
  const [drewNothing, setDrewNothing] = useState(false);
  const { mutate: mutateAny } = useSWRConfig();
  // What the admin has picked, or null until they touch it. Until then the form shows what the class
  // has: declined ("Avböj"), so publishing never waits for this, or a rule copied from another class.
  const [pickedChoices, setPickedChoices] = useState<AwardChoices | null>(null);
  const saved: AwardsDto = data
    ? { prize: data.classInfo.prize, rosette: data.classInfo.rosette }
    : { prize: UNSET_AWARD, rosette: UNSET_AWARD };
  const awardChoices: AwardChoices =
    pickedChoices ?? (data ? { prize: choiceFrom(saved.prize), rosette: choiceFrom(saved.rosette) } : UNSET_CHOICES);
  const awards = awardsFrom(awardChoices);
  const canEdit = data?.classInfo.status === DRAFT_STATUS;
  // A class is drawn once. After that the admin moves entries, until the start; from then on it is
  // the secretary's.
  const isDrawn = data?.entries.some((entry) => entry.startNumber !== null) ?? false;
  const canReorder = data?.classInfo.status === CLASS_STATUS.StartListPublished || (canEdit && isDrawn);
  const { move, moving, error: moveError } = useMoveEntry(
    `/api/classes/${classId}/start-list/move`,
    data,
    mutate,
    canEdit ? numberInOrder : undefined,
  );
  const hasGeneratedStartOrder = data?.entries.every((entry) => entry.isStruck || entry.startNumber !== null) ?? false;
  const canGenerate = canEdit && !isDrawn && !isSubmitting;
  // Not while a move is being saved: published first, the move would no longer change the numbers.
  const canPublish = canEdit && hasGeneratedStartOrder && awards !== null && !isSubmitting && !moving;
  // Only while the class can be published as it is and is still empty: a late entry, the publish or an unfinished
  // award choice makes it untrue, and the reason under the buttons says what is missing then.
  const showDrewNothing = drewNothing && canPublish && data?.entries.length === 0;
  // Why a button can't be used is written out under the buttons, not only in a tooltip: a tablet has no
  // pointer to hover with. A reason that applies to both buttons is written once. Nothing is written while
  // a request is under way: the buttons are only disabled for a moment then.
  const buttonState: ButtonState = {
    isLoaded: data !== undefined,
    canEdit,
    isDrawn,
    hasGeneratedStartOrder,
    hasValidAwards: awards !== null,
  };
  const generateReason = generateBlockedReason(buttonState);
  const publishReason = publishBlockedReason(buttonState);
  const reasons = [...new Set([generateReason, publishReason].filter((reason) => reason !== null))];
  const reasonIdPrefix = useId();
  // A disabled button can't be focused, so its reason is tied to it for screen readers to read out.
  function reasonIdFor(reason: string | null) {
    return reason === null ? undefined : `${reasonIdPrefix}-${reasons.indexOf(reason)}`;
  }

  async function handleGenerate() {
    // The draw can't be redone, so it is asked about first. With nobody entered nothing is numbered, so the
    // question says that instead of claiming a one-shot draw.
    const question =
      data?.entries.length === 0
        ? "Det finns inga anmälningar att lotta, så inga startnummer delas ut. Anmälningar som läggs till efteråt hamnar sist. Vill du lotta ändå?"
        : "Startordningen kan bara lottas en gång. Anmälningar som läggs till efteråt hamnar sist. Vill du lotta nu?";
    if (!confirm(question)) {
      return;
    }

    setIsSubmitting(true);
    setActionError(null);
    setDrewNothing(false);
    try {
      const generated = await apiFetch<StartListDto>(`/api/classes/${classId}/start-list/generate`, {
        method: "POST",
      });
      setDrewNothing(generated.entries.length === 0);
      await mutate(generated, { revalidate: false });
      onClassMayHaveChanged?.();
    } catch (err) {
      const isConflict = err instanceof ApiError && err.status === 409;
      setActionError(
        isConflict
          ? "Klassen ändrades under lottningen. Kontrollera startlistan och försök igen."
          : "Kunde inte lotta startordningen. Försök igen.",
      );
      if (isConflict) onClassMayHaveChanged?.();
      await mutate();
    } finally {
      setIsSubmitting(false);
    }
  }

  // The other classes of the level may have been given the rule too, so what is cached for them is stale.
  function refreshOtherClasses() {
    void mutateAny((key) => typeof key === "string" && /\/start-lists?$/.test(key));
  }

  async function handlePublish() {
    if (!data || !awards) return;
    const applyToSameLevel =
      hasSpreadableChange(saved, awards) &&
      confirm(spreadQuestion(levelLabel(data.classInfo.level, data.classInfo.customLevelName)));

    setIsSubmitting(true);
    setActionError(null);
    try {
      const published = await apiFetch<StartListDto>(`/api/classes/${classId}/start-list/publish`, {
        method: "POST",
        body: JSON.stringify({ ...awards, applyToSameLevel }),
      });
      await mutate(published, { revalidate: false });
      if (applyToSameLevel) refreshOtherClasses();
      onClassMayHaveChanged?.();
    } catch (err) {
      const isConflict = err instanceof ApiError && err.status === 409;
      setActionError(
        isConflict
          ? "Startlistan ändrades under publiceringen. Kontrollera den och försök igen."
          : "Kunde inte publicera startlistan. Försök igen.",
      );
      if (isConflict) onClassMayHaveChanged?.();
      // Shows what changed, e.g. a late entry that still needs a start number.
      await mutate();
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleAwardsSaved(savedAwards: AwardsDto, spreadToClasses: number) {
    void mutate((current) => current && { ...current, classInfo: { ...current.classInfo, ...savedAwards } }, { revalidate: false });
    if (spreadToClasses > 0) refreshOtherClasses();
  }

  return (
    <div className="mt-2 rounded border p-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={handleGenerate}
          disabled={!canGenerate}
          aria-describedby={reasonIdFor(generateReason)}
          className={`${COMPACT_BUTTON_CLASS} bg-purple text-white`}
        >
          Lotta startordning
        </button>
        <button
          onClick={handlePublish}
          disabled={!canPublish}
          aria-describedby={reasonIdFor(publishReason)}
          className={`${COMPACT_BUTTON_CLASS} bg-navy text-white`}
        >
          Publicera startlista
        </button>
      </div>
      {reasons.map((reason) => (
        <p key={reason} id={reasonIdFor(reason)} className="mt-2 text-sm text-gray-700">
          {reason}
        </p>
      ))}

      {canEdit && <DraftAwards choices={awardChoices} onChange={setPickedChoices} disabled={isSubmitting} />}
      {data && !canEdit && (
        <ClassAwards
          classId={classId}
          status={data.classInfo.status}
          levelName={levelLabel(data.classInfo.level, data.classInfo.customLevelName)}
          awards={{ prize: data.classInfo.prize, rosette: data.classInfo.rosette }}
          onSaved={handleAwardsSaved}
        />
      )}

      {actionError && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {actionError}
        </p>
      )}
      {isLoading && !error && <Skeleton rows={3} className="mt-2" />}
      {error && (
        <LoadError onRetry={() => mutate()} className="mt-2 text-sm">
          Kunde inte ladda startlistan.
        </LoadError>
      )}
      {data?.entries.length === 0 && <p className="mt-2 text-sm text-gray-600">Inga anmälningar i den här klassen.</p>}
      {/* Always there, so that screen readers announce what appears in it. */}
      <p role="status" className={showDrewNothing ? "mt-2 text-sm font-medium text-green-800" : undefined}>
        {showDrewNothing && DREW_NOTHING}
      </p>

      {/* With nobody entered there is nothing to move. A late entry brings the hint back. */}
      {canReorder && data && data.entries.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3">
          <ReorderHint>
            {canEdit
              ? "Dra i handtaget eller använd pilarna för att ändra startordningen."
              : "Dra i handtaget eller använd pilarna för att ändra löpordningen."}
          </ReorderHint>
          {/* What happens to the numbers is about the list itself, so it stays on the screen. */}
          <p className="text-sm text-gray-600">
            {canEdit
              ? "Startnumren följer ordningen tills startlistan publiceras."
              : "Startnumren ändras inte."}
          </p>
        </div>
      )}
      {moveError && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {moveError}
        </p>
      )}

      {data && data.entries.length > 0 && (
        <SortableList
          items={data.entries}
          getId={(entry) => entry.entryId}
          getLabel={(entry) => entry.dogName}
          reorderable={canReorder}
          busy={moving}
          onMove={move}
          className="mt-2 divide-y text-sm"
          renderItem={(entry) => (
            <div className="flex gap-2 py-1">
              <span className="w-8 font-medium text-navy">{entry.startNumber ?? "–"}</span>
              <span>
                <Struck struck={entry.isStruck}>{entry.dogName}</Struck>
                {entry.dogBreed && <span className="text-gray-600"> ({entry.dogBreed})</span>} · {entry.handlerName}
              </span>
            </div>
          )}
        />
      )}
    </div>
  );
}
