"use client";

import useSWR from "swr";
import { apiFetch } from "@/lib/api";

type StartListEntryDto = {
  entryId: string;
  startNumber: number | null;
  dogName: string;
  dogBreed: string;
  handlerName: string;
};

// ClassStatus.Draft = 0 — the start list can only be (re)generated before it's published
const DRAFT_STATUS = 0;

export default function StartList({ classId, classStatus }: { classId: string; classStatus: number }) {
  const { data, error, isLoading, mutate } = useSWR<StartListEntryDto[]>(
    `/api/classes/${classId}/start-list`,
    apiFetch,
  );
  const canGenerate = classStatus === DRAFT_STATUS;

  async function handleGenerate() {
    const generated = await apiFetch<StartListEntryDto[]>(`/api/classes/${classId}/start-list/generate`, {
      method: "POST",
    });
    await mutate(generated);
  }

  return (
    <div className="mt-2 rounded border p-3">
      <button
        onClick={handleGenerate}
        disabled={!canGenerate}
        title={canGenerate ? undefined : "Startlistan är redan publicerad"}
        className="rounded bg-purple px-3 py-1.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40"
      >
        Lotta startordning
      </button>

      {isLoading && <p className="mt-2 text-sm">Laddar…</p>}
      {error && <p className="mt-2 text-sm text-red-600">Kunde inte ladda startlistan.</p>}
      {data?.length === 0 && <p className="mt-2 text-sm text-gray-600">Inga anmälningar i den här klassen.</p>}

      {data && data.length > 0 && (
        <ol className="mt-2 divide-y text-sm">
          {data.map((entry) => (
            <li key={entry.entryId} className="flex gap-2 py-1">
              <span className="w-8 font-medium text-navy">{entry.startNumber ?? "–"}</span>
              <span>
                {entry.dogName}
                {entry.dogBreed && <span className="text-gray-600"> ({entry.dogBreed})</span>} · {entry.handlerName}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
