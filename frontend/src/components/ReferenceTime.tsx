"use client";

import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError, apiFetch, isSignedOut, NetworkError, SIGNED_OUT_CHANGE_MESSAGE } from "@/lib/api";
import { CLASS_STATUS } from "@/lib/classEnums";
import { formatSeconds, MAX_SECONDS, parseDecimal } from "@/lib/parseDecimal";
import type { ResultClassInfoDto } from "@/lib/secretary";

const primaryButton = "min-h-11 rounded bg-purple px-6 py-2 font-medium text-white disabled:opacity-50";
const secondaryButton = "min-h-11 rounded border px-6 py-2 font-medium disabled:opacity-50";
const linkButton = "min-h-11 font-medium text-purple underline";

export const REFERENCE_TIME_WARNING = "5 hundar har gått i mål. Fastställ referenstiden.";

// "line" is always shown and lets the time be corrected early. "box" is empty until the time is due
// to be confirmed, and then holds the warning and the ways to act on it.

export default function ReferenceTime({
  classId,
  classInfo,
  onChanged,
  variant,
  isCorrection = false,
  announce = true,
  className = "",
}: {
  classId: string;
  classInfo: ResultClassInfoDto;
  onChanged: () => unknown;
  variant: "line" | "box";
  isCorrection?: boolean; // the admin correcting a finished class
  announce?: boolean; // false where something outside reads the warning out
  className?: string; // spacing, left out while nothing is shown
}) {
  const [draft, setDraft] = useState<string | null>(null); // null = not editing
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const questionRef = useRef<HTMLParagraphElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const confirmButtonRef = useRef<HTMLButtonElement>(null);
  const editing = draft !== null;
  const effectId = useId();

  // The button that opened the form or the confirmation is gone, so focus is moved into it.
  useEffect(() => {
    if (confirming) questionRef.current?.focus();
    else if (editing) inputRef.current?.focus();
  }, [confirming, editing]);

  const seconds = classInfo.referenceTime;
  // A correction can change a confirmed time, but only where the rule set uses it.
  const canChange = isCorrection
    ? classInfo.usesReferenceTime
    : classInfo.status !== CLASS_STATUS.Finished && !classInfo.referenceTimeConfirmed;
  const due = classInfo.referenceTimeDue;
  const timeText = `Referenstid ${seconds === null ? "–" : `${formatSeconds(seconds)} s`}`;

  function close() {
    setDraft(null);
    setConfirming(false);
  }

  // Puts focus back on the button that was used, once it is there again.
  function cancel(openedBy: "edit" | "confirm") {
    flushSync(() => {
      close();
      setError(null);
    });
    (openedBy === "edit" ? editButtonRef : confirmButtonRef).current?.focus();
  }

  async function send(path: string, method: string, referenceTime: number) {
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/api/classes/${classId}/${path}`, { method, body: JSON.stringify({ referenceTime }) });
      await onChanged();
      // Saving from the form puts focus back on the button that opened it.
      if (draft !== null) cancel("edit");
      else close();
    } catch (err) {
      if (isSignedOut(err)) {
        setError(SIGNED_OUT_CHANGE_MESSAGE);
      } else if (err instanceof ApiError && err.status === 409) {
        close();
        setError("Referenstiden har ändrats av någon annan eller klassen är låst. Uppdaterar…");
        await onChanged();
      } else if (err instanceof NetworkError) {
        setError("Ingen anslutning: referenstiden är inte bekräftad som sparad. Försök igen när anslutningen är tillbaka.");
      } else {
        setError("Kunde inte spara referenstiden. Försök igen.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    const value = parseDecimal(draft ?? "");
    if (value === null || value > MAX_SECONDS) {
      setError(`Ange referenstid i sekunder, större än 0 och högst ${formatSeconds(MAX_SECONDS)} (högst två decimaler).`);
      return;
    }
    void send("reference-time", "PUT", value);
  }

  function renderActions() {
    if (draft !== null) {
      return (
        <form onSubmit={save} className="flex flex-wrap items-end gap-3" noValidate>
          <label className="block">
            <span className="block text-sm font-medium">Ny referenstid (sekunder)</span>
            <input
              ref={inputRef}
              inputMode="decimal"
              className="mt-1 min-h-11 w-32 rounded border bg-white px-3 py-2"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-describedby={isCorrection ? effectId : undefined}
            />
          </label>
          <button type="submit" disabled={submitting} className={primaryButton}>
            Spara
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => cancel("edit")}
            className={secondaryButton}
          >
            Avbryt
          </button>
          {/* The results are already public here, and saving has no confirmation step of its own. */}
          {isCorrection && (
            <p id={effectId} className="basis-full text-sm text-gray-700">
              Ändringen räknar om tidsfel och placeringar för hela klassen.
            </p>
          )}
        </form>
      );
    }

    if (confirming && seconds !== null) {
      return (
        <div role="group" aria-label="Bekräfta referenstid" className="space-y-3">
          <p ref={questionRef} tabIndex={-1} className="outline-none">
            Fastställ {formatSeconds(seconds)} s? Det går inte att ångra.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void send("reference-time/confirm", "POST", seconds)}
              className={primaryButton}
            >
              Ja, fastställ
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => cancel("confirm")}
              className={secondaryButton}
            >
              Avbryt
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-wrap gap-3">
        <button
          ref={editButtonRef}
          type="button"
          onClick={() => {
            setError(null);
            setDraft(seconds === null ? "" : formatSeconds(seconds));
          }}
          className={variant === "line" ? linkButton : secondaryButton}
        >
          Ändra referenstid
        </button>
        {variant === "box" && (
          <button
            ref={confirmButtonRef}
            type="button"
            onClick={() => {
              setError(null);
              setConfirming(true);
            }}
            className={primaryButton}
          >
            Fastställ referenstid
          </button>
        )}
      </div>
    );
  }

  const errorText = error && (
    <p role="alert" className="text-sm text-red-700">
      {error}
    </p>
  );

  const boxed = variant === "box";
  const shown = !boxed || due;
  // While the time is due the box has the buttons. A form already open in the line stays.
  const hasActions = boxed || (canChange && (!due || draft !== null));
  const look = boxed ? "rounded border border-amber-500 bg-amber-50 px-4 py-1" : "";

  return (
    <div className={shown ? `flex flex-wrap items-center gap-x-4 gap-y-2 ${look} ${className}` : undefined}>
      <div className={boxed ? "mr-auto" : undefined}>
        {/* Always there in the box, so that screen readers announce the warning when it appears. */}
        {boxed && (
          <p role={announce ? "status" : undefined} className="font-medium">
            {due && REFERENCE_TIME_WARNING}
          </p>
        )}
        {shown && (
          <p className="text-gray-700">
            {!boxed && `Bana ${classInfo.courseLength} m · `}
            {timeText}
            {classInfo.referenceTimeConfirmed && " (fastställd)"}
          </p>
        )}
      </div>
      {shown && hasActions && renderActions()}
      {shown && errorText}
    </div>
  );
}
