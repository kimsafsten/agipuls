import { useSyncExternalStore } from "react";
import { getRole, getToken } from "@/lib/auth";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

// Used on the server and during hydration, where localStorage hasn't been read yet.
// undefined means "not known yet", while null from getToken means "signed out".
function getServerSnapshot() {
  return undefined;
}

export function useSession() {
  const token = useSyncExternalStore(subscribe, getToken, getServerSnapshot);
  const role = useSyncExternalStore(subscribe, getRole, getServerSnapshot);
  return { token, role };
}
