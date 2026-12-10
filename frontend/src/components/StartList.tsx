"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { ApiError, apiFetch } from "@/lib/api";
import type { StartListDto } from "@/lib/startList";

// ClassStatus.Draft = 0 — the start list can only be (re)generated or published before it's published
const DRAFT_STATUS = 0;

export default function StartList({ classId }: { classId: string }) {
  const { data, error, isLoading, mutate } = useSWR<StartListDto>(
    `/api/classes/${classId}/start-list`,
    apiFetch,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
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
      await mutate(generated, { revalidate: false });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handlePublish() {
    setIsSubmitting(true);
    setPublishError(null);
    try {
      const published = await apiFetch<StartListDto>(`/api/classes/${classId}/start-list/publish`, {
        method: "POST",
      });
      await mutate(published, { revalidate: false });
    } catch (err) {
      setPublishError(
        err instanceof ApiError && err.status === 409
          ? "Startlistan ändrades under publiceringen. Kontrollera den och försök igen."
          : "Kunde inte publicera startlistan. Försök igen.",
      );
      // Shows what changed, e.g. a late entry that still needs a start number.
      await mutate();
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

      {publishError && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {publishError}
        </p>
      )}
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
