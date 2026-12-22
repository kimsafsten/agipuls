"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { classLabel } from "@/components/AddEntryForm";
import LatestResult from "@/components/LatestResult";
import LockIcon from "@/components/LockIcon";
import ResultTable from "@/components/ResultTable";
import UpNext from "@/components/UpNext";
import { ApiError, apiFetch } from "@/lib/api";
import { CLASS_STATUS } from "@/lib/classEnums";
import { formatSeconds } from "@/lib/parseDecimal";
import { publicSwrOptions, RESULTS_POLL_INTERVAL_MS, type PublicClassResultsDto } from "@/lib/publicResults";

export default function ClassResultsPage() {
  const { classId } = useParams<{ classId: string }>();
  const { data, error } = useSWR<PublicClassResultsDto>(
    `/api/public/classes/${classId}/results`,
    apiFetch,
    {
      ...publicSwrOptions,
      // Only a running class changes, so polling stops once it is finished (or abandoned on an old competition,
      // which the server reports). Hidden tabs are not polled (SWR default).
      refreshInterval: (latest) => (latest?.classInfo.resultsMayChange ? RESULTS_POLL_INTERVAL_MS : 0),
    },
  );

  // The error is checked first, so that it stays up while SWR retries.
  if (!data && error) {
    return (
      <p className="text-red-700">
        {error instanceof ApiError && error.status === 404
          ? "Det finns inga resultat för den här klassen än."
          : "Kunde inte ladda resultaten."}
      </p>
    );
  }
  if (!data) return <p>Laddar…</p>;

  const { classInfo, entries, upNext, latestEntryId } = data;
  const label = classLabel({ id: classId, ...classInfo });
  const latest = entries.find((entry) => entry.entryId === latestEntryId);

  return (
    <div className="mx-auto max-w-2xl">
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

      <UpNext upNext={upNext} />
      {latest && <LatestResult latest={latest} timeTaken={classInfo.timeTaken} />}

      {entries.length === 0 ? (
        <p className="mt-6 text-gray-700">Inga resultat att visa.</p>
      ) : (
        <>
          {/* The table is the second thing on the page once there is something above it. */}
          {(upNext.length > 0 || latest) && (
            <h2 className="mt-6 font-heading text-xl font-extrabold text-navy">Resultat</h2>
          )}
          <ResultTable caption={`Resultat för ${label}`} entries={entries} timeTaken={classInfo.timeTaken} />
        </>
      )}
    </div>
  );
}
