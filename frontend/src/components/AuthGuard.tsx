"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { getRole, getToken, homePathForRole } from "@/lib/auth";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

function getServerSnapshot() {
  return null;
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
    if (!isAuthorized) {
      router.replace(redirectTo);
    }
  }, [isAuthorized, redirectTo, router]);

  if (!isAuthorized) return null;

  return <>{children}</>;
}
