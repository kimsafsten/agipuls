"use client";

import useSWR from "swr";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { CompetitionDto } from "@/components/CompetitionForm";

export default function AdminHome() {
  const { data, error, isLoading } = useSWR<CompetitionDto[]>("/api/competitions", apiFetch);

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="font-heading text-3xl font-extrabold text-navy">Tävlingar</h1>
        <div className="flex items-center gap-4">
          <Link href="/admin/settings" className="text-sm text-purple hover:underline">
            Sekreterarkonton
          </Link>
          <Link href="/admin/competitions/new" className="rounded bg-purple px-4 py-2 font-medium text-white">
            Ny tävling
          </Link>
        </div>
      </div>

      {isLoading && <p className="mt-6">Laddar…</p>}
      {error && <p className="mt-6 text-red-600">Kunde inte ladda tävlingar.</p>}
      {data && data.length === 0 && <p className="mt-6 text-gray-600">Inga tävlingar än.</p>}

      <ul className="mt-6 divide-y">
        {data?.map((c) => (
          <li key={c.id} className="py-3">
            <Link href={`/admin/competitions/${c.id}`} className="font-medium text-navy hover:underline">
              {c.name}
            </Link>
            <span className="ml-2 text-sm text-gray-600">
              {c.location} · {c.date}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
