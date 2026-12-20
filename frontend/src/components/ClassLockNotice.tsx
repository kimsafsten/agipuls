"use client";

import { useEffect, useRef, useState } from "react";
import type { ClassLockState } from "@/lib/useClassLock";

// Shown instead of the class while this device doesn't hold its lock.
export default function ClassLockNotice({
  lock,
  onTakeOver,
}: {
  lock: Exclude<ClassLockState, { status: "held" }>;
  onTakeOver: () => Promise<boolean>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [failed, setFailed] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const takeOverRef = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);

  // The confirmation and the button that opens it replace each other, so focus is moved along.
  useEffect(() => {
    if (confirming) headingRef.current?.focus();
    else if (cancelled.current) takeOverRef.current?.focus();
  }, [confirming]);

  if (lock.status === "checking") return <p>Laddar…</p>;
  if (lock.status === "error") {
    return <p className="text-red-700">Kunde inte öppna klassen. Försöker igen automatiskt.</p>;
  }

  async function handleConfirm() {
    setSubmitting(true);
    setFailed(false);
    // On success this notice is replaced by the class.
    if (!(await onTakeOver())) {
      setFailed(true);
      setSubmitting(false);
    }
  }

  if (confirming) {
    return (
      <div role="group" aria-labelledby="take-over-heading" className="max-w-md space-y-4 rounded border p-4">
        <h2
          id="take-over-heading"
          ref={headingRef}
          tabIndex={-1}
          className="font-heading text-xl font-extrabold text-navy outline-none"
        >
          Ta över klassen?
        </h2>
        <p>{lock.holderName} kan då inte längre ändra något i klassen.</p>
        {failed && (
          <p role="alert" className="text-sm text-red-700">
            Kunde inte ta över. Försök igen.
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="min-h-11 rounded bg-purple px-6 py-2 font-medium text-white disabled:opacity-50"
          >
            {submitting ? "Tar över…" : "Ja, ta över"}
          </button>
          <button
            type="button"
            onClick={() => {
              cancelled.current = true;
              setFailed(false);
              setConfirming(false);
            }}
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
    <div className="max-w-md space-y-4 rounded border p-4">
      <div role="alert" className="space-y-2">
        <p className="font-medium">
          {lock.holderName} {lock.tookOver ? "har tagit över klassen" : "har klassen öppen"} på en annan enhet.
        </p>
        <p className="text-gray-700">
          {lock.tookOver ? "Du kan inte längre ändra något här." : "Du kommer in automatiskt när klassen blir ledig."}
        </p>
      </div>
      <button
        ref={takeOverRef}
        type="button"
        onClick={() => setConfirming(true)}
        className="min-h-11 rounded border border-navy px-6 py-2 font-medium text-navy"
      >
        Ta över
      </button>
    </div>
  );
}
