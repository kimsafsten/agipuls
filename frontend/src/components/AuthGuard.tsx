"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { getRole, getToken, homePathForRole } from "@/lib/auth";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

// Used on the server and during hydration, where localStorage hasn't been read yet.
// undefined means "not known yet", while null from getToken means "signed out".
function getServerSnapshot() {
  return undefined;
}

type Role = "Admin" | "Secretary";

export default function AuthGuard({ role, children }: { role: Role; children: React.ReactNode }) {
  const router = useRouter();
  const token = useSyncExternalStore(subscribe, getToken, getServerSnapshot);
  const currentRole = useSyncExternalStore(subscribe, getRole, getServerSnapshot);
  const isAuthorized = Boolean(token) && currentRole === role;

  // Someone logged in with the other role goes to their own area, not back to the login page.
  const hasKnownRole = currentRole === "Admin" || currentRole === "Secretary";
  const redirectTo = token && hasKnownRole ? homePathForRole(currentRole) : "/login";

  useEffect(() => {
    if (token !== undefined && !isAuthorized) {
      router.replace(redirectTo);
    }
  }, [token, isAuthorized, redirectTo, router]);

  if (!isAuthorized) return null;

  return <>{children}</>;
}
