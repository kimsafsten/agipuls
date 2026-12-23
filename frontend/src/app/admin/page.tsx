"use client";

import useSWR from "swr";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { CompetitionListItem } from "@/components/CompetitionList";
import { CompetitionDto } from "@/components/CompetitionForm";
import { PRIMARY_BUTTON_CLASS } from "@/lib/buttonStyles";

export default function AdminHome() {
  const { data, error, isLoading } = useSWR<CompetitionDto[]>("/api/competitions", apiFetch);

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="font-heading text-3xl font-extrabold text-navy">Tävlingar</h1>
        <Link href="/admin/competitions/new" className={PRIMARY_BUTTON_CLASS}>
          Ny tävling
        </Link>
      </div>

      {isLoading && <p className="mt-6">Laddar…</p>}
      {error && <p className="mt-6 text-red-700">Kunde inte ladda tävlingar.</p>}
      {data && data.length === 0 && <p className="mt-6 text-gray-600">Inga tävlingar än.</p>}

      <ul className="mt-6 space-y-2">
        {data?.map((c) => (
          <CompetitionListItem key={c.id} competition={c} href={`/admin/competitions/${c.id}`} />
        ))}
      </ul>
    </div>
  );
}
