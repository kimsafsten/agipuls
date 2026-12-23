import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, CLASS_LOCKED_EVENT } from "@/lib/api";
import {
  acquireClassLock,
  RELEASED_KEY,
  releaseClassLock,
  releaseClassLockNow,
  setHeldClass,
  setLockConfirmed,
} from "@/lib/classLock";

export const HEARTBEAT_MS = 20_000;
// Gives another tab's release time to reach the server before the lock is claimed again.
export const RECLAIM_DELAY_MS = 1_000;

export type ClassLockState =
  | { status: "checking" }
  | { status: "held" }
  | { status: "taken"; holderName: string; tookOver: boolean } // tookOver: taken from this device
  | { status: "error" };

// Holds the class's lock while `enabled`, so that only one secretary device at a time works in it.
export function useClassLock(classId: string, enabled: boolean) {
  const [state, setState] = useState<ClassLockState>({ status: "checking" });
  const held = useRef(false);
  // Set when another device has taken the class from this one. From then on only takeOver() claims
  // it again, so that a forgotten screen never grabs it back while the new holder's device sleeps.
  const displaced = useRef(false);

  // True if the lock is held afterwards.
  const claim = useCallback(
    async (takeOver: boolean) => {
      if (displaced.current && !takeOver) return false;
      try {
        await acquireClassLock(classId, takeOver);
        held.current = true;
        displaced.current = false;
        setLockConfirmed(classId, true);
        setState({ status: "held" });
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.status === 423) {
          displaced.current ||= held.current;
          held.current = false;
          setLockConfirmed(classId, false);
          const { holderName } = JSON.parse(err.message) as { holderName: string };
          setState({ status: "taken", holderName, tookOver: displaced.current });
        } else {
          // A network glitch keeps what is on screen; the next heartbeat asks again.
          setState((current) => (current.status === "checking" ? { status: "error" } : current));
        }
        return false;
      }
    },
    [classId],
  );

  useEffect(() => {
    if (!enabled) return;
    held.current = false;
    displaced.current = false;
    setHeldClass(classId);

    const renew = () => void claim(false);
    const onVisible = () => {
      if (document.visibilityState === "visible") renew();
    };
    const onPageHide = () => releaseClassLockNow(classId);
    let reclaim: ReturnType<typeof setTimeout> | undefined;
    // Only fires for what other tabs write.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== RELEASED_KEY || !event.newValue?.startsWith(`${classId} `)) return;
      clearTimeout(reclaim);
      reclaim = setTimeout(renew, RECLAIM_DELAY_MS);
    };

    renew();
    const timer = setInterval(renew, HEARTBEAT_MS);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener(CLASS_LOCKED_EVENT, renew);
    window.addEventListener("storage", onStorage);

    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener(CLASS_LOCKED_EVENT, renew);
      window.removeEventListener("storage", onStorage);
      clearTimeout(reclaim);
      setHeldClass(null);
      releaseClassLock(classId);
    };
  }, [classId, enabled, claim]);

  return { state, takeOver: () => claim(true) };
}
