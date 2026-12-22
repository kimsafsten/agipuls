"use client";

import { useEffect, useRef, useState } from "react";
import { formatSeconds, MAX_SECONDS, parseDecimal } from "@/lib/parseDecimal";

// A time far from the reference time is usually a typo ("453" for "45,3"), so it is asked about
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
  // A new object every time the time is asked about, also when it is the same time again.
  const [asked, setAsked] = useState<{ seconds: number } | null>(null);
  const askedSeconds = asked?.seconds ?? null;
  const inputRef = useRef<HTMLInputElement>(null);
  const questionRef = useRef<HTMLParagraphElement>(null);
  const boxRef = useRef<HTMLDivElement>(null); // the question and its answers
  // Only while the field still holds the time that was asked about.
  const question =
    askedSeconds !== null && parseDecimal(timeText) === askedSeconds
      ? implausibleTimeQuestion(askedSeconds, referenceTime)
      : null;

  // The answer is needed before anything is saved. Focus goes to the question so that it is read out,
  // and the whole box is scrolled into view so that the answers are on screen too. Only that scroll:
  // focus would center the question, and a second tap on "Spara tid" could land on a button below it.
  useEffect(() => {
    if (!asked) return;
    questionRef.current?.focus({ preventScroll: true });
    boxRef.current?.scrollIntoView({ block: "nearest" });
  }, [asked]);

  function save(seconds: number | null) {
    setAsked(null);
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
    if (seconds === null || seconds > MAX_SECONDS) {
      setError(`Ange tiden i sekunder, större än 0 och högst ${formatSeconds(MAX_SECONDS)} (högst två decimaler).`);
      return;
    }

    setError(null);
    if (implausibleTimeQuestion(seconds, referenceTime)) setAsked({ seconds });
    else save(seconds);
  }

  return (
    <div className="space-y-3">
      <form onSubmit={handleSubmit} noValidate className="flex flex-wrap items-start gap-3">
        <div>
          <label className="block">
            <span className="block font-medium">Tid (sekunder)</span>
            {/* The one field that is typed for every dog, so it is the largest thing in the panel. */}
            <input
              ref={inputRef}
              inputMode="decimal"
              className="mt-1 min-h-16 w-40 rounded border bg-white px-3 py-2 text-3xl font-bold tabular-nums"
              value={timeText}
              onChange={(e) => {
                setAsked(null);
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
        {/* mt-7 = the label (24px) + the input's mt-1 (4px), so the button lines up with the field. Keep it in
            step with the pt-7 on the counters in ResultControls. */}
        {/* Stays "Spara tid", not "Klar": the app moves on only when the save ends a run, and the admin uses the
            same button to correct results. */}
        <button type="submit" disabled={disabled} className={`${buttonClass} mt-7 min-h-16 bg-purple text-white`}>
          Spara tid
        </button>
      </form>

      {/* Below the form, so that a second tap on "Spara tid" doesn't answer it. */}
      {question && (
        <div
          ref={boxRef}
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
                setAsked(null);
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
