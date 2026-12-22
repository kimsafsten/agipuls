"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { classLabel } from "@/components/AddEntryForm";
import { apiFetch } from "@/lib/api";
import { CLASS_STATUSES } from "@/lib/classEnums";
import FormattedDate from "@/components/FormattedDate";
import { publicSwrOptions, RESULTS_POLL_INTERVAL_MS, type PublicCompetitionDetailsDto } from "@/lib/publicResults";

export default function CompetitionResultsPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useSWR<PublicCompetitionDetailsDto>(
    `/api/public/competitions/${id}`,
    apiFetch,
    {
      ...publicSwrOptions,
      // A class only shows up here once it has started, so polling goes on while one may still start.
      // The server says when that is no longer so (all classes finished, or the competition is over).
      refreshInterval: (latest) => (latest?.resultsMayChange === false ? 0 : RESULTS_POLL_INTERVAL_MS),
    },
  );

  // The error is checked first, so that it stays up while SWR retries.
  if (!data && error) return <p className="text-red-700">Kunde inte ladda tävlingen.</p>;
  if (!data) return <p>Laddar…</p>;

  const { competition, classes } = data;

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/results" className="inline-flex min-h-11 items-center text-sm text-purple hover:underline">
        ← Alla resultat
      </Link>

      <h1 className="mt-1 font-heading text-3xl font-extrabold text-navy">{competition.name}</h1>
      <p className="mt-1 text-gray-700">
        {competition.location} · <FormattedDate iso={competition.date} />
      </p>
      <p className="mt-1 text-gray-700">
        Kontakt:{" "}
        <a href={`mailto:${competition.contactEmail}`} className="text-purple underline">
          {competition.contactEmail}
        </a>
      </p>

      <h2 className="mt-8 font-heading text-2xl font-extrabold text-navy">Resultat per klass</h2>

      {classes.length === 0 && (
        <p className="mt-4 text-gray-700">Inga resultat än. En klass visas här när den har startat.</p>
      )}

      <ul className="mt-4 space-y-2">
        {classes.map((c) => (
          <li key={c.id}>
            <Link
              href={`/competitions/${competition.id}/results/${c.id}`}
              className="flex min-h-11 items-center justify-between gap-3 rounded border bg-white px-4 py-2 hover:border-purple"
            >
              <span className="font-medium text-navy">{classLabel(c)}</span>
              <span className="text-sm text-gray-700">
                {CLASS_STATUSES.find((s) => s.value === c.status)?.label}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
