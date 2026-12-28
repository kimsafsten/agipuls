"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, apiFetch, isSignedOut, NetworkError, SIGNED_OUT_CHANGE_MESSAGE } from "@/lib/api";
import { formatSeconds } from "@/lib/parseDecimal";

const UNSAVED_TIME_ID = "finish-class-unsaved-time";
const WITHOUT_RESULT_ID = "finish-class-without-result";

// A class can only be finished once every dog has a result or is marked as not arrived.
function withoutResultText(count: number): string {
  return count === 1
    ? "1 hund saknar resultat. Ge den ett resultat, diskvalificera den eller markera den som ej ankommen först."
    : `${count} hundar saknar resultat. Ge dem ett resultat, diskvalificera dem eller markera dem som ej ankomna först.`;
}

export default function FinishClassButton({
  classId,
  unscoredCount,
  notArrivedCount,
  hasUnsavedTime,
  referenceTimeToConfirm,
  disabled,
  onFinished,
  onFailed,
}: {
  classId: string;
  unscoredCount: number;
  notArrivedCount: number;
  hasUnsavedTime: boolean;
  referenceTimeToConfirm: number | null; // null when there is nothing left to confirm
  disabled: boolean;
  onFinished: () => void | Promise<void>;
  onFailed: () => void | Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const confirmationRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const hasOpened = useRef(false);

  // The button and the confirmation replace each other, so focus has to be moved by hand or it
  // would fall back to the page: into the confirmation's heading, and back to the button when the
  // confirmation is closed again (cancelled, or after an error). Focus alone would only bring the heading
  // into view, so the whole confirmation, buttons included, is scrolled to as well.
  useEffect(() => {
    if (confirming) {
      hasOpened.current = true;
      headingRef.current?.focus({ preventScroll: true });
      confirmationRef.current?.scrollIntoView({ block: "nearest" });
    } else if (hasOpened.current) {
      buttonRef.current?.focus();
    }
  }, [confirming]);

  // A typed time lives only in the page, so finishing (which locks every result) would lose it.
  // A dog without a result would be left out of the final list: the server refuses that as well.
  const hasUnscored = unscoredCount > 0;
  const blocked = hasUnsavedTime || hasUnscored || disabled;
  // A disabled button can't be focused, so the reasons are tied to it for screen readers to read out.
  const describedBy = [hasUnsavedTime && UNSAVED_TIME_ID, hasUnscored && WITHOUT_RESULT_ID].filter(Boolean).join(" ") || undefined;

  async function handleConfirm() {
    setSubmitting(true);
    setError(null);
    try {
      // Sends the time shown in the confirmation, so a value changed elsewhere is refused.
      if (referenceTimeToConfirm !== null) {
        await apiFetch(`/api/classes/${classId}/reference-time/confirm`, {
          method: "POST",
          body: JSON.stringify({ referenceTime: referenceTimeToConfirm }),
        });
      }
      await apiFetch(`/api/classes/${classId}/finish`, { method: "POST" });
      await onFinished();
    } catch (err) {
      setConfirming(false);
      if (isSignedOut(err)) {
        // Nothing to refetch: it would be refused too.
        setError(SIGNED_OUT_CHANGE_MESSAGE);
        return;
      }
      if (err instanceof ApiError && err.status === 409) {
        setError("Klassen kan inte avslutas just nu. Uppdaterar…");
      } else if (err instanceof NetworkError) {
        setError("Ingen anslutning: det är inte bekräftat att klassen avslutades. Kontrollera dess status när anslutningen är tillbaka.");
      } else {
        setError("Kunde inte avsluta klassen. Försök igen.");
      }
      await onFailed();
    } finally {
      setSubmitting(false);
    }
  }

  if (confirming) {
    return (
      <div
        ref={confirmationRef}
        role="group"
        aria-labelledby="confirm-finish-heading"
        className="max-w-md scroll-mb-4 space-y-4 rounded border p-4"
      >
        <h2
          id="confirm-finish-heading"
          ref={headingRef}
          tabIndex={-1}
          className="font-heading text-xl font-extrabold text-navy outline-none"
        >
          Avsluta klassen?
        </h2>
        <p>Resultaten låses och det går inte att ångra.</p>
        {referenceTimeToConfirm !== null && (
          <p className="font-medium">
            Referenstiden {formatSeconds(referenceTimeToConfirm)} s fastställs samtidigt. Är den fel, avbryt och ändra
            den först.
          </p>
        )}
        {/* Only seen when a dog lost its result while the confirmation was open. */}
        {hasUnscored && <p className="text-sm text-red-700">{withoutResultText(unscoredCount)}</p>}
        {notArrivedCount > 0 && <p>Ej ankomna anmälningar ({notArrivedCount}) stryks från resultatlistan.</p>}
        {hasUnsavedTime && <p className="text-sm text-red-700">Spara eller rensa den osparade tiden först.</p>}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting || hasUnsavedTime || hasUnscored}
            className="min-h-11 rounded bg-purple px-6 py-2 font-medium text-white disabled:opacity-50"
          >
            {submitting ? "Avslutar…" : "Ja, avsluta klassen"}
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            disabled={submitting}
            className="min-h-11 rounded border px-6 py-2 font-medium disabled:opacity-50"
          >
            Avbryt
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-6 space-y-2">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          setError(null);
          setConfirming(true);
        }}
        disabled={blocked}
        aria-describedby={describedBy}
        className="min-h-11 rounded border border-navy px-6 py-2 font-medium text-navy disabled:cursor-not-allowed disabled:opacity-50"
      >
        {hasUnscored ? `Avsluta klassen (${unscoredCount} kvar)` : "Avsluta klassen"}
      </button>
      {hasUnsavedTime && (
        <p id={UNSAVED_TIME_ID} className="text-sm text-gray-700">
          Spara eller rensa den osparade tiden först.
        </p>
      )}
      {hasUnscored && (
        <p id={WITHOUT_RESULT_ID} className="text-sm text-gray-700">
          {withoutResultText(unscoredCount)}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
