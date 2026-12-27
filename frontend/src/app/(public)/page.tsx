"use client";

import Link from "next/link";
import useSWR from "swr";
import { apiFetch } from "@/lib/api";
import { CompetitionListItem } from "@/components/CompetitionList";
import FormattedDate from "@/components/FormattedDate";
import LoadError from "@/components/LoadError";
import Logo from "@/components/Logo";
import Skeleton from "@/components/Skeleton";
import type { PublicCompetitionDto } from "@/lib/publicResults";

const UPCOMING_COUNT = 3;

const buttonClass =
  "relative z-10 mt-3 flex min-h-11 items-center justify-center rounded border bg-white px-4 py-2 font-medium text-purple hover:border-purple";

// The name is a real link whose ::after covers the whole card, so the card is one big click target
// and the results button can still sit on top of it (a link inside a link is not valid HTML). The
// link's own focus outline would only frame the name, so the card shows the outline instead.
function TodayCard({ competition }: { competition: PublicCompetitionDto }) {
  return (
    <li className="relative rounded border bg-white p-4 hover:border-purple has-[h2_a:focus-visible]:outline-2 has-[h2_a:focus-visible]:outline-offset-2 has-[h2_a:focus-visible]:outline-purple">
      <h2 className="font-heading text-xl font-extrabold text-navy">
        <Link href={`/competitions/${competition.id}`} className="after:absolute after:inset-0 focus-visible:outline-none">
          {competition.name}
        </Link>
      </h2>
      <p className="text-sm text-gray-700">
        {competition.location} · <FormattedDate iso={competition.date} />
      </p>
      <Link href={`/competitions/${competition.id}/results`} className={buttonClass}>
        Resultat <span className="sr-only">för {competition.name}</span>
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
    <div>
      <Logo className="mx-auto h-40 w-auto" />
      <h1 className="mt-8 font-heading text-3xl font-extrabold text-navy">Idag</h1>

      {today.isLoading && !today.error && <Skeleton rows={2} className="mt-6" />}
      {today.error && !today.data && (
        <LoadError onRetry={() => today.mutate()} className="mt-6">
          Kunde inte ladda dagens tävlingar.
        </LoadError>
      )}
      {today.data?.length === 0 && <p className="mt-6 text-gray-700">Inga tävlingar idag.</p>}

      <ul className="mt-6 space-y-3">
        {today.data?.map((c) => (
          <TodayCard key={c.id} competition={c} />
        ))}
      </ul>

      <h2 id="upcoming-heading" className="mt-10 font-heading text-2xl font-extrabold text-navy">
        Kommande tävlingar
      </h2>

      {!upcoming && !later.error && <Skeleton rows={3} className="mt-4" />}
      {later.error && !later.data && (
        <LoadError onRetry={() => later.mutate()} className="mt-4">
          Kunde inte ladda kommande tävlingar.
        </LoadError>
      )}
      {upcoming?.length === 0 && <p className="mt-4 text-gray-700">Inga kommande tävlingar.</p>}

      <ul aria-labelledby="upcoming-heading" className="mt-4 space-y-2">
        {upcoming?.map((c) => (
          <CompetitionListItem key={c.id} competition={c} />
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
