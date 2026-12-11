"use client";

import { useParams } from "next/navigation";
import useSWR from "swr";
import { classLabel } from "@/components/AddEntryForm";
import GuardedLink from "@/components/GuardedLink";
import ResultEntry from "@/components/ResultEntry";
import StartClassForm from "@/components/StartClassForm";
import { apiFetch } from "@/lib/api";
import { CLASS_STATUS } from "@/lib/classEnums";
import type { ClassResultsDto } from "@/lib/secretary";

export default function SecretaryClassPage() {
  const { classId } = useParams<{ classId: string }>();
  const { data, error, isLoading, mutate } = useSWR<ClassResultsDto>(`/api/classes/${classId}/results`, apiFetch);

  if (isLoading) return <p>Laddar…</p>;
  if (error || !data) return <p className="text-red-600">Kunde inte ladda klassen.</p>;

  const { classInfo } = data;

  return (
    <div>
      <GuardedLink href="/secretary" className="text-sm text-purple hover:underline">
        ← Välj klass
      </GuardedLink>

      <h1 className="mt-4 font-heading text-2xl font-extrabold text-navy">{classInfo.competitionName}</h1>
      <p className="mt-1 text-gray-700">
        {classLabel({ id: classId, ...classInfo })}
        {classInfo.judgeName && <> · Domare: {classInfo.judgeName}</>}
      </p>

      <div className="mt-6">
        {classInfo.status === CLASS_STATUS.Draft && (
          <p>Startlistan är inte publicerad än. Be administratören publicera den innan klassen kan startas.</p>
        )}

        {classInfo.status === CLASS_STATUS.StartListPublished && (
          <StartClassForm
            classId={classId}
            onStarted={async () => {
              await mutate();
            }}
          />
        )}

        {(classInfo.status === CLASS_STATUS.Started || classInfo.status === CLASS_STATUS.Finished) && (
          <>
            <p className="mb-4 text-gray-700">
              Bana {classInfo.courseLength} m · Referenstid {classInfo.referenceTime} s
            </p>
            <ResultEntry classId={classId} />
          </>
        )}
      </div>
    </div>
  );
}
