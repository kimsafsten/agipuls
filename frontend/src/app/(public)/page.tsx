"use client";

import Link from "next/link";
import useSWR from "swr";
import { apiFetch } from "@/lib/api";
import type { PublicCompetitionDto } from "@/lib/publicResults";

export default function Home() {
  const { data, error, isLoading } = useSWR<PublicCompetitionDto[]>("/api/public/competitions", apiFetch);

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-heading text-3xl font-extrabold text-navy">Tävlingar</h1>

      {isLoading && !error && <p className="mt-6">Laddar…</p>}
      {error && !data && <p className="mt-6 text-red-700">Kunde inte ladda tävlingar.</p>}
      {data?.length === 0 && <p className="mt-6 text-gray-700">Inga tävlingar än.</p>}

      <ul className="mt-6 space-y-2">
        {data?.map((c) => (
          <li key={c.id}>
            <Link
              href={`/competitions/${c.id}/results`}
              className="block min-h-11 rounded border bg-white px-4 py-2 hover:border-purple"
            >
              <span className="block font-medium text-navy">{c.name}</span>
              <span className="block text-sm text-gray-700">
                {c.location} · {c.date}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
