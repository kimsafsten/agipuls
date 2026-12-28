"use client";

import { useCallback, useEffect, useRef } from "react";

export const TOAST_DURATION_MS = 6000;

// A short confirmation that goes away by itself. It stays where it is put in the page rather than
// floating over it, so it can't cover controls or the on-screen keyboard, and it keeps its place
// empty (the wrapper decides how tall that is). The live region is always rendered, so screen
// readers announce what appears in it. The timer waits while the toast is hovered or has focus,
// and starts over when it lets go; a touch is not held, as a finger leaves no "leave" event until
// something else is tapped. It only confirms: anything the user still needs, such as an
// undo, belongs in the page itself.
export default function Toast({
  message,
  onDismiss,
  durationMs = TOAST_DURATION_MS,
  // False when another live region already announces the same text, so that it is read once.
  announce = true,
  action,
  className = "",
}: {
  message: string | null;
  onDismiss: () => void;
  durationMs?: number;
  announce?: boolean;
  action?: { label: string; onClick: () => void };
  className?: string;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const holds = useRef({ hover: false, focus: false });
  const onDismissRef = useRef(onDismiss);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  });

  const schedule = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onDismissRef.current(), durationMs);
  }, [durationMs]);

  // A new message gets the whole time, even if the pointer is still over the toast.
  useEffect(() => {
    holds.current = { hover: false, focus: false };
    if (!message) return;
    schedule();
    return () => clearTimeout(timer.current);
  }, [message, schedule]);

  function hold(kind: "hover" | "focus", on: boolean) {
    holds.current[kind] = on;
    if (holds.current.hover || holds.current.focus) clearTimeout(timer.current);
    else if (message) schedule();
  }

  return (
    <div
      onPointerEnter={(e) => e.pointerType === "mouse" && hold("hover", true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && hold("hover", false)}
      onFocus={() => hold("focus", true)}
      onBlur={() => hold("focus", false)}
      className={`flex items-center gap-3 ${message ? "rounded border border-green-700 bg-green-50 px-3 py-2" : ""} ${className}`}
    >
      <p
        role={announce ? "status" : undefined}
        aria-hidden={!announce}
        className="line-clamp-2 min-w-0 flex-1 font-medium break-words text-green-900"
      >
        {message}
      </p>
      {message && action && (
        <button
          type="button"
          onClick={action.onClick}
          className="min-h-11 shrink-0 rounded border border-green-700 px-4 py-1 font-medium text-green-900"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
