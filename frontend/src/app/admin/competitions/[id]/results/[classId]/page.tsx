"use client";

import { useParams } from "next/navigation";
import useSWR from "swr";
import { classLabel } from "@/components/AddEntryForm";
import GuardedLink from "@/components/GuardedLink";
import LoadError from "@/components/LoadError";
import ResultEntry from "@/components/ResultEntry";
import Skeleton from "@/components/Skeleton";
import { apiFetch } from "@/lib/api";
import { CLASS_STATUS } from "@/lib/classEnums";
import type { ClassResultsDto } from "@/lib/secretary";

export default function CorrectResultsPage() {
  const { id, classId } = useParams<{ id: string; classId: string }>();
  const { data, error, mutate } = useSWR<ClassResultsDto>(`/api/classes/${classId}/results`, apiFetch);

  // A failed refetch keeps the page, so that a typed time isn't lost.
  if (!data) {
    return error ? (
      <LoadError onRetry={() => mutate()}>Kunde inte ladda klassen.</LoadError>
    ) : (
      <Skeleton heading rows={3} />
    );
  }

  const { classInfo } = data;

  return (
    <div>
      <GuardedLink href={`/admin/competitions/${id}`} className="inline-flex min-h-11 items-center text-sm text-purple hover:underline">
        ← Tillbaka till tävlingen
      </GuardedLink>

      <h1 className="mt-1 font-heading text-2xl font-extrabold text-navy">Rätta resultat</h1>
      <p className="mt-1 text-gray-700">
        {classInfo.competitionName} · {classLabel({ id: classId, ...classInfo })}
        {classInfo.judgeName && <> · Domare: {classInfo.judgeName}</>}
      </p>

      <div className="mt-6">
        {classInfo.status === CLASS_STATUS.Finished ? (
          <ResultEntry classId={classId} isCorrection />
        ) : (
          <p>Bara avslutade klasser kan rättas.</p>
        )}
      </div>
    </div>
  );
}
