"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { classLabel } from "@/components/AddEntryForm";
import LoadError from "@/components/LoadError";
import LockIcon from "@/components/LockIcon";
import Skeleton from "@/components/Skeleton";
import { apiFetch } from "@/lib/api";
import { CLASS_STATUS, CLASS_STATUSES, SIZE_CATEGORIES, classGroupLabel } from "@/lib/classEnums";
import FormattedDate from "@/components/FormattedDate";
import { countLabel } from "@/lib/countLabel";
import {
  publicSwrOptions,
  type PublicCompetitionEntryClassesDto,
  type PublicEntryClassDto,
} from "@/lib/publicResults";

const buttonClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded border px-3 text-sm";
const openButtonClass = `${buttonClass} bg-white text-purple hover:border-purple`;
// A finished class: the lock and the colour only back up the status text next to the class name.
const finishedButtonClass = `${buttonClass} border-green-700 bg-green-50 font-medium text-green-900 hover:border-green-900`;

// A class without entries has no results to show, and the results page leaves it out, so the row links to
// nothing there and says nothing about "Pågår" or "Avslutad". It stays in the list: it is still on offer.
// This is the same rule as the filter in PublicController.GetCompetition: keep the two in step.
function hasResults(c: PublicEntryClassDto): boolean {
  return (c.status === CLASS_STATUS.Started || c.status === CLASS_STATUS.Finished) && c.entryCount > 0;
}

// Only a class that is under way or done has a status worth telling; before that the buttons say it.
function statusText(c: PublicEntryClassDto): string | null {
  if (!hasResults(c)) return null;
  return CLASS_STATUSES.find((s) => s.value === c.status)?.label ?? null;
}

// A screen reader always hears the whole name, with the class. Where the short form is used (narrow
// screens, when a row has two buttons), the letter alone is what a sighted visitor sees.
function ClassButton({
  href,
  word,
  short,
  context,
  abbreviate,
  finished = false,
}: {
  href: string;
  word: string;
  short: string;
  context: string;
  abbreviate: boolean;
  finished?: boolean;
}) {
  return (
    <Link href={href} className={finished ? finishedButtonClass : openButtonClass}>
      {finished && <LockIcon />}
      <span className="sr-only">
        {word} för {context}
      </span>
      {abbreviate ? (
        <>
          <span aria-hidden="true" className="sm:hidden">
            {short}
          </span>
          <span aria-hidden="true" className="hidden sm:inline">
            {word}
          </span>
        </>
      ) : (
        <span aria-hidden="true">{word}</span>
      )}
    </Link>
  );
}

function ClassRow({ competitionId, c }: { competitionId: string; c: PublicEntryClassDto }) {
  const label = classLabel(c);
  const status = statusText(c);
  const withResults = hasResults(c);
  // The start list and the entries are the same page: it says which one it is.
  const listWord = c.status === CLASS_STATUS.Draft ? "Anmälda" : "Startlista";

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
      <div className="min-w-0 flex-1 basis-32">
        <span className="block font-medium text-navy">{classGroupLabel(c.type, c.level, c.customLevelName)}</span>
        <span className="block text-sm text-gray-700">
          {countLabel(c.entryCount, "anmäld", "anmälda")}
          {status && ` · ${status}`}
        </span>
      </div>
      <div className="ml-auto flex gap-2">
        <ClassButton
          href={`/competitions/${competitionId}/classes/${c.id}`}
          word={listWord}
          short="S"
          context={label}
          abbreviate={withResults}
        />
        {withResults && (
          <ClassButton
            href={`/competitions/${competitionId}/results/${c.id}`}
            word="Resultat"
            short="R"
            context={label}
            abbreviate
            finished={c.status === CLASS_STATUS.Finished}
          />
        )}
      </div>
    </li>
  );
}

const UNKNOWN_SIZE = { value: -1, label: "?", name: "Okänd storlek" };

// One block per size, in size order. The classes of a size keep the order the server gave them.
// A class with a size this page does not know still shows, in a last block, rather than vanishing.
function groupBySize(classes: PublicEntryClassDto[]) {
  const known = new Set(SIZE_CATEGORIES.map((s) => s.value));
  return [
    ...SIZE_CATEGORIES.map((size) => ({ size, classes: classes.filter((c) => c.sizeCategory === size.value) })),
    { size: UNKNOWN_SIZE, classes: classes.filter((c) => !known.has(c.sizeCategory)) },
  ].filter((group) => group.classes.length > 0);
}

export default function CompetitionPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, mutate } = useSWR<PublicCompetitionEntryClassesDto>(
    `/api/public/competitions/${id}/classes`,
    apiFetch,
    publicSwrOptions,
  );

  // The error is checked first, so that it stays up while SWR retries.
  if (!data && error) return <LoadError onRetry={() => mutate()}>Kunde inte ladda tävlingen.</LoadError>;
  if (!data) return <Skeleton heading rows={4} />;

  const { competition, classes } = data;

  return (
    <div>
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

      {classes.some(hasResults) && (
        <p className="mt-1 text-sm text-gray-700 sm:hidden">S = startlista · R = resultat</p>
      )}

      {classes.length === 0 && <p className="mt-4 text-gray-700">Inga klasser är skapade än.</p>}

      <div className="mt-4 space-y-3">
        {groupBySize(classes).map(({ size, classes: inSize }) => (
          <section key={size.value} aria-labelledby={`size-${size.value}`} className="overflow-hidden rounded border bg-white">
            <h3 id={`size-${size.value}`} className="bg-lavender px-3 py-2 font-heading font-extrabold text-navy">
              {size.value === UNKNOWN_SIZE.value ? size.name : `${size.label} · ${size.name}`}
            </h3>
            <ul className="divide-y">
              {inSize.map((c) => (
                <ClassRow key={c.id} competitionId={competition.id} c={c} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
