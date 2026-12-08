"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { classLabel } from "@/components/AddEntryForm";
import { apiFetch } from "@/lib/api";

type ClassInfoDto = {
  type: number;
  level: number;
  customLevelName: string;
  sizeCategory: number;
  judgeName: string;
  status: number;
  competitionId: string;
  competitionName: string;
};

type StartListEntryDto = {
  entryId: string;
  startNumber: number | null;
  dogName: string;
  dogBreed: string;
  handlerName: string;
};

type StartListDto = {
  classInfo: ClassInfoDto;
  entries: StartListEntryDto[];
};

export default function PrintStartListPage() {
  const { classId } = useParams<{ classId: string }>();
  const { data, error, isLoading } = useSWR<StartListDto>(`/api/classes/${classId}/start-list`, apiFetch);

  if (isLoading) return <p>Laddar…</p>;
  if (error || !data) return <p className="text-red-600">Kunde inte ladda startlistan.</p>;

  const { classInfo, entries } = data;

  return (
    <div>
      <div className="print:hidden mb-6 flex items-center justify-between">
        <Link href={`/admin/competitions/${classInfo.competitionId}`} className="text-sm text-purple hover:underline">
          ← Tillbaka till tävlingen
        </Link>
        <button onClick={() => window.print()} className="rounded bg-purple px-4 py-2 font-medium text-white">
          Skriv ut
        </button>
      </div>

      <h1 className="font-heading text-2xl font-extrabold text-navy">{classInfo.competitionName}</h1>
      <p className="mt-1 text-gray-700">
        {classLabel({
          id: classId,
          type: classInfo.type,
          level: classInfo.level,
          customLevelName: classInfo.customLevelName,
          sizeCategory: classInfo.sizeCategory,
        })}
        {classInfo.judgeName && <> · Domare: {classInfo.judgeName}</>}
      </p>

      {entries.length === 0 ? (
        <p className="mt-6 text-gray-600">Inga anmälningar i den här klassen.</p>
      ) : (
        <table className="mt-6 w-full max-w-xl text-left">
          <thead>
            <tr className="border-b">
              <th className="py-1 pr-4">Nr</th>
              <th className="py-1 pr-4">Hund</th>
              <th className="py-1 pr-4">Ras</th>
              <th className="py-1">Förare</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.entryId} className="border-b">
                <td className="py-1 pr-4 font-medium">{entry.startNumber ?? "–"}</td>
                <td className="py-1 pr-4">{entry.dogName}</td>
                <td className="py-1 pr-4">{entry.dogBreed}</td>
                <td className="py-1">{entry.handlerName}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
