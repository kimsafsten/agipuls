"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import { CLASS_STATUS } from "@/lib/classEnums";
import { formatSeconds, parseDecimal } from "@/lib/parseDecimal";
import type { ResultClassInfoDto } from "@/lib/secretary";

const primaryButton = "min-h-11 rounded bg-purple px-6 py-2 font-medium text-white disabled:opacity-50";
const secondaryButton = "min-h-11 rounded border px-6 py-2 font-medium disabled:opacity-50";

export default function ReferenceTime({
  classId,
  classInfo,
  onChanged,
}: {
  classId: string;
  classInfo: ResultClassInfoDto;
  onChanged: () => unknown;
}) {
  const [draft, setDraft] = useState<string | null>(null); // null = not editing
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const questionRef = useRef<HTMLParagraphElement>(null);

  // The button that opened the confirmation is gone, so focus is moved to the question.
  useEffect(() => {
    if (confirming) questionRef.current?.focus();
  }, [confirming]);

  const seconds = classInfo.referenceTime;
  const finished = classInfo.status === CLASS_STATUS.Finished;
  const canChange = !finished && !classInfo.referenceTimeConfirmed;

  function close() {
    setDraft(null);
    setConfirming(false);
  }

  async function send(path: string, method: string, referenceTime: number) {
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/api/classes/${classId}/${path}`, { method, body: JSON.stringify({ referenceTime }) });
      await onChanged();
      close();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        close();
        setError("Referenstiden har ändrats av någon annan eller klassen är låst. Uppdaterar…");
        await onChanged();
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
    if (value === null) {
      setError("Ange referenstid i sekunder, större än 0 (högst två decimaler).");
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
              autoFocus
              inputMode="decimal"
              className="mt-1 min-h-11 w-32 rounded border bg-white px-3 py-2"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <button type="submit" disabled={submitting} className={primaryButton}>
            Spara
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              close();
              setError(null);
            }}
            className={secondaryButton}
          >
            Avbryt
          </button>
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
            <button type="button" disabled={submitting} onClick={close} className={secondaryButton}>
              Avbryt
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={!canChange}
          onClick={() => {
            setError(null);
            setDraft(seconds === null ? "" : formatSeconds(seconds));
          }}
          className={secondaryButton}
        >
          Ändra referenstid
        </button>
        {canChange && classInfo.usesReferenceTime && (
          <button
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

  return (
    <section
      aria-label="Referenstid"
      className={`mt-6 space-y-3 rounded border p-4 ${classInfo.referenceTimeDue ? "border-amber-500 bg-amber-50" : ""}`}
    >
      {/* Always there, so that screen readers announce the warning when it appears. */}
      <p role="status" className="font-medium">
        {classInfo.referenceTimeDue && "5 hundar har gått i mål. Fastställ referenstiden."}
      </p>
      <p>
        Bana {classInfo.courseLength} m · Referenstid {seconds === null ? "–" : `${formatSeconds(seconds)} s`}
      </p>
      {renderActions()}
      {finished ? (
        <p className="text-sm text-gray-700">Referenstiden är slutgiltig eftersom klassen är avslutad.</p>
      ) : (
        classInfo.referenceTimeConfirmed && (
          <p className="text-sm text-gray-700">Referenstiden är fastställd och kan inte ändras.</p>
        )
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </section>
  );
}
