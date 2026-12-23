"use client";

import { useState } from "react";
import { SECONDARY_BUTTON_CLASS } from "@/lib/buttonStyles";

// Says that something could not be loaded and offers to try again. onRetry is usually the mutate of
// the SWR hook that failed; the button waits for it, so a click is never met with silence.
export default function LoadError({
  children,
  onRetry,
  className,
}: {
  children: React.ReactNode;
  onRetry: () => unknown;
  className?: string;
}) {
  const [retrying, setRetrying] = useState(false);

  async function handleRetry() {
    // aria-disabled rather than disabled, so that the keyboard focus stays on the button.
    if (retrying) return;
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  }

  return (
    <div className={className}>
      <p role="alert" className="text-red-700">
        {children}
      </p>
      <button
        type="button"
        onClick={handleRetry}
        aria-disabled={retrying}
        className={`${SECONDARY_BUTTON_CLASS} mt-2 aria-disabled:cursor-wait aria-disabled:opacity-60`}
      >
        {retrying ? "Försöker igen…" : "Försök igen"}
      </button>
    </div>
  );
}
