"use client";

import Link from "next/link";
import useSWR from "swr";
import { apiFetch } from "@/lib/api";
import FormattedDate from "@/components/FormattedDate";
import LoadError from "@/components/LoadError";
import Skeleton from "@/components/Skeleton";
import type { PublicCompetitionDto } from "@/lib/publicResults";

// One competition as a link, shared with the start page and the admin list. By default it goes to
// /competitions/{id}{pathSuffix}; pass href for a page that is somewhere else, such as the admin's.
// href replaces the whole default link, so pathSuffix is ignored when it is given.
export function CompetitionListItem({
  competition,
  pathSuffix = "",
  href,
}: {
  competition: Pick<PublicCompetitionDto, "id" | "name" | "location" | "date">;
  pathSuffix?: string;
  href?: string;
}) {
  return (
    <li>
      <Link
        href={href ?? `/competitions/${competition.id}${pathSuffix}`}
        className="block min-h-11 rounded border bg-white px-4 py-2 hover:border-purple focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple"
      >
        <span className="block font-medium text-navy">{competition.name}</span>
        <span className="block text-sm text-gray-700">
          {competition.location} · <FormattedDate iso={competition.date} />
        </span>
      </Link>
    </li>
  );
}

// A list of competitions that each link to /competitions/{id}{pathSuffix}. The suffix is a string
// rather than a function because the pages that use this are server components, and a function
// can't be passed from a server component to a client one.
export default function CompetitionList({
  url,
  pathSuffix,
  emptyText,
  errorText,
}: {
  url: string;
  pathSuffix: string;
  emptyText: string;
  errorText: string;
}) {
  const { data, error, isLoading, mutate } = useSWR<PublicCompetitionDto[]>(url, apiFetch);

  return (
    <>
      {isLoading && !error && <Skeleton rows={4} className="mt-6" />}
      {error && !data && (
        <LoadError onRetry={() => mutate()} className="mt-6">
          {errorText}
        </LoadError>
      )}
      {data?.length === 0 && <p className="mt-6 text-gray-700">{emptyText}</p>}

      <ul className="mt-6 space-y-2">
        {data?.map((c) => (
          <CompetitionListItem key={c.id} competition={c} pathSuffix={pathSuffix} />
        ))}
      </ul>
    </>
  );
}
