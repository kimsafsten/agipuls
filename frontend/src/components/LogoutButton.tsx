"use client";

import { clearSession } from "@/lib/auth";
import { releaseHeldClassLock } from "@/lib/classLock";
import { hasUnsavedChanges, setUnsavedChanges } from "@/lib/unsavedChanges";
import { useSession } from "@/lib/useSession";

export default function LogoutButton() {
  const { token } = useSession();

  if (!token) return null;

  // Asked before the session is cleared: cancelling must not leave a typed time that can't be saved.
  function logout() {
    if (hasUnsavedChanges()) {
      if (!window.confirm("Det finns en tid som inte är sparad. Logga ut ändå?")) return;
      // Already confirmed, so the browser must not ask a second time.
      setUnsavedChanges(false);
    }
    // Before the session is cleared, since releasing needs it.
    releaseHeldClassLock();
    clearSession();
    // A full page load on purpose, so no data cached for the old session survives.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/login");
  }

  return (
    <button
      type="button"
      onClick={logout}
      className="min-h-11 whitespace-nowrap rounded border border-white px-4 font-medium text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
    >
      Logga ut
    </button>
  );
}
