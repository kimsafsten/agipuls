"use client";

import { useState } from "react";
import useSWR from "swr";
import Link from "next/link";
import { useParams } from "next/navigation";
import AddEntryForm, { AddEntryValues, ClassOptionDto, classLabel } from "@/components/AddEntryForm";
import { apiFetch, ApiError } from "@/lib/api";

type EntryDto = {
  id: string;
  classId: string;
  classType: number;
  classLevel: number;
  classCustomLevelName: string;
  classSizeCategory: number;
  classStatus: number;
  dogName: string;
  dogBreed: string;
  dateOfBirth: string;
  handlerName: string;
  handlerEmail: string;
  startNumber: number | null;
};

type ImportResultDto = {
  importedCount: number;
  skippedRows: { row: number; reason: string }[];
};

// ClassStatus.Draft = 0, ClassStatus.StartListPublished = 1 — entries can only be deleted before the class starts
const DELETABLE_CLASS_STATUSES = [0, 1];

// Translates the known English reason strings the import endpoint returns (EntriesController.Import)
// into Swedish; falls back to the raw text for a reason it doesn't recognize.
export function translateSkipReason(reason: string): string {
  if (reason === "Missing dog name.") {
    return "Hundens namn saknas.";
  }

  const unknownSize = /^Unknown size: '(.*)'$/.exec(reason);
  if (unknownSize) {
    return `Okänd storlek: "${unknownSize[1]}"`;
  }

  const unparseableDate = /^Unparseable date of birth: '(.*)'$/.exec(reason);
  if (unparseableDate) {
    return `Kunde inte tolka födelsedatum: "${unparseableDate[1]}"`;
  }

  const unknownClass = /^Unknown class: '(.*)'$/.exec(reason);
  if (unknownClass) {
    return `Okänd klass: "${unknownClass[1]}"`;
  }

  const duplicate = /^Duplicate: dog '(.*)' already entered in '(.*)'$/.exec(reason);
  if (duplicate) {
    return `Dubblett: hunden "${duplicate[1]}" är redan anmäld i "${duplicate[2]}"`;
  }

  const finishedClass = /^Class is finished: '(.*)'$/.exec(reason);
  if (finishedClass) {
    return `Klassen är avslutad: "${finishedClass[1]}"`;
  }

  return reason;
}

export default function EntriesPage() {
  const { id } = useParams<{ id: string }>();
  const { data: entries, error, isLoading, mutate } = useSWR<EntryDto[]>(`/api/competitions/${id}/entries`, apiFetch);
  const { data: classes, error: classesError } = useSWR<ClassOptionDto[]>(`/api/competitions/${id}/classes`, apiFetch);
  const [showAddForm, setShowAddForm] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResultDto | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  async function handleAdd(values: AddEntryValues) {
    await apiFetch(`/api/competitions/${id}/entries`, {
      method: "POST",
      body: JSON.stringify(values),
    });
    await mutate();
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setImportError(null);
    setImportResult(null);
    setImporting(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const result = await apiFetch<ImportResultDto>(`/api/competitions/${id}/import`, {
        method: "POST",
        body: formData,
      });
      setImportResult(result);
      await mutate();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setImportError("En klass ändrades under importen. Försök igen.");
      } else {
        setImportError("Kunde inte importera anmälningslistan. Kontrollera att filen är en giltig .xlsx-fil.");
      }
    } finally {
      setImporting(false);
    }
  }

  async function handleDelete(entry: EntryDto) {
    if (!confirm(`Ta bort anmälan för ${entry.dogName}?`)) {
      return;
    }

    try {
      await apiFetch(`/api/entries/${entry.id}`, { method: "DELETE" });
      await mutate();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        alert("Anmälan kan inte tas bort eftersom klassen redan har startat.");
      } else {
        alert("Kunde inte ta bort anmälan.");
      }
    }
  }

  if (isLoading) return <p>Laddar…</p>;
  if (error) return <p className="text-red-600">Kunde inte ladda anmälningarna.</p>;

  return (
    <div>
      <Link href={`/admin/competitions/${id}`} className="text-sm text-purple hover:underline">
        ← Tillbaka till tävlingen
      </Link>

      <h1 className="font-heading text-3xl font-extrabold text-navy mt-2 mb-6">Anmälningar</h1>

      <div className="mb-6 flex flex-wrap items-center gap-4">
        <button
          onClick={() => setShowAddForm((v) => !v)}
          className="rounded bg-purple px-4 py-2 font-medium text-white"
        >
          {showAddForm ? "Stäng formuläret" : "+ Lägg till anmälan"}
        </button>

        <label className="cursor-pointer rounded border border-purple px-4 py-2 font-medium text-purple hover:bg-purple/5">
          {importing ? "Importerar…" : "Importera från Excel"}
          <input
            type="file"
            accept=".xlsx"
            className="hidden"
            disabled={importing}
            onChange={handleImport}
          />
        </label>
      </div>

      {showAddForm && (
        <div className="mb-6">
          {classesError && <p className="text-red-600">Kunde inte ladda klasserna.</p>}
          {classes && <AddEntryForm classes={classes} onSubmit={handleAdd} />}
        </div>
      )}

      {importError && <p className="mb-6 text-sm text-red-600">{importError}</p>}
      {importResult && (
        <div className="mb-6 text-sm">
          <p>{importResult.importedCount} anmälningar importerades.</p>
          {importResult.skippedRows.length > 0 && (
            <div className="mt-1 text-gray-600">
              <p>{importResult.skippedRows.length} rader kunde inte importeras:</p>
              <ul className="list-disc pl-5">
                {importResult.skippedRows.map((r) => (
                  <li key={r.row}>
                    Rad {r.row}: {translateSkipReason(r.reason)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <h2 className="font-heading text-2xl font-bold text-navy mt-10 mb-4">Anmälda</h2>
      {entries?.length === 0 && <p>Inga anmälningar än.</p>}

      <ul className="max-w-3xl divide-y">
        {entries?.map((entry) => {
          const canDelete = DELETABLE_CLASS_STATUSES.includes(entry.classStatus);
          return (
            <li key={entry.id} className="flex items-center justify-between gap-2 py-3">
              <div>
                <span className="font-medium text-navy">
                  {entry.dogName}
                  {entry.dogBreed && <span className="text-gray-600"> ({entry.dogBreed})</span>}
                </span>
                <span className="ml-2 text-sm text-gray-600">
                  {classLabel({
                    id: entry.classId,
                    type: entry.classType,
                    level: entry.classLevel,
                    customLevelName: entry.classCustomLevelName,
                    sizeCategory: entry.classSizeCategory,
                  })}{" "}
                  · {entry.handlerName} · {entry.handlerEmail}
                </span>
              </div>
              <button
                onClick={() => handleDelete(entry)}
                disabled={!canDelete}
                title={canDelete ? undefined : "Klassen har redan startat"}
                className="text-sm text-red-600 hover:underline disabled:cursor-not-allowed disabled:opacity-40"
              >
                Ta bort
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
