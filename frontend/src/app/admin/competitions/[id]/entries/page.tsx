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

// ClassStatus.Draft = 0, ClassStatus.StartListPublished = 1 — entries can only be deleted before the class starts
const DELETABLE_CLASS_STATUSES = [0, 1];

export default function EntriesPage() {
  const { id } = useParams<{ id: string }>();
  const { data: entries, error, isLoading, mutate } = useSWR<EntryDto[]>(`/api/competitions/${id}/entries`, apiFetch);
  const { data: classes, error: classesError } = useSWR<ClassOptionDto[]>(`/api/competitions/${id}/classes`, apiFetch);
  const [showAddForm, setShowAddForm] = useState(false);

  async function handleAdd(values: AddEntryValues) {
    await apiFetch(`/api/competitions/${id}/entries`, {
      method: "POST",
      body: JSON.stringify(values),
    });
    await mutate();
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

      <div className="mb-6">
        <button
          onClick={() => setShowAddForm((v) => !v)}
          className="rounded bg-purple px-4 py-2 font-medium text-white"
        >
          {showAddForm ? "Stäng formuläret" : "+ Lägg till anmälan"}
        </button>
        {showAddForm && (
          <div className="mt-4">
            {classesError && <p className="text-red-600">Kunde inte ladda klasserna.</p>}
            {classes && <AddEntryForm classes={classes} onSubmit={handleAdd} />}
          </div>
        )}
      </div>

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
