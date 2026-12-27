import { useState } from "react";
import type { KeyedMutator } from "swr";
import { arrayMove } from "@dnd-kit/sortable";
import { ApiError, apiFetch, isSignedOut, NetworkError, SIGNED_OUT_CHANGE_MESSAGE } from "@/lib/api";

type WithEntries = { entries: { entryId: string }[] };

// Moves an entry in the running order: the list is reordered at once, the server is asked, and
// the old order comes back if it says no. `data` is the SWR data of the screen, `path` the move
// endpoint of the class (admin or secretary). `afterMove` changes whatever else in the reordered
// list the server changes on a move, so that it shows at once too.
export function useMoveEntry<T extends WithEntries>(
  path: string,
  data: T | undefined,
  mutate: KeyedMutator<T>,
  afterMove: (reordered: T) => T = (reordered) => reordered,
) {
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function move(entryId: string, newPosition: number) {
    if (!data) return;
    const from = data.entries.findIndex((entry) => entry.entryId === entryId);
    if (from === -1 || from === newPosition - 1) return;

    const reordered = afterMove({ ...data, entries: arrayMove(data.entries, from, newPosition - 1) });

    setMoving(true);
    setError(null);
    try {
      await mutate(
        async () => {
          await apiFetch(path, { method: "POST", body: JSON.stringify({ entryId, newPosition }) });
          return reordered;
        },
        { optimisticData: reordered, rollbackOnError: true, revalidate: true },
      );
    } catch (err) {
      if (isSignedOut(err)) {
        // The list is already back in its old order, and refetching would be refused too.
        setError(SIGNED_OUT_CHANGE_MESSAGE);
        return;
      }
      if (err instanceof ApiError && err.status === 409) {
        setError("Ordningen kunde inte ändras. Klassen har ändrats eller så har hunden redan gått. Listan har uppdaterats.");
      } else if (err instanceof NetworkError) {
        setError("Ingen anslutning: ordningen är inte bekräftad som ändrad. Försök igen när anslutningen är tillbaka.");
      } else {
        setError("Kunde inte flytta. Försök igen.");
      }
      // Shows what the class looks like now.
      await mutate();
    } finally {
      setMoving(false);
    }
  }

  return { move, moving, error };
}
