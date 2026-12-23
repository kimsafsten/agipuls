import { ApiError, apiFetch } from "@/lib/api";

const lockPath = (classId: string) => `/api/classes/${classId}/lock`;
const TIMEOUT_MS = 10_000;

// Tabs in one browser share the device id, so a release from one also drops a lock that another
// still holds. Writing this key is how the others hear of it and claim the lock again.
export const RELEASED_KEY = "agipuls.lockReleased";

// One request at a time, so that a release can't overtake the acquire sent after it.
let queue: Promise<unknown> = Promise.resolve();

function inOrder(request: () => Promise<unknown>) {
  const result = queue.then(request);
  queue = result.catch(() => {});
  return result;
}

// Lets the log out button, which is outside the class page, release the lock.
let heldClassId: string | null = null;

// Narrower than heldClassId: only true once the server has said that this device holds the lock.
// Not while it is still being asked for, and not while another device keeps this one out.
let lockConfirmed = false;

export function setHeldClass(classId: string | null): void {
  heldClassId = classId;
  lockConfirmed = false;
}

// A late answer for a class that has been left since must not mark the next one as held.
export function setLockConfirmed(classId: string, confirmed: boolean): void {
  if (heldClassId === classId) lockConfirmed = confirmed;
}

// Whether this device holds a class's lock, which leaving the class page would give up.
export function hasHeldClass(): boolean {
  return heldClassId !== null && lockConfirmed;
}

export function acquireClassLock(classId: string, takeOver: boolean) {
  const send = () =>
    apiFetch(lockPath(classId), {
      method: "PUT",
      body: JSON.stringify({ takeOver }),
      signal: AbortSignal.timeout(TIMEOUT_MS), // a hung request must not block the queue
    });

  // 409: another request changed the lock at the same moment. Asking once more tells who has it.
  return inOrder(() =>
    send().catch((err) => {
      if (err instanceof ApiError && err.status === 409) return send();
      throw err;
    }),
  );
}

function sendRelease(classId: string) {
  const request = apiFetch(lockPath(classId), {
    method: "DELETE",
    keepalive: true,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  localStorage.setItem(RELEASED_KEY, `${classId} ${Date.now()}`);
  return request;
}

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
