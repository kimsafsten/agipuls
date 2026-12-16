import { apiFetch } from "@/lib/api";

const lockPath = (classId: string) => `/api/classes/${classId}/lock`;

// One request at a time, so that a release can't overtake the acquire sent after it.
let queue: Promise<unknown> = Promise.resolve();

function inOrder(request: () => Promise<unknown>) {
  const result = queue.then(request);
  queue = result.catch(() => {});
  return result;
}

// Lets the log out button, which is outside the class page, release the lock.
let heldClassId: string | null = null;

export function setHeldClass(classId: string | null): void {
  heldClassId = classId;
}

export function acquireClassLock(classId: string, takeOver: boolean) {
  return inOrder(() =>
    apiFetch(lockPath(classId), {
      method: "PUT",
      body: JSON.stringify({ takeOver }),
      signal: AbortSignal.timeout(10_000), // a hung request must not block the queue
    }),
  );
}

const sendRelease = (classId: string) => apiFetch(lockPath(classId), { method: "DELETE", keepalive: true });

// A failed release is ignored, since the lock expires anyway.
export function releaseClassLock(classId: string): void {
  void inOrder(() => sendRelease(classId)).catch(() => {});
}

// Sent at once, for when the page or the session is about to disappear.
export function releaseClassLockNow(classId: string): void {
  void sendRelease(classId).catch(() => {});
}

export function releaseHeldClassLock(): void {
  if (heldClassId) releaseClassLockNow(heldClassId);
}
