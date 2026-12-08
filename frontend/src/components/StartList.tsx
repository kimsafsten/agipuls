"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { apiFetch } from "@/lib/api";

type ClassInfoDto = {
  type: number;
  level: number;
  customLevelName: string;
  sizeCategory: number;
  judgeName: string;
  status: number;
  competitionName: string;
};

type StartListEntryDto = {
  entryId: string;
  startNumber: number | null;
  dogName: string;
  dogBreed: string;
  handlerName: string;
};

type StartListDto = {
  classInfo: ClassInfoDto;
  entries: StartListEntryDto[];
};

// ClassStatus.Draft = 0 — the start list can only be (re)generated or published before it's published
const DRAFT_STATUS = 0;

export default function StartList({ classId }: { classId: string }) {
  const { data, error, isLoading, mutate } = useSWR<StartListDto>(
    `/api/classes/${classId}/start-list`,
    apiFetch,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const canEdit = data?.classInfo.status === DRAFT_STATUS;
  const isPublished = data !== undefined && !canEdit;
  const hasGeneratedStartOrder = data?.entries.every((entry) => entry.startNumber !== null) ?? false;
  const canGenerate = canEdit && !isSubmitting;
  const canPublish = canEdit && hasGeneratedStartOrder && !isSubmitting;

  async function handleGenerate() {
    setIsSubmitting(true);
    try {
      const generated = await apiFetch<StartListDto>(`/api/classes/${classId}/start-list/generate`, {
        method: "POST",
      });
      await mutate(generated);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handlePublish() {
    setIsSubmitting(true);
    try {
      const published = await apiFetch<StartListDto>(`/api/classes/${classId}/start-list/publish`, {
        method: "POST",
      });
      await mutate(published);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="mt-2 rounded border p-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={handleGenerate}
          disabled={!canGenerate}
          title={canEdit ? undefined : "Startlistan är redan publicerad"}
          className="rounded bg-purple px-3 py-1.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          Lotta startordning
        </button>
        <button
          onClick={handlePublish}
          disabled={!canPublish}
          title={
            !canEdit
              ? "Startlistan är redan publicerad"
              : !hasGeneratedStartOrder
                ? "Lotta startordningen innan du publicerar startlistan"
                : undefined
          }
          className="rounded bg-navy px-3 py-1.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          Publicera startlista
        </button>
        {isPublished && (
          <Link href={`/admin/classes/${classId}/print-start-list`} className="text-sm text-purple hover:underline">
            Skriv ut startlista →
          </Link>
        )}
      </div>

      {isLoading && <p className="mt-2 text-sm">Laddar…</p>}
      {error && <p className="mt-2 text-sm text-red-600">Kunde inte ladda startlistan.</p>}
      {data?.entries.length === 0 && <p className="mt-2 text-sm text-gray-600">Inga anmälningar i den här klassen.</p>}

      {data && data.entries.length > 0 && (
        <ol className="mt-2 divide-y text-sm">
          {data.entries.map((entry) => (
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
