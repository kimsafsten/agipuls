"use client";

import { useEffect } from "react";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { classLabel } from "@/components/AddEntryForm";
import ClassLockNotice from "@/components/ClassLockNotice";
import GuardedLink from "@/components/GuardedLink";
import LoadError from "@/components/LoadError";
import ResultEntry from "@/components/ResultEntry";
import Skeleton from "@/components/Skeleton";
import StartClassForm from "@/components/StartClassForm";
import { apiFetch, NetworkError } from "@/lib/api";
import { CLASS_STATUS } from "@/lib/classEnums";
import type { ClassResultsDto } from "@/lib/secretary";
import { useClassLock } from "@/lib/useClassLock";

// What the secretary sees before starting, so a class with the wrong number of dogs is noticed. Struck entries are not counted.
function entryCountText(count: number): string {
  if (count === 0) return "Inga anmälningar i klassen än.";
  return count === 1 ? "1 anmälan i klassen." : `${count} anmälningar i klassen.`;
}

export default function SecretaryClassPage() {
  const { classId } = useParams<{ classId: string }>();
  const { data, error, isLoading, mutate } = useSWR<ClassResultsDto>(`/api/classes/${classId}/results`, apiFetch);

  const status = data?.classInfo.status;
  // Only in these two is there anything a secretary can change.
  const needsLock = status === CLASS_STATUS.StartListPublished || status === CLASS_STATUS.Started;
  const lock = useClassLock(classId, needsLock);

  // Another device may have started the class or recorded results while this one was kept out.
  const held = lock.state.status === "held";
  useEffect(() => {
    if (held) void mutate();
  }, [held, mutate]);

  // Not while there is an error: it stays up while SWR retries, so the retry button keeps its focus.
  if (isLoading && !error) return <Skeleton heading rows={3} />;
  // Only when there is nothing to show. A refetch that fails while the class is on screen keeps what
  // is there, so that a typed time isn't lost; the connection notice says what is wrong.
  if (!data) {
    if (error instanceof NetworkError) {
      return <p className="text-red-700">Ingen anslutning. Klassen laddas om när anslutningen är tillbaka.</p>;
    }
    return <LoadError onRetry={() => mutate()}>Kunde inte ladda klassen.</LoadError>;
  }

  const { classInfo } = data;
  const { state: lockState } = lock;
  const keptOut = needsLock && lockState.status !== "held";
  const lostClass = lockState.status === "taken" && lockState.tookOver;

  return (
    <div>
      <GuardedLink href="/secretary" className="inline-flex min-h-11 items-center text-sm text-purple hover:underline">
        ← Välj tävling
      </GuardedLink>

      <h1 className="mt-1 font-heading text-2xl font-extrabold text-navy">{classInfo.competitionName}</h1>
      <p className="mt-1 text-gray-700">
        {classLabel({ id: classId, ...classInfo })}
        {classInfo.judgeName && <> · Domare: {classInfo.judgeName}</>}
      </p>

      <div className="mt-6">
        {keptOut && <ClassLockNotice lock={lockState} onTakeOver={lock.takeOver} />}
        {/* A device that loses the class keeps its content, only hidden, so that a typed but unsaved
            time is still there if the class is taken back. */}
        {(!keptOut || lostClass) && (
          <div hidden={keptOut}>
            {classInfo.status === CLASS_STATUS.Draft && (
              <p>Startlistan är inte publicerad än. Be administratören publicera den innan klassen kan startas.</p>
            )}

            {classInfo.status === CLASS_STATUS.StartListPublished && (
              <>
                <p className="mb-4 font-medium text-navy">{entryCountText(data.entries.filter((e) => !e.isStruck).length)}</p>
                <StartClassForm
                  classId={classId}
                  onStarted={async () => {
                    await mutate();
                  }}
                />
              </>
            )}

            {(classInfo.status === CLASS_STATUS.Started || classInfo.status === CLASS_STATUS.Finished) && (
              <ResultEntry classId={classId} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
