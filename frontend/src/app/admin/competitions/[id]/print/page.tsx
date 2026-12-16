"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { classLabel } from "@/components/AddEntryForm";
import { SecretaryFormSheet, StartListSheet } from "@/components/PrintSheets";
import { apiFetch } from "@/lib/api";
import { CLASS_STATUS } from "@/lib/classEnums";
import type { CompetitionStartListDto } from "@/lib/startList";

// Paper lists are searched by start number, so they don't follow the running order.
function byStartNumber(list: CompetitionStartListDto): CompetitionStartListDto {
  const entries = [...list.entries].sort((a, b) => (a.startNumber ?? Infinity) - (b.startNumber ?? Infinity));
  return { ...list, entries };
}

export default function PrintCompetitionPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useSWR<CompetitionStartListDto[]>(`/api/competitions/${id}/start-lists`, apiFetch);
  const [includeStartLists, setIncludeStartLists] = useState(true);
  const [includeSecretaryForms, setIncludeSecretaryForms] = useState(true);

  // Lists already on screen stay printable even if a later refetch fails.
  if (!data) {
    return error ? <p className="text-red-600">Kunde inte ladda startlistorna.</p> : <p>Laddar…</p>;
  }

  const withEntries = data.filter((list) => list.entries.length > 0);
  const published = withEntries.filter((list) => list.classInfo.status !== CLASS_STATUS.Draft).map(byStartNumber);
  const drafts = withEntries.filter((list) => list.classInfo.status === CLASS_STATUS.Draft);
  const nothingSelected = !includeStartLists && !includeSecretaryForms;

  return (
    <div>
      <div className="mb-8 space-y-4 print:hidden">
        <Link href={`/admin/competitions/${id}`} className="text-sm text-purple hover:underline">
          ← Tillbaka till tävlingen
        </Link>
        <h1 className="font-heading text-2xl font-extrabold text-navy">Skriv ut listor</h1>

        {/* There is an error alongside data when the lists on screen are from an earlier fetch. */}
        {error && (
          <p role="alert" className="max-w-2xl rounded border border-red-700 bg-red-50 px-4 py-2 text-red-700">
            Listorna kunde inte uppdateras och kan vara inaktuella. Sena ändringar kan saknas.
          </p>
        )}

        <fieldset className="flex flex-wrap gap-x-6 gap-y-2">
          <legend className="sr-only">Vilka listor ska skrivas ut?</legend>
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={includeStartLists}
              onChange={(e) => setIncludeStartLists(e.target.checked)}
            />
            Startlistor
          </label>
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={includeSecretaryForms}
              onChange={(e) => setIncludeSecretaryForms(e.target.checked)}
            />
            Sekretariatslistor
          </label>
        </fieldset>

        <button
          onClick={() => window.print()}
          disabled={published.length === 0 || nothingSelected}
          className="rounded bg-purple px-4 py-2 font-medium text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          Skriv ut
        </button>

        {drafts.length > 0 && (
          <p className="max-w-2xl rounded border border-amber-500 bg-amber-50 px-4 py-2">
            Inte med, eftersom startlistan inte är publicerad:{" "}
            {drafts.map((list) => classLabel({ id: list.classId, ...list.classInfo })).join(", ")}
          </p>
        )}
        {published.length === 0 && <p className="text-gray-600">Det finns inga publicerade startlistor att skriva ut.</p>}
      </div>

      {/* Only the sheets are in here, so that the first one doesn't start with a page break. */}
      <div>
        {includeStartLists && published.map((list) => <StartListSheet key={list.classId} list={list} />)}
        {includeSecretaryForms && published.map((list) => <SecretaryFormSheet key={list.classId} list={list} />)}
      </div>
    </div>
  );
}
