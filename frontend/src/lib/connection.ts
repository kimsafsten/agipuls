import { useSyncExternalStore } from "react";

// Whether the server can be reached, as far as this page knows. Set from the requests themselves,
// since the browser's own online flag stays true on a network that is connected but not working.
let online = true;
const listeners = new Set<() => void>();

export function setOnline(value: boolean): void {
  if (value === online) return;
  online = value;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // The browser knows when the device itself has lost its network. Coming back is only believed
  // once a request gets through, because the flag is optimistic.
  const goOffline = () => setOnline(false);
  window.addEventListener("offline", goOffline);
  if (!navigator.onLine) setOnline(false);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("offline", goOffline);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => online,
    () => true, // server render: assume a connection
  );
}
