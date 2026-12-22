"use client";

import Link from "next/link";
import useSWR from "swr";
import { apiFetch } from "@/lib/api";
import FormattedDate from "@/components/FormattedDate";
import type { PublicCompetitionDto } from "@/lib/publicResults";

const buttonClass =
  "flex min-h-11 flex-1 items-center justify-center rounded border bg-white px-4 py-2 font-medium text-purple hover:border-purple";

export default function Home() {
  const { data, error, isLoading } = useSWR<PublicCompetitionDto[]>("/api/public/competitions/today", apiFetch);

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-heading text-3xl font-extrabold text-navy">Idag</h1>

      {isLoading && !error && <p className="mt-6">Laddar…</p>}
      {error && !data && <p className="mt-6 text-red-700">Kunde inte ladda dagens tävlingar.</p>}
      {data?.length === 0 && <p className="mt-6 text-gray-700">Inga tävlingar idag.</p>}

      <ul className="mt-6 space-y-3">
        {data?.map((c) => (
          <li key={c.id} className="rounded border bg-white p-4">
            <h2 className="font-heading text-xl font-extrabold text-navy">{c.name}</h2>
            <p className="text-sm text-gray-700">
              {c.location} · <FormattedDate iso={c.date} />
            </p>
            <div className="mt-3 flex gap-2">
              <Link href={`/competitions/${c.id}`} className={buttonClass}>
                Startlistor <span className="sr-only">för {c.name}</span>
              </Link>
              <Link href={`/competitions/${c.id}/results`} className={buttonClass}>
                Resultat <span className="sr-only">för {c.name}</span>
              </Link>
            </div>
          </li>
        ))}
      </ul>

      <p className="mt-8 flex flex-wrap gap-x-6 gap-y-2">
        <Link href="/competitions" className="text-purple underline">
          Alla tävlingar
        </Link>
        <Link href="/results" className="text-purple underline">
          Alla resultat
        </Link>
      </p>
    </div>
  );
}
