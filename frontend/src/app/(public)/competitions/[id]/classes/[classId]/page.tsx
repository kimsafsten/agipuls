"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { classLabel } from "@/components/AddEntryForm";
import LoadError from "@/components/LoadError";
import Skeleton from "@/components/Skeleton";
import Struck from "@/components/Struck";
import { ApiError, apiFetch } from "@/lib/api";
import { publicSwrOptions, type PublicStartListDto } from "@/lib/publicResults";

export default function ClassStartListPage() {
  const { classId } = useParams<{ classId: string }>();
  const { data, error, mutate } = useSWR<PublicStartListDto>(
    `/api/public/classes/${classId}/start-list`,
    apiFetch,
    publicSwrOptions,
  );

  // The error is checked first, so that it stays up while SWR retries.
  if (!data && error) {
    // Trying again does not bring back a class that is gone.
    if (error instanceof ApiError && error.status === 404) return <p className="text-red-700">Klassen finns inte.</p>;
    return <LoadError onRetry={() => mutate()}>Kunde inte ladda anmälda.</LoadError>;
  }
  if (!data) return <Skeleton heading rows={4} />;

  const { classInfo, startListPublished, entries } = data;
  const label = classLabel({ id: classId, ...classInfo });

  return (
    <div>
      <Link href={`/competitions/${classInfo.competitionId}`} className="inline-flex min-h-11 items-center text-sm text-purple hover:underline">
        ← Alla klasser
      </Link>

      <h1 className="mt-1 font-heading text-2xl font-extrabold text-navy">{classInfo.competitionName}</h1>
      <p className="mt-1 text-gray-700">
        {label}
        {classInfo.judgeName && <> · Domare: {classInfo.judgeName}</>}
      </p>

      {/* Data already shown stays up if a later refresh fails, but is marked as possibly old. */}
      {error && (
        <p role="status" className="mt-4 text-red-700">
          Kunde inte uppdatera. Listan kan vara inaktuell.
        </p>
      )}

      <h2 className="mt-8 font-heading text-xl font-extrabold text-navy">
        {startListPublished ? "Startlista" : "Anmälda"}
      </h2>

      {!startListPublished && (
        <p className="mt-2 rounded border border-gray-400 bg-white px-4 py-2">
          Startordningen är inte publicerad än. Anmälda visas i bokstavsordning.
        </p>
      )}

      {entries.length === 0 ? (
        <p className="mt-4 text-gray-700">Inga anmälda än.</p>
      ) : (
        <table className="mt-4 w-full text-left">
          <caption className="sr-only">{startListPublished ? `Startlista för ${label}` : `Anmälda i ${label}`}</caption>
          <thead>
            <tr className="border-b border-gray-400">
              {startListPublished && (
                <th scope="col" className="py-2 pr-3">
                  Nr
                </th>
              )}
              <th scope="col" className="py-2">
                Ekipage
              </th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.entryId} className="border-b align-top">
                {startListPublished && (
                  <td className="py-2 pr-3 font-heading text-lg font-extrabold">{entry.startNumber ?? "–"}</td>
                )}
                <th scope="row" className="py-2 font-normal">
                  <span className="block font-medium">
                    <Struck struck={entry.isStruck}>{entry.dogName}</Struck>
                  </span>
                  <span className="block text-sm text-gray-700">{entry.handlerName}</span>
                  {entry.dogBreed && <span className="block text-sm text-gray-700">{entry.dogBreed}</span>}
                </th>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
