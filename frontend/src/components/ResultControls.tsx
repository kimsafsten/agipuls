"use client";

import { useEffect, useRef } from "react";
import InfoHint from "@/components/InfoHint";
import Struck from "@/components/Struck";
import TimeForm from "@/components/TimeForm";
import { formatSeconds } from "@/lib/parseDecimal";
import type { ResultEntryDto } from "@/lib/secretary";

const NOT_ARRIVED = 1;

export type ResultAction =
  | { type: "refusals" | "courseFaults"; delta: 1 | -1 }
  | { type: "disqualified"; value: boolean }
  | { type: "completed"; value: boolean }
  | { type: "time"; seconds: number | null }
  | { type: "attendance"; notArrived: boolean };

function Counter({
  label,
  value,
  disabled,
  plusDisabled = false,
  onChange,
}: {
  label: string;
  value: number;
  disabled: boolean;
  plusDisabled?: boolean; // when only lowering the count makes sense
  onChange: (delta: 1 | -1) => void;
}) {
  const buttonClass =
    "min-h-14 min-w-14 rounded border text-2xl font-bold disabled:cursor-not-allowed disabled:opacity-40";
  return (
    // As tall as the time field, so that the counters line up with it and with the buttons below it.
    <div role="group" aria-label={label} className="flex min-h-16 items-center gap-3">
      <span className="w-20 font-medium">{label}</span>
      <button
        type="button"
        aria-label={`Minska ${label}`}
        disabled={disabled || value === 0}
        onClick={() => onChange(-1)}
        className={buttonClass}
      >
        −
      </button>
      <output className="w-10 text-center text-2xl font-extrabold">{value}</output>
      <button
        type="button"
        aria-label={`Öka ${label}`}
        disabled={disabled || plusDisabled}
        onClick={() => onChange(1)}
        className={buttonClass}
      >
        +
      </button>
    </div>
  );
}

