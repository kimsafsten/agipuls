"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { apiFetch } from "@/lib/api";
import { classLabel } from "@/components/AddEntryForm";
import type { CompetitionDto } from "@/components/CompetitionForm";
import { CLASS_STATUSES } from "@/lib/classEnums";
import FormattedDate from "@/components/FormattedDate";
import type { ClassDto } from "@/lib/secretary";

export default function SecretaryHome() {
  const [competitionId, setCompetitionId] = useState<string | null>(null);
  const competitions = useSWR<CompetitionDto[]>("/api/secretary/competitions", apiFetch);
  const classes = useSWR<ClassDto[]>(
    competitionId ? `/api/secretary/competitions/${competitionId}/classes` : null,
    apiFetch,
  );

  return (
    // The secretary layout is wide for the result screen; the pickers keep the usual page width.
    <div className="mx-auto max-w-5xl">
      <h1 className="font-heading text-3xl font-extrabold text-navy">Välj tävling</h1>

      {competitions.isLoading && <p className="mt-6">Laddar…</p>}
      {competitions.error && <p className="mt-6 text-red-700">Kunde inte ladda tävlingar.</p>}
      {competitions.data?.length === 0 && <p className="mt-6 text-gray-600">Inga tävlingar än.</p>}

      <ul className="mt-6 space-y-2">
        {competitions.data?.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => setCompetitionId(c.id)}
              aria-pressed={c.id === competitionId}
              className="min-h-11 w-full rounded border px-4 py-2 text-left aria-pressed:border-purple aria-pressed:bg-purple/10"
            >
              <span className="font-medium text-navy">{c.name}</span>
              <span className="ml-2 text-sm text-gray-600">
                {c.location} · <FormattedDate iso={c.date} />
              </span>
            </button>
          </li>
        ))}
      </ul>

      {competitionId && (
        <section className="mt-8" aria-labelledby="classes-heading">
          <h2 id="classes-heading" className="font-heading text-2xl font-extrabold text-navy">
            Välj klass
          </h2>

          {classes.isLoading && <p className="mt-4">Laddar…</p>}
          {classes.error && <p className="mt-4 text-red-700">Kunde inte ladda klasser.</p>}
          {classes.data?.length === 0 && <p className="mt-4 text-gray-600">Inga klasser i den här tävlingen.</p>}

          <ul className="mt-4 space-y-2">
            {classes.data?.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/secretary/${c.id}`}
                  className="flex min-h-11 items-center justify-between rounded border px-4 py-2 hover:border-purple"
                >
                  <span className="font-medium text-navy">{classLabel(c)}</span>
                  <span className="text-sm text-gray-600">
                    {CLASS_STATUSES.find((s) => s.value === c.status)?.label}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
