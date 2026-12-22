"use client";

import { useId } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { classLabel } from "@/components/AddEntryForm";
import { apiFetch } from "@/lib/api";
import { publicSwrOptions, type PublicCompetitionDetailsDto } from "@/lib/publicResults";

// Goes to another class of the same competition without the way back through the class list.
// It uses the same request as the class list, so it is often already fetched. If the classes
// cannot be had, or there is nothing to switch to, the switcher is left out and the page works without it.
export default function ClassSwitcher({ competitionId, currentClassId }: { competitionId: string; currentClassId: string }) {
  const id = useId();
  const router = useRouter();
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
      <select
        id={id}
        value={currentClassId}
        // Replaces the page, so that Back still leads to where the visitor came from.
        onChange={(e) => router.replace(`/competitions/${competitionId}/results/${e.target.value}`)}
        className="mt-1 min-h-11 w-full rounded border bg-white px-3 py-2"
      >
        {classes.map((c) => (
          <option key={c.id} value={c.id}>
            {classLabel(c)}
          </option>
        ))}
      </select>
    </div>
  );
}
