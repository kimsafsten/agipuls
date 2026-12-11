"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { homePathForRole } from "@/lib/auth";
import { useSession } from "@/lib/useSession";

type Role = "Admin" | "Secretary";

export default function AuthGuard({ role, children }: { role: Role; children: React.ReactNode }) {
  const router = useRouter();
  const { token, role: currentRole } = useSession();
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
