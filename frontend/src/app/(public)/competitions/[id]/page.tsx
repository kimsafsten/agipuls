"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { classLabel } from "@/components/AddEntryForm";
import LockIcon from "@/components/LockIcon";
import { apiFetch } from "@/lib/api";
import { CLASS_STATUS, CLASS_STATUSES } from "@/lib/classEnums";
import FormattedDate from "@/components/FormattedDate";
import { countLabel } from "@/lib/countLabel";
import { publicSwrOptions, type PublicCompetitionEntryClassesDto } from "@/lib/publicResults";

// "Utkast" is the organizer's word; a visitor is told what they can expect to see.
function statusText(status: number): string {
  if (status === CLASS_STATUS.Draft) return "Startordning ej publicerad";
  return CLASS_STATUSES.find((s) => s.value === status)?.label ?? "";
}

export default function CompetitionPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useSWR<PublicCompetitionEntryClassesDto>(
    `/api/public/competitions/${id}/classes`,
    apiFetch,
    publicSwrOptions,
  );

  // The error is checked first, so that it stays up while SWR retries.
  if (!data && error) return <p className="text-red-700">Kunde inte ladda tävlingen.</p>;
  if (!data) return <p>Laddar…</p>;

  const { competition, classes } = data;

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/competitions" className="inline-flex min-h-11 items-center text-sm text-purple hover:underline">
        ← Alla tävlingar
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

      <h2 className="mt-8 font-heading text-2xl font-extrabold text-navy">Klasser</h2>

      {classes.length === 0 && <p className="mt-4 text-gray-700">Inga klasser är skapade än.</p>}

      <ul className="mt-4 space-y-2">
        {classes.map((c) => (
          <li key={c.id} className="flex items-stretch gap-2">
            <Link
              href={`/competitions/${competition.id}/classes/${c.id}`}
              className="flex min-h-11 flex-1 items-center justify-between gap-3 rounded border bg-white px-4 py-2 hover:border-purple"
            >
              <span>
                <span className="block font-medium text-navy">{classLabel(c)}</span>
                <span className="block text-sm text-gray-700">
                  {countLabel(c.entryCount, "anmäld", "anmälda")} · {statusText(c.status)}
                </span>
              </span>
            </Link>
            {(c.status === CLASS_STATUS.Started || c.status === CLASS_STATUS.Finished) && (
              <Link
                href={`/competitions/${competition.id}/results/${c.id}`}
                className={
                  c.status === CLASS_STATUS.Finished
                    ? "flex min-h-11 items-center gap-1.5 rounded border border-green-700 bg-green-50 px-4 py-2 font-medium text-green-900 hover:border-green-900"
                    : "flex min-h-11 items-center rounded border bg-white px-4 py-2 text-purple hover:border-purple"
                }
              >
                {/* The status next to the class name already says "Avslutad": the lock and the colour only back it up. */}
                {c.status === CLASS_STATUS.Finished && <LockIcon />}
                Resultat <span className="sr-only">för {classLabel(c)}</span>
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
