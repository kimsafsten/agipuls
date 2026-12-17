"use client";

import { useEffect, useRef, useState } from "react";
import { useOnline } from "@/lib/connection";

export const RESTORED_NOTICE_MS = 5_000;

// Says when the connection to the server is gone, and for a moment when it is back. The status
// region is always there, so that screen readers announce what appears in it.
export default function ConnectionNotice({ onRestored }: { onRestored?: () => void }) {
  const online = useOnline();
  const [restored, setRestored] = useState(false);
  const wasOffline = useRef(false);
  const onRestoredRef = useRef(onRestored);

  useEffect(() => {
    onRestoredRef.current = onRestored;
  });

  useEffect(() => {
    if (!online) {
      // A restored message left over from before is not shown while offline, and replaced when back.
      wasOffline.current = true;
      return;
    }
    if (!wasOffline.current) return;
    wasOffline.current = false;
    setRestored(true);
    // What was on screen may be out of date, e.g. a count whose change never got an answer.
    onRestoredRef.current?.();
    const timer = setTimeout(() => setRestored(false), RESTORED_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [online]);

  const text = !online
    ? "Ingen anslutning. Ändringar sparas inte förrän anslutningen är tillbaka. Använd den utskrivna blanketten om det behövs."
    : restored
      ? "Anslutningen är tillbaka."
      : null;

  // Stays at the top of the screen while the list is scrolled, so that it is not missed.
  return (
    <p
      role="status"
      className={
        text
          ? `sticky top-0 z-20 mb-4 rounded border px-4 py-2 font-medium ${online ? "border-green-600 bg-green-50 text-green-800" : "border-red-600 bg-red-50 text-red-800"}`
          : undefined
      }
    >
      {text}
    </p>
  );
}
