"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { apiFetch } from "@/lib/api";
import { classLabel } from "@/components/AddEntryForm";
import type { CompetitionDto } from "@/components/CompetitionForm";
import ClassStatusBadge from "@/components/ClassStatusBadge";
import FormattedDate from "@/components/FormattedDate";
import LoadError from "@/components/LoadError";
import Skeleton from "@/components/Skeleton";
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

      {competitions.isLoading && !competitions.error && <Skeleton rows={3} className="mt-6" />}
      {competitions.error && (
        <LoadError onRetry={() => competitions.mutate()} className="mt-6">
          Kunde inte ladda tävlingar.
        </LoadError>
      )}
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

          {classes.isLoading && !classes.error && <Skeleton rows={3} className="mt-4" />}
          {classes.error && (
            <LoadError onRetry={() => classes.mutate()} className="mt-4">
              Kunde inte ladda klasser.
            </LoadError>
          )}
          {classes.data?.length === 0 && <p className="mt-4 text-gray-600">Inga klasser i den här tävlingen.</p>}

          <ul className="mt-4 space-y-2">
            {classes.data?.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/secretary/${c.id}`}
                  className="flex min-h-11 items-center justify-between rounded border px-4 py-2 hover:border-purple"
                >
                  <span className="font-medium text-navy">{classLabel(c)}</span>
                  <ClassStatusBadge status={c.status} full />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
