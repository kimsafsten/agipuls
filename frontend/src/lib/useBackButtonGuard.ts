"use client";

import { useEffect, useRef } from "react";
import { hasUnsavedChanges, LEAVE_PAGE_QUESTION } from "@/lib/unsavedChanges";

// Asks before the browser's back button leaves a page with unsaved input. The router offers no hook
// for it and the page is gone once the back navigation has happened, so once `active` an extra
// history entry with the same URL is kept on top. Back then lands on the same page and the question
// can be asked.
//
// The entry is not removed when the input is saved: `active` can flip quickly while a value is being
// typed, and history.back() is asynchronous. Instead back steps over the entry without asking when
// nothing is unsaved, so that one press still leaves. If the page is left through a link while the
// entry is there, it stays behind in the history. The entry is marked, so that coming back to it
// from the next page steps on to the page's own entry instead of showing the same page twice. A
// reload on the guard entry keeps its state, so the page steps on in the same way right after loading;
// the page's own entry is the one below, so nothing is lost.
//
// `active` only decides when the entry is added. Whether back is questioned is read from the shared
// flag in unsavedChanges.ts when it is pressed, which the caller must keep up to date: the log out
// button clears it after asking, so that leaving is not questioned a second time.
const GUARD_MARKER = "agipulsBackGuard";

function pushGuard(): void {
  window.history.pushState({ ...window.history.state, [GUARD_MARKER]: true }, "", window.location.href);
}

export function useBackButtonGuard(active: boolean): void {
  // Whether the extra entry is on top of the history. Survives the effect running again (React
  // strict mode) without pushing a second entry.
  const guardPushed = useRef(false);

  // Set once, also when strict mode runs the mount effect twice.
  const leftoverSkipped = useRef(false);

  useEffect(() => {
    if (leftoverSkipped.current) return;
    leftoverSkipped.current = true;
    // Arrived on a guard entry left behind by an earlier visit: it looks the same as the page's own
    // entry, which is the next one back.
    if (window.history.state?.[GUARD_MARKER]) window.history.back();
  }, []);

  useEffect(() => {
    if (active && !guardPushed.current) {
      pushGuard();
      guardPushed.current = true;
    }
  }, [active]);

  useEffect(() => {
    const onPopState = () => {
      if (!guardPushed.current) return;
      // Back has gone from the extra entry to the page's own entry.
      // The flag is checked, so that leaving is not questioned after the log out button has asked.
      if (hasUnsavedChanges() && !window.confirm(LEAVE_PAGE_QUESTION)) {
        pushGuard();
        return;
      }
      // One more step leaves the page.
      guardPushed.current = false;
      window.history.back();
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
}
