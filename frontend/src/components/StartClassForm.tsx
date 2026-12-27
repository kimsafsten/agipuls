"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, apiFetch, isSignedOut, SIGNED_OUT_CHANGE_MESSAGE } from "@/lib/api";
import { formatSeconds, MAX_SECONDS, parseDecimal } from "@/lib/parseDecimal";

type Errors = { courseLength?: string; referenceTime?: string; form?: string };
type PendingStart = { courseLength: number; referenceTime: number };

function startErrorText(err: unknown): string {
  if (isSignedOut(err)) return SIGNED_OUT_CHANGE_MESSAGE;
  if (err instanceof ApiError && err.status === 409) {
    return "Klassen kan inte startas just nu. Ladda om sidan och försök igen.";
  }
  return "Kunde inte starta klassen. Försök igen.";
}

export default function StartClassForm({
  classId,
  onStarted,
}: {
  classId: string;
  onStarted: () => void | Promise<void>;
}) {
  const [courseLength, setCourseLength] = useState("");
  const [referenceTime, setReferenceTime] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState<PendingStart | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const wasPending = useRef(false);

  // The form and the confirmation replace each other, so focus is moved along.
  useEffect(() => {
    if (pending) {
      wasPending.current = true;
      headingRef.current?.focus();
    } else if (wasPending.current) {
      wasPending.current = false;
      submitRef.current?.focus();
    }
  }, [pending]);

  // First step: validate, then ask for confirmation. Starting creates every Result and
  // can't be undone in the MVP, so a mis-tap shouldn't go straight to the server.
  function handleReview(e: React.FormEvent) {
    e.preventDefault();

    const length = /^\d+$/.test(courseLength.trim()) ? Number(courseLength) : 0;
    const time = parseDecimal(referenceTime);
    const next: Errors = {};
    if (length <= 0) next.courseLength = "Ange banlängd i hela meter, större än 0.";
    const validTime = time !== null && time <= MAX_SECONDS;
    if (!validTime) {
      next.referenceTime = `Ange referenstid i sekunder, större än 0 och högst ${formatSeconds(MAX_SECONDS)} (högst två decimaler).`;
    }
    setErrors(next);
    if (!validTime || length <= 0) return;

    setPending({ courseLength: length, referenceTime: time });
  }

  async function handleConfirm() {
    if (!pending) return;

    setSubmitting(true);
    try {
      await apiFetch(`/api/classes/${classId}/start`, {
        method: "POST",
        body: JSON.stringify(pending),
      });
      await onStarted();
    } catch (err) {
      setPending(null);
      setErrors({ form: startErrorText(err) });
    } finally {
      setSubmitting(false);
    }
  }

  if (pending) {
    return (
      <div role="group" aria-labelledby="confirm-start-heading" className="max-w-md space-y-4 rounded border p-4">
        <h2
          id="confirm-start-heading"
          ref={headingRef}
          tabIndex={-1}
          className="font-heading text-xl font-extrabold text-navy outline-none"
        >
          Starta klassen?
        </h2>
        <p>
          Banlängd {pending.courseLength} m, referenstid {formatSeconds(pending.referenceTime)} s. Det går inte att ångra när
          klassen har startat.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="min-h-11 rounded bg-purple px-6 py-2 font-medium text-white disabled:opacity-50"
          >
            {submitting ? "Startar…" : "Ja, starta klassen"}
          </button>
          <button
            type="button"
            onClick={() => setPending(null)}
            disabled={submitting}
            className="min-h-11 rounded border px-6 py-2 font-medium disabled:opacity-50"
          >
            Ändra
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleReview} className="max-w-md space-y-4" noValidate>
      <div>
        <label className="block">
          <span className="block text-sm font-medium">Banlängd (meter)</span>
          <input
            inputMode="numeric"
            className="mt-1 min-h-11 w-full rounded border px-3 py-2"
            value={courseLength}
            onChange={(e) => setCourseLength(e.target.value)}
            aria-invalid={Boolean(errors.courseLength)}
            aria-describedby={errors.courseLength ? "course-length-error" : undefined}
          />
        </label>
        {errors.courseLength && (
          <span id="course-length-error" role="alert" className="mt-1 block text-sm text-red-700">
            {errors.courseLength}
          </span>
        )}
      </div>

      <div>
        <label className="block">
          <span className="block text-sm font-medium">Referenstid (sekunder)</span>
          <input
            inputMode="decimal"
            className="mt-1 min-h-11 w-full rounded border px-3 py-2"
            value={referenceTime}
            onChange={(e) => setReferenceTime(e.target.value)}
            aria-invalid={Boolean(errors.referenceTime)}
            aria-describedby={errors.referenceTime ? "reference-time-error" : undefined}
          />
        </label>
        {errors.referenceTime && (
          <span id="reference-time-error" role="alert" className="mt-1 block text-sm text-red-700">
            {errors.referenceTime}
          </span>
        )}
      </div>

      {errors.form && (
        <p role="alert" className="text-sm text-red-700">
          {errors.form}
        </p>
      )}

      <button ref={submitRef} type="submit" className="min-h-11 rounded bg-purple px-6 py-2 font-medium text-white">
        Starta klassen
      </button>
    </form>
  );
}
