"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { classLabel } from "@/components/AddEntryForm";
import ResultTable from "@/components/ResultTable";
import { ApiError, apiFetch } from "@/lib/api";
import { CLASS_STATUS } from "@/lib/classEnums";
import { formatSeconds } from "@/lib/parseDecimal";
import { publicSwrOptions, type PublicClassResultsDto } from "@/lib/publicResults";

export default function ClassResultsPage() {
  const { classId } = useParams<{ classId: string }>();
  const { data, error } = useSWR<PublicClassResultsDto>(
    `/api/public/classes/${classId}/results`,
    apiFetch,
    publicSwrOptions,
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

  const { classInfo, entries } = data;
  const label = classLabel({ id: classId, ...classInfo });

  return (
    <div className="mx-auto max-w-2xl">
      <Link href={`/competitions/${classInfo.competitionId}/results`} className="text-sm text-purple hover:underline">
        ← Alla klasser
      </Link>

      <h1 className="mt-4 font-heading text-2xl font-extrabold text-navy">{classInfo.competitionName}</h1>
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

      {entries.length === 0 ? (
        <p className="mt-6 text-gray-700">Inga resultat att visa.</p>
      ) : (
        <ResultTable caption={`Resultat för ${label}`} entries={entries} timeTaken={classInfo.timeTaken} />
      )}
    </div>
  );
}
