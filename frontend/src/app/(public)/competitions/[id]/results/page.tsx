"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { classLabel } from "@/components/AddEntryForm";
import LoadError from "@/components/LoadError";
import LockIcon from "@/components/LockIcon";
import Skeleton from "@/components/Skeleton";
import { apiFetch } from "@/lib/api";
import { CLASS_STATUS, CLASS_STATUSES } from "@/lib/classEnums";
import FormattedDate from "@/components/FormattedDate";
import { publicSwrOptions, RESULTS_POLL_INTERVAL_MS, type PublicCompetitionDetailsDto } from "@/lib/publicResults";

export default function CompetitionResultsPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, mutate } = useSWR<PublicCompetitionDetailsDto>(
    `/api/public/competitions/${id}`,
    apiFetch,
    {
      ...publicSwrOptions,
      // A class only shows up here once it has started and has an entry, so polling goes on while one may
      // still start or get its first entry.
      // The server says when that is no longer so (all classes finished, or the competition is over).
      refreshInterval: (latest) => (latest?.resultsMayChange === false ? 0 : RESULTS_POLL_INTERVAL_MS),
    },
  );

  // The error is checked first, so that it stays up while SWR retries.
  if (!data && error) return <LoadError onRetry={() => mutate()}>Kunde inte ladda tävlingen.</LoadError>;
  if (!data) return <Skeleton heading rows={4} />;

  const { competition, classes } = data;

  return (
    <div>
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
        <p className="mt-4 text-gray-700">Inga resultat än. En klass visas här när den har startat och har anmälda.</p>
      )}

      <ul className="mt-4 space-y-2">
        {classes.map((c) => {
          const finished = c.status === CLASS_STATUS.Finished;
          return (
            <li key={c.id}>
              <Link
                href={`/competitions/${competition.id}/results/${c.id}`}
                className={`flex min-h-11 items-center justify-between gap-3 rounded border px-4 py-2 ${
                  finished ? "border-green-700 bg-green-50 hover:border-green-900" : "bg-white hover:border-purple"
                }`}
              >
                <span className="font-medium text-navy">{classLabel(c)}</span>
                {/* The text says it too: the lock and the colour only back it up. */}
                <span className={`flex items-center gap-1.5 text-sm ${finished ? "font-medium text-green-900" : "text-gray-700"}`}>
                  {finished && <LockIcon />}
                  {CLASS_STATUSES.find((s) => s.value === c.status)?.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
