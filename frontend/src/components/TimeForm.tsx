"use client";

import { useEffect, useRef, useState } from "react";
import { formatSeconds, parseDecimal } from "@/lib/parseDecimal";

const MAX_TIME_SECONDS = 9999.99; // matches the backend's decimal(6,2) column

// A time far from the reference time is usually a typo ("4532" for "45,32"), so it is asked about
// before it is saved. Null when there is nothing to ask.
function implausibleTimeQuestion(seconds: number, referenceTime: number | null): string | null {
  if (referenceTime === null) return null;
  const time = `Tiden ${formatSeconds(seconds)} s`;
  const reference = `referenstiden ${formatSeconds(referenceTime)} s`;
  if (seconds > referenceTime * 2) return `${time} är mer än dubbelt så lång som ${reference}. Stämmer den?`;
  if (seconds < referenceTime / 2) return `${time} är mindre än hälften av ${reference}. Stämmer den?`;
  return null;
}

export default function TimeForm({
  timeText,
  referenceTime,
  disabled,
  buttonClass,
  onTimeTextChange,
  onSave,
}: {
  timeText: string;
  referenceTime: number | null;
  disabled: boolean;
  buttonClass: string;
  onTimeTextChange: (text: string) => void;
  onSave: (seconds: number | null) => void; // null clears the time
}) {
  const [error, setError] = useState<string | null>(null);
  const [askedSeconds, setAskedSeconds] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const questionRef = useRef<HTMLParagraphElement>(null);
  // Only while the field still holds the time that was asked about.
  const question =
    askedSeconds !== null && parseDecimal(timeText) === askedSeconds
      ? implausibleTimeQuestion(askedSeconds, referenceTime)
      : null;

  // The answer is needed before anything is saved. Focusing also scrolls the question into view.
  useEffect(() => {
    if (question) questionRef.current?.focus();
  }, [question]);

  function save(seconds: number | null) {
    setAskedSeconds(null);
    onSave(seconds);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = timeText.trim();

    if (trimmed === "") {
      setError(null);
      save(null);
      return;
    }

    const seconds = parseDecimal(trimmed);
    if (seconds === null || seconds > MAX_TIME_SECONDS) {
      setError("Ange tiden i sekunder, större än 0, högst två decimaler.");
      return;
    }

    setError(null);
    if (implausibleTimeQuestion(seconds, referenceTime)) setAskedSeconds(seconds);
    else save(seconds);
  }

  return (
    <div className="space-y-3">
      <form onSubmit={handleSubmit} noValidate className="flex flex-wrap items-start gap-3">
        <div>
          <label className="block">
            <span className="block text-sm font-medium">Tid (sekunder)</span>
            <input
              ref={inputRef}
              inputMode="decimal"
              className="mt-1 min-h-14 w-40 rounded border px-3 py-2 text-xl"
              value={timeText}
              onChange={(e) => {
                setAskedSeconds(null);
                onTimeTextChange(e.target.value);
              }}
              disabled={disabled}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "time-error" : undefined}
            />
          </label>
          {error && (
            <span id="time-error" role="alert" className="mt-1 block max-w-xs text-sm text-red-700">
              {error}
            </span>
          )}
        </div>
        <button type="submit" disabled={disabled} className={`${buttonClass} mt-6 bg-purple text-white`}>
          Spara tid
        </button>
      </form>

      {/* Below the form, so that a second tap on "Spara tid" doesn't answer it. */}
      {question && (
        <div
          role="group"
          aria-label="Bekräfta tiden"
          className="space-y-3 rounded border border-amber-500 bg-amber-50 p-3"
        >
          <p ref={questionRef} tabIndex={-1} className="font-medium outline-none">
            {question}
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={disabled}
              onClick={() => save(askedSeconds)}
              className={`${buttonClass} bg-purple text-white`}
            >
              Ja, spara tiden
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setAskedSeconds(null);
                inputRef.current?.focus();
              }}
              className={`${buttonClass} bg-white`}
            >
              Nej, ändra
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
