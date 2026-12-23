"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { classLabel } from "@/components/AddEntryForm";
import AwardRules from "@/components/AwardRules";
import ClassSwitcher from "@/components/ClassSwitcher";
import LoadError from "@/components/LoadError";
import LockIcon from "@/components/LockIcon";
import ResultTable from "@/components/ResultTable";
import Skeleton from "@/components/Skeleton";
import UpNext from "@/components/UpNext";
import { ApiError, apiFetch } from "@/lib/api";
import { CLASS_STATUS } from "@/lib/classEnums";
import { formatSeconds } from "@/lib/parseDecimal";
import { publicSwrOptions, RESULTS_POLL_INTERVAL_MS, type PublicClassResultsDto } from "@/lib/publicResults";

// The class the results were fetched for is kept with them, so that the page can tell them from the ones it keeps
// showing (see keepPreviousData) while the results of another class are on their way.
type ShownResults = PublicClassResultsDto & { forClassId: string };

export default function ClassResultsPage() {
  const { classId } = useParams<{ classId: string }>();
  const { data, error, mutate } = useSWR<ShownResults>(
    `/api/public/classes/${classId}/results`,
    (path: string) => apiFetch<PublicClassResultsDto>(path).then((results) => ({ ...results, forClassId: classId })),
    {
      ...publicSwrOptions,
      // After switching class the page stays up, dimmed, until the new class has arrived, instead of going blank.
      keepPreviousData: true,
      // Only a running class changes, so polling stops once it is finished (or abandoned on an old competition,
      // which the server reports). Hidden tabs are not polled (SWR default).
      refreshInterval: (latest) => (latest?.classInfo.resultsMayChange ? RESULTS_POLL_INTERVAL_MS : 0),
    },
  );

  // Results of the class that was shown before this one, kept while the new ones load.
  const stale = data !== undefined && data.forClassId !== classId;

  // The error is checked first, so that it stays up while SWR retries. It also replaces the previous class,
  // which would otherwise be shown under the new class's error.
  if ((!data || stale) && error) {
    // Not an error to try again for: a class that has not started has no results yet.
    if (error instanceof ApiError && error.status === 404) {
      return <p className="text-red-700">Det finns inga resultat för den här klassen än.</p>;
    }
    return <LoadError onRetry={() => mutate()}>Kunde inte ladda resultaten.</LoadError>;
  }
  if (!data) return <Skeleton heading rows={4} />;

  const { classInfo, entries, upNext, latestEntryId } = data;
  const label = classLabel({ id: classId, ...classInfo });

  return (
    <div className={stale ? "opacity-50" : undefined} aria-busy={stale}>
      {stale && (
        <p role="status" className="sr-only">
          Laddar klassen…
        </p>
      )}
      <Link href={`/competitions/${classInfo.competitionId}/results`} className="inline-flex min-h-11 items-center text-sm text-purple hover:underline">
        ← Alla klasser
      </Link>

      <h1 className="mt-1 font-heading text-2xl font-extrabold text-navy">{classInfo.competitionName}</h1>
      <p className="mt-1 text-gray-700">
        {label}
        {classInfo.judgeName && <> · Domare: {classInfo.judgeName}</>}
      </p>
      {classInfo.courseLength !== null && (
        <p className="text-gray-700">
          Bana {classInfo.courseLength} m
          {classInfo.timeTaken && classInfo.referenceTime !== null && (
            <> · Referenstid {formatSeconds(classInfo.referenceTime)} s</>
          )}
        </p>
      )}

      {/* The awards follow the final result, so the rules are only of use once the class is finished. */}
      {classInfo.status === CLASS_STATUS.Finished && (
        <AwardRules prize={classInfo.prize} rosette={classInfo.rosette} className="mt-1 text-gray-700" coloured />
      )}

      {/* Data already shown stays up if a later refresh fails, but is marked as possibly old. */}
      {error && (
        <p role="status" className="mt-4 text-red-700">
          Kunde inte uppdatera. Resultaten kan vara inaktuella.
        </p>
      )}

      {classInfo.status === CLASS_STATUS.Started && (
        <p className="mt-4 rounded border border-gray-400 bg-white px-4 py-2 font-medium">
          Klassen pågår. Placeringarna kan ändras.
        </p>
      )}

      {classInfo.status === CLASS_STATUS.Finished && (
        <p className="mt-4 flex items-center gap-2 rounded border border-green-700 bg-green-50 px-4 py-2 font-medium text-green-900">
          <LockIcon />
          Klassen är avslutad. Resultaten är slutgiltiga.
        </p>
      )}

      {/* Above the list of who is up next, so that another class is a tap away. */}
      <div className="mt-4">
        <ClassSwitcher key={classId} competitionId={classInfo.competitionId} currentClassId={classId} />
      </div>

      <UpNext upNext={upNext} />

      {entries.length === 0 ? (
        <p className="mt-6 text-gray-700">Inga resultat att visa.</p>
      ) : (
        <>
          {/* Only needed to tell the table from the list above it. */}
          {upNext.length > 0 && <h2 className="mt-6 font-heading text-xl font-extrabold text-navy">Resultat</h2>}
          <ResultTable
            caption={`Resultat för ${label}`}
            entries={entries}
            timeTaken={classInfo.timeTaken}
            latestEntryId={latestEntryId}
            running={classInfo.status === CLASS_STATUS.Started}
          />
        </>
      )}
    </div>
  );
}
