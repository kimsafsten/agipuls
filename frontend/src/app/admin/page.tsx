"use client";

import useSWR from "swr";
import Link from "next/link";
import { apiFetch } from "@/lib/api";

type CompetitionDto = {
  id: string;
  name: string;
  location: string;
  date: string;
  contactEmail: string;
};

export default function AdminHome() {
  const { data, error, isLoading } = useSWR<CompetitionDto[]>("/api/competitions", apiFetch);

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="font-heading text-3xl font-extrabold text-navy">Competitions</h1>
        <Link href="/admin/competitions/new" className="rounded bg-purple px-4 py-2 font-medium text-white">
          New competition
        </Link>
      </div>

      {isLoading && <p className="mt-6">Loading…</p>}
      {error && <p className="mt-6 text-red-600">Could not load competitions.</p>}
      {data && data.length === 0 && <p className="mt-6 text-gray-600">No competitions yet.</p>}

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