export default function ResultControls({
  entry,
  showRefusals,
  showTime,
  referenceTime,
  maxRefusalsBeforeDQ,
  locked,
  busy,
  error,
  timeText,
  onTimeTextChange,
  onAction,
  nextDisabled,
  onNext,
}: {
  entry: ResultEntryDto;
  showRefusals: boolean;
  showTime: boolean; // false for rule sets that take no time: the run is marked completed instead
  referenceTime: number | null; // a time far from it is asked about before it is saved
  maxRefusalsBeforeDQ: number | null; // null when the rule set never disqualifies on refusals
  locked: boolean;
  busy: boolean;
  error: string | null;
  timeText: string;
  onTimeTextChange: (text: string) => void;
  onAction: (action: ResultAction) => void;
  nextDisabled: boolean; // the run isn't over, or there is no dog left to go to
  onNext: () => void; // goes to the next dog left to score
}) {
  const alertRef = useRef<HTMLParagraphElement>(null);
  const result = entry.result;

  // The message sits below the controls, which can be off screen on a small one.
  useEffect(() => {
    if (error) alertRef.current?.scrollIntoView({ block: "nearest" });
  }, [error]);

  if (!result) return <p>Resultat saknas för den här anmälan.</p>;

  const disabled = locked || busy || entry.isStruck;
  const notArrived = result.attendanceStatus === NOT_ARRIVED;
  // Only a flag is stored, so the reason is inferred: at or above the limit counts as refusals.
  const atRefusalLimit = maxRefusalsBeforeDQ !== null && result.refusals >= maxRefusalsBeforeDQ;
  // Then it can't be removed, only the count can be corrected. The backend refuses it as well.
  const disqualifiedByRefusals = result.isDisqualified && atRefusalLimit;
  // Nothing is recorded for a dog that isn't there, or on a disqualified run, which is not ranked.
  const scoreDisabled = disabled || notArrived || result.isDisqualified;
  // A run with a result took place, so the dog was there. One already marked can always be undone.
  const attendanceBlocked = !notArrived && (result.isCompleted || result.isDisqualified);
  // A locked or struck entry has nothing to undo or lower, and says why on its own.
  const editable = !locked && !entry.isStruck;
  let disabledReason: string | null = null;
  if (editable && notArrived) {
    disabledReason = "Markera hunden som ankommen för att ändra resultatet.";
  } else if (editable && disqualifiedByRefusals) {
    disabledReason = "Diskvalificeringen beror på vägringarna. Minska antalet om det är fel.";
  } else if (editable && result.isDisqualified) {
    disabledReason = "Ta bort diskvalificeringen för att ändra resultatet.";
  }
  // Separate from the reason above, which is about the result controls only.
  const attendanceReason =
    editable && attendanceBlocked ? "Hunden har ett resultat och kan inte markeras som ej ankommen." : null;
  // The backend scores a run that is still going too, with the faults so far. Not for a dog that is
  // disqualified or didn't come, where the number says nothing, nor for a struck entry, which has no score.
  const totalFaults = entry.score && !notArrived && !result.isDisqualified ? entry.score.totalFaults : null;
  const attendanceLabel = notArrived ? "Markera ankommen" : "Markera ej ankommen";
  // Tall enough to tap, but pulled up and down so that it doesn't make its line any taller.
  const reasonHint = disabledReason && (
    <InfoHint id="disabled-reason" label="Förklaring: varför går det inte att ändra" className="-my-2">
      {disabledReason}
    </InfoHint>
  );
  const actionButtonClass =
    "min-h-14 rounded border px-5 py-2 font-medium disabled:cursor-not-allowed disabled:opacity-40";

  return (
    // A container, so that the layout follows the width of the panel and not of the screen: the panel is
    // beside the list on a wide screen and in it on a narrow one.
    <div className="@container space-y-6">
      <div>
        {/* Attendance is about the dog rather than the run, so it sits apart from the result controls. */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-heading text-2xl font-extrabold break-words text-navy">
              {entry.startNumber ?? "–"} · <Struck struck={entry.isStruck}>{entry.dogName}</Struck>
            </h2>
            <p className="text-gray-700">{entry.handlerName}</p>
          </div>
          {/* Says what it does, so that it isn't read as the dog's status. Wraps to stay narrow. The
              accessible name starts with the visible text and adds the dog's name. */}
          <div className="flex shrink-0 items-start gap-1">
            <button
              type="button"
              aria-label={`${attendanceLabel}: ${entry.dogName}`}
              aria-describedby={attendanceReason ? "attendance-reason" : undefined}
              disabled={disabled || attendanceBlocked}
              onClick={() => onAction({ type: "attendance", notArrived: !notArrived })}
              className={`${actionButtonClass} max-w-36 shrink-0 leading-tight`}
            >
              {attendanceLabel}
            </button>
            {/* Beside the button, which can't be hovered or focused while it is disabled. */}
            {attendanceReason && (
              <InfoHint
                id="attendance-reason"
                label="Förklaring: varför går det inte att markera ej ankommen"
                align="right"
                className="mt-1.5"
              >
                {attendanceReason}
              </InfoHint>
            )}
          </div>
        </div>
        {entry.isStruck && (
          <p className="mt-1 font-bold text-gray-700">Anmälan är struken. Resultat kan inte registreras.</p>
        )}
        {result.isDisqualified && (
          <p className="mt-1 flex items-center gap-1 font-bold text-red-700">
            Diskvalificerad{atRefusalLimit && ` (${result.refusals} vägringar)`}
            {!notArrived && reasonHint}
          </p>
        )}
        {result.isCompleted && !result.isDisqualified && (
          <p className="mt-1">
            <span className="inline-block rounded border border-green-700 bg-green-100 px-2 py-0.5 text-sm font-bold text-green-900">
              Klar
            </span>
          </p>
        )}
        {notArrived && (
          <p className="mt-1 flex items-center gap-1 font-bold text-gray-700">
            Ej ankommen
            {reasonHint}
          </p>
        )}
      </div>

      {/* Side by side when the panel is wide enough for it, on a tablet or a phone on its side: the counters
          on the left, and what ends the run on the right, within reach of the time. */}
      <div className="space-y-6 @min-[670px]:grid @min-[670px]:grid-cols-2 @min-[670px]:items-start @min-[670px]:gap-x-6 @min-[670px]:space-y-0">
        {/* Lowered by the height of the time field's label, so that the first counter is level with the
            field itself and the second with the buttons below it. */}
        <div className="space-y-6 @min-[670px]:pt-7">
          {showRefusals && (
            <Counter
              label="Vägringar"
              value={result.refusals}
              // A refusal tapped by mistake must be removable, which also lifts the disqualification it caused.
              disabled={disabled || notArrived || (result.isDisqualified && !disqualifiedByRefusals)}
              plusDisabled={disqualifiedByRefusals}
              onChange={(delta) => onAction({ type: "refusals", delta })}
            />
          )}
          <Counter
            label="5-fel"
            value={result.courseFaults}
            disabled={scoreDisabled}
            onChange={(delta) => onAction({ type: "courseFaults", delta })}
          />
          {/* Always there, so that the controls below don't move when it appears or goes, and so that screen
              readers announce it when it is filled. It follows the counters with the server's answer, so it can
              trail a tap by a moment. */}
          <output className="block min-h-6 font-medium text-navy">
            {totalFaults !== null && `Totalt: ${formatSeconds(totalFaults)} fel`}
          </output>
        </div>

        <div className="space-y-6">
          {showTime ? (
            <TimeForm
              timeText={timeText}
              referenceTime={referenceTime}
              disabled={scoreDisabled}
              buttonClass={actionButtonClass}
              onTimeTextChange={onTimeTextChange}
              onSave={(seconds) => onAction({ type: "time", seconds })}
            />
          ) : (
            <button
              type="button"
              disabled={scoreDisabled}
              onClick={() => onAction({ type: "completed", value: !result.isCompleted })}
              className={`${actionButtonClass} ${result.isCompleted ? "" : "bg-purple text-white"}`}
            >
              {result.isCompleted ? "Ångra klar" : "Markera som klar"}
            </button>
          )}

          {/* "Nästa" is last, next to the button that ends a run, so that it is close to hand once a run
              is saved. It only navigates, so it stays usable on a locked class. */}
          <div className="flex min-h-16 flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              // A dog that isn't there can't be disqualified, but an earlier disqualification can be removed.
              disabled={disabled || disqualifiedByRefusals || (notArrived && !result.isDisqualified)}
              onClick={() => onAction({ type: "disqualified", value: !result.isDisqualified })}
              aria-describedby={
                (disqualifiedByRefusals || (notArrived && !result.isDisqualified)) && disabledReason
                  ? "disabled-reason"
                  : undefined
              }
              // Short on screen, in full for a screen reader, whose name must include the visible text.
              aria-label={result.isDisqualified ? "Ta bort diskvalificering" : "Diskvalificera"}
              // Red outline for the destructive action; the label says it too, so colour is not the only cue.
              className={`${actionButtonClass} ${result.isDisqualified ? "" : "border-red-700 text-red-700"}`}
            >
              {result.isDisqualified ? "Ta bort disk" : "Disk"}
            </button>
            <button type="button" disabled={nextDisabled} onClick={onNext} className={`${actionButtonClass} ml-auto`}>
              Nästa
            </button>
          </div>
        </div>
      </div>

      {error && (
        <p ref={alertRef} role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
