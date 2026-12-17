"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { classLabel } from "@/components/AddEntryForm";
import { ResultSheet, SecretaryFormSheet, StartListSheet } from "@/components/PrintSheets";
import ResultPrintPicker, { hasCounts, type ResultChoice } from "@/components/ResultPrintPicker";
import { apiFetch } from "@/lib/api";
import { CLASS_STATUS } from "@/lib/classEnums";
import type { PublicClassResultsDto } from "@/lib/publicResults";
import type { CompetitionStartListDto } from "@/lib/startList";

// Paper lists are searched by start number, so they don't follow the running order.
function byStartNumber(list: CompetitionStartListDto): CompetitionStartListDto {
  const entries = [...list.entries].sort((a, b) => (a.startNumber ?? Infinity) - (b.startNumber ?? Infinity));
  return { ...list, entries };
}

export default function PrintCompetitionPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useSWR<CompetitionStartListDto[]>(`/api/competitions/${id}/start-lists`, apiFetch);
  const [includeResults, setIncludeResults] = useState(false);
  // null until the box is clicked. Until then it follows the result lists: those are printed after
  // the competition, when the other lists are no longer needed.
  const [startListsChoice, setIncludeStartLists] = useState<boolean | null>(null);
  const [secretaryFormsChoice, setIncludeSecretaryForms] = useState<boolean | null>(null);
  const includeStartLists = startListsChoice ?? !includeResults;
  const includeSecretaryForms = secretaryFormsChoice ?? !includeResults;
  const [choices, setChoices] = useState<Record<string, ResultChoice>>({});
  const selectedIds = includeResults ? Object.keys(choices).filter((classId) => choices[classId].selected) : [];
  // One request per class, but all or nothing, so a print never holds just some of them.
  const { data: results, error: resultsError } = useSWR(
    selectedIds.length > 0 ? ["print-results", ...selectedIds] : null,
    async () =>
      Object.fromEntries(
        await Promise.all(
          selectedIds.map(async (classId) => {
            const result = await apiFetch<PublicClassResultsDto>(`/api/public/classes/${classId}/results`);
            return [classId, result] as const;
          }),
        ),
      ),
  );

  // Lists already on screen stay printable even if a later refetch fails.
  if (!data) {
    return error ? <p className="text-red-600">Kunde inte ladda startlistorna.</p> : <p>Laddar…</p>;
  }

  const withEntries = data.filter((list) => list.entries.length > 0);
  const published = withEntries.filter((list) => list.classInfo.status !== CLASS_STATUS.Draft).map(byStartNumber);
  const drafts = withEntries.filter((list) => list.classInfo.status === CLASS_STATUS.Draft);
  const finished = published.filter((list) => list.classInfo.status === CLASS_STATUS.Finished);
  const selected = finished.filter((list) => selectedIds.includes(list.classId));
  const countsMissing = selected.some((list) => !hasCounts(choices[list.classId]));
  const resultsPending = selected.length > 0 && !results;
  const nothingSelected = !includeStartLists && !includeSecretaryForms && selected.length === 0;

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
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={includeResults}
              disabled={finished.length === 0}
              onChange={(e) => setIncludeResults(e.target.checked)}
            />
            Resultatlistor
          </label>
        </fieldset>

        {finished.length === 0 && (
          <p className="text-gray-600">Resultatlistor kan skrivas ut när en klass är avslutad.</p>
        )}
        {includeResults && finished.length > 0 && (
          <ResultPrintPicker
            classes={finished}
            choices={choices}
            onChange={(classId, choice) => setChoices((all) => ({ ...all, [classId]: choice }))}
          />
        )}
        {countsMissing && <p>Fyll i antal priser och rosetter för varje vald klass.</p>}
        {resultsPending && !resultsError && <p>Laddar resultaten…</p>}
        {resultsPending && resultsError && (
          <p role="alert" className="text-red-600">
            Kunde inte ladda resultaten.
          </p>
        )}

        <button
          onClick={() => window.print()}
          disabled={published.length === 0 || nothingSelected || countsMissing || resultsPending}
          className="rounded bg-purple px-4 py-2 font-medium text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          Skriv ut
        </button>

        {(includeStartLists || includeSecretaryForms) && drafts.length > 0 && (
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
        {results &&
          selected
            .filter((list) => hasCounts(choices[list.classId]))
            .map((list) => (
              <ResultSheet
                key={list.classId}
                list={list}
                results={results[list.classId]}
                prizes={Number(choices[list.classId].prizes)}
                rosettes={Number(choices[list.classId].rosettes)}
              />
            ))}
      </div>
    </div>
  );
}
