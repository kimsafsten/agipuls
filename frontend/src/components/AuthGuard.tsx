"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { getRole, getToken } from "@/lib/auth";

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

  useEffect(() => {
    if (!isAuthorized) {
      router.replace("/login");
    }
  }, [isAuthorized, router]);

  if (!isAuthorized) return null;

  return <>{children}</>;
}
