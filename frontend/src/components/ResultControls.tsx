"use client";

import { useEffect, useRef, useState } from "react";
import Struck from "@/components/Struck";
import { parseDecimal } from "@/lib/parseDecimal";
import type { ResultEntryDto } from "@/lib/secretary";

const NOT_ARRIVED = 1;
const MAX_TIME_SECONDS = 9999.99; // matches the backend's decimal(6,2) column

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
  onChange,
}: {
  label: string;
  value: number;
  disabled: boolean;
  onChange: (delta: 1 | -1) => void;
}) {
  const buttonClass =
    "min-h-14 min-w-14 rounded border text-2xl font-bold disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div role="group" aria-label={label} className="flex items-center gap-3">
      <span className="w-24 font-medium">{label}</span>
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
        disabled={disabled}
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
  maxRefusalsBeforeDQ,
  locked,
  busy,
  error,
  timeText,
  onTimeTextChange,
  onAction,
}: {
  entry: ResultEntryDto;
  showRefusals: boolean;
  showTime: boolean; // false for rule sets that take no time: the run is marked completed instead
  maxRefusalsBeforeDQ: number | null; // null when the rule set never disqualifies on refusals
  locked: boolean;
  busy: boolean;
  error: string | null;
  timeText: string;
  onTimeTextChange: (text: string) => void;
  onAction: (action: ResultAction) => void;
}) {
  const [timeError, setTimeError] = useState<string | null>(null);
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
  // Lowering the count is only possible on a run that can still be edited.
  const showRefusalReason = disqualifiedByRefusals && !locked && !entry.isStruck;
  const actionButtonClass =
    "min-h-14 rounded border px-5 py-2 font-medium disabled:cursor-not-allowed disabled:opacity-40";

  function handleSaveTime(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = timeText.trim();

    if (trimmed === "") {
      setTimeError(null);
      onAction({ type: "time", seconds: null });
      return;
    }

    const seconds = parseDecimal(trimmed);
    if (seconds === null || seconds > MAX_TIME_SECONDS) {
      setTimeError("Ange tiden i sekunder, större än 0, högst två decimaler.");
      return;
    }

    setTimeError(null);
    onAction({ type: "time", seconds });
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-extrabold text-navy">
          {entry.startNumber ?? "–"} · <Struck struck={entry.isStruck}>{entry.dogName}</Struck>
        </h2>
        <p className="text-gray-700">{entry.handlerName}</p>
        {entry.isStruck && (
          <p className="mt-1 font-bold text-gray-700">Anmälan är struken. Resultat kan inte registreras.</p>
        )}
        {result.isDisqualified && (
          <p className="mt-1 font-bold text-red-700">
            Diskvalificerad{atRefusalLimit && ` (${result.refusals} vägringar)`}
          </p>
        )}
        {result.isCompleted && !result.isDisqualified && <p className="mt-1 font-bold text-green-800">Klar</p>}
        {notArrived && <p className="mt-1 font-bold text-gray-700">Ej ankommen</p>}
      </div>

      {showRefusals && (
        <Counter
          label="Vägringar"
          value={result.refusals}
          disabled={disabled}
          onChange={(delta) => onAction({ type: "refusals", delta })}
        />
      )}
      <Counter
        label="5-fel"
        value={result.courseFaults}
        disabled={disabled}
        onChange={(delta) => onAction({ type: "courseFaults", delta })}
      />

      {showTime ? (
        <form onSubmit={handleSaveTime} noValidate className="flex flex-wrap items-start gap-3">
          <div>
            <label className="block">
              <span className="block text-sm font-medium">Tid (sekunder)</span>
              <input
                inputMode="decimal"
                className="mt-1 min-h-14 w-40 rounded border px-3 py-2 text-xl"
                value={timeText}
                onChange={(e) => onTimeTextChange(e.target.value)}
                disabled={disabled}
                aria-invalid={Boolean(timeError)}
                aria-describedby={timeError ? "time-error" : undefined}
              />
            </label>
            {timeError && (
              <span id="time-error" role="alert" className="mt-1 block max-w-xs text-sm text-red-700">
                {timeError}
              </span>
            )}
          </div>
          <button type="submit" disabled={disabled} className={`${actionButtonClass} mt-6 bg-purple text-white`}>
            Spara tid
          </button>
        </form>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onAction({ type: "completed", value: !result.isCompleted })}
          className={`${actionButtonClass} ${result.isCompleted ? "" : "bg-purple text-white"}`}
        >
          {result.isCompleted ? "Ångra klar" : "Markera som klar"}
        </button>
      )}

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={disabled || disqualifiedByRefusals}
          onClick={() => onAction({ type: "disqualified", value: !result.isDisqualified })}
          aria-describedby={showRefusalReason ? "disqualified-reason" : undefined}
          className={actionButtonClass}
        >
          {result.isDisqualified ? "Ta bort diskvalificering" : "Diskvalificera"}
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onAction({ type: "attendance", notArrived: !notArrived })}
          className={actionButtonClass}
        >
          {notArrived ? "Markera som ankommen" : "Markera som ej ankommen"}
        </button>
        {showRefusalReason && (
          <p id="disqualified-reason" className="w-full text-sm text-gray-700">
            Diskvalificeringen beror på vägringarna. Minska antalet om det är fel.
          </p>
        )}
      </div>

      {error && (
        <p ref={alertRef} role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
