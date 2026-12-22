"use client";

import Link from "next/link";
import useSWR from "swr";
import { apiFetch } from "@/lib/api";
import FormattedDate from "@/components/FormattedDate";
import type { PublicCompetitionDto } from "@/lib/publicResults";

const UPCOMING_COUNT = 3;

const buttonClass =
  "relative z-10 mt-3 flex min-h-11 items-center justify-center rounded border bg-white px-4 py-2 font-medium text-purple hover:border-purple";

function CompetitionMeta({ competition }: { competition: PublicCompetitionDto }) {
  return (
    <>
      {competition.location} · <FormattedDate iso={competition.date} />
    </>
  );
}

// The name is a real link whose ::after covers the whole card, so the card is one big click target
// and the results button can still sit on top of it (a link inside a link is not valid HTML).
function TodayCard({ competition }: { competition: PublicCompetitionDto }) {
  return (
    <li className="relative rounded border bg-white p-4 hover:border-purple">
      <h2 className="font-heading text-xl font-extrabold text-navy">
        <Link href={`/competitions/${competition.id}`} className="after:absolute after:inset-0">
          {competition.name}
        </Link>
      </h2>
      <p className="text-sm text-gray-700">
        <CompetitionMeta competition={competition} />
      </p>
      <Link href={`/competitions/${competition.id}/results`} className={buttonClass}>
        Resultat <span className="sr-only">för {competition.name}</span>
      </Link>
    </li>
  );
}

function UpcomingCard({ competition }: { competition: PublicCompetitionDto }) {
  return (
    <li>
      <Link
        href={`/competitions/${competition.id}`}
        className="block min-h-11 rounded border bg-white px-4 py-2 hover:border-purple"
      >
        <span className="block font-medium text-navy">{competition.name}</span>
        <span className="block text-sm text-gray-700">
          <CompetitionMeta competition={competition} />
        </span>
      </Link>
    </li>
  );
}

export default function Home() {
  const today = useSWR<PublicCompetitionDto[]>("/api/public/competitions/today", apiFetch);
  // The same list as "Alla tävlingar": today and later, the soonest first, so SWR shares its cache.
  const later = useSWR<PublicCompetitionDto[]>("/api/public/competitions", apiFetch);

  // Today's competitions are in that list too and are already shown above, so they are left out.
  // Wait for today's list before filtering, so that a competition never shows up in both places.
  const todayLoaded = today.data !== undefined || today.error !== undefined;
  const todayIds = new Set(today.data?.map((c) => c.id));
  const upcoming =
    later.data && todayLoaded
      ? later.data.filter((c) => !todayIds.has(c.id)).slice(0, UPCOMING_COUNT)
      : undefined;

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-heading text-3xl font-extrabold text-navy">Idag</h1>

      {today.isLoading && !today.error && <p className="mt-6">Laddar…</p>}
      {today.error && !today.data && <p className="mt-6 text-red-700">Kunde inte ladda dagens tävlingar.</p>}
      {today.data?.length === 0 && <p className="mt-6 text-gray-700">Inga tävlingar idag.</p>}

      <ul className="mt-6 space-y-3">
        {today.data?.map((c) => (
          <TodayCard key={c.id} competition={c} />
        ))}
      </ul>

      <h2 className="mt-10 font-heading text-2xl font-extrabold text-navy">Kommande tävlingar</h2>

      {!upcoming && !later.error && <p className="mt-4">Laddar…</p>}
      {later.error && !later.data && <p className="mt-4 text-red-700">Kunde inte ladda kommande tävlingar.</p>}
      {upcoming?.length === 0 && <p className="mt-4 text-gray-700">Inga kommande tävlingar.</p>}

      <ul className="mt-4 space-y-2">
        {upcoming?.map((c) => (
          <UpcomingCard key={c.id} competition={c} />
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
