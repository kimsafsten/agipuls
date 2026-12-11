// Mirrors what the backend accepts when an entry is moved (RunningOrderMover), so the screens
// only offer moves that will be accepted.
//
// A "locked" entry has completed its run: it can't be moved, and nothing can be placed before it.
// Returns the first position (1-based) that the entry at `index` may be moved to. When the entry
// is ahead of the last locked one it takes that one's place in line, otherwise it goes right after.
export function firstAllowedPosition(locked: readonly boolean[], index: number): number {
  const lastLocked = locked.lastIndexOf(true);
  if (lastLocked === -1) return 1;
  return index < lastLocked ? lastLocked + 1 : lastLocked + 2;
}
