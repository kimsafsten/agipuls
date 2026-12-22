"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { classLabel } from "@/components/AddEntryForm";
import { apiFetch } from "@/lib/api";
import { publicSwrOptions, type PublicCompetitionDetailsDto } from "@/lib/publicResults";

// Goes to another class of the same competition without the way back through the class list.
// It uses the same request as the class list, so it is often already fetched. If the classes
// cannot be had, or there is nothing to switch to, the switcher is left out and the page works without it.
// Choosing a class does not go there by itself: a keyboard user who arrows through the options would otherwise
// be sent to every class on the way (WCAG 3.2.2). The "Visa" button does the going. The page gives the
// switcher the class as its key, so that the choice starts over at the class being shown.
export default function ClassSwitcher({ competitionId, currentClassId }: { competitionId: string; currentClassId: string }) {
  const id = useId();
  const router = useRouter();
  const [chosen, setChosen] = useState(currentClassId);
  const { data } = useSWR<PublicCompetitionDetailsDto>(
    `/api/public/competitions/${competitionId}`,
    apiFetch,
    publicSwrOptions,
  );

  const classes = data?.classes ?? [];
  if (classes.length < 2 || !classes.some((c) => c.id === currentClassId)) return null;

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        Byt klass
      </label>
      <div className="mt-1 flex gap-2">
        <select
          id={id}
          value={chosen}
          onChange={(e) => setChosen(e.target.value)}
          className="min-h-11 min-w-0 flex-1 rounded border bg-white px-3 py-2"
        >
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {classLabel(c)}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={chosen === currentClassId}
          // Replaces the page, so that Back still leads to where the visitor came from.
          onClick={() => router.replace(`/competitions/${competitionId}/results/${chosen}`)}
          className="min-h-11 rounded bg-purple px-4 py-2 font-medium text-white disabled:opacity-50"
        >
          Visa
        </button>
      </div>
    </div>
  );
}
