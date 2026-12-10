"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { classLabel } from "@/components/AddEntryForm";
import ResultTable from "@/components/ResultTable";
import { ApiError, apiFetch } from "@/lib/api";
import { CLASS_STATUS } from "@/lib/classEnums";
import { formatSeconds } from "@/lib/parseDecimal";
import type { PublicClassResultsDto } from "@/lib/publicResults";

export default function ClassResultsPage() {
  const { id, classId } = useParams<{ id: string; classId: string }>();
  const { data, error, isLoading } = useSWR<PublicClassResultsDto>(
    `/api/public/classes/${classId}/results`,
    apiFetch,
  );

  if (isLoading) return <p>Laddar…</p>;
  // Data that has already been shown stays up if a later refresh fails.
  if (!data) {
    return (
      <p className="text-red-700">
        {error instanceof ApiError && error.status === 404
          ? "Det finns inga resultat för den här klassen än."
          : "Kunde inte ladda resultaten."}
      </p>
    );
  }

  const { classInfo, entries } = data;
  const label = classLabel({ id: classId, ...classInfo });

  return (
    <div className="mx-auto max-w-2xl">
      <Link href={`/competitions/${id}/results`} className="text-sm text-purple hover:underline">
        ← Alla klasser
      </Link>

      <h1 className="mt-4 font-heading text-2xl font-extrabold text-navy">{classInfo.competitionName}</h1>
      <p className="mt-1 text-gray-700">
        {label}
        {classInfo.judgeName && <> · Domare: {classInfo.judgeName}</>}
      </p>
      {classInfo.timeTaken && classInfo.referenceTime !== null && (
        <p className="text-gray-700">
          Bana {classInfo.courseLength} m · Referenstid {formatSeconds(classInfo.referenceTime)} s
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
