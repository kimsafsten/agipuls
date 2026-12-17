import type { ReactNode } from "react";
import { classLabel } from "@/components/AddEntryForm";
import { faultBreakdown } from "@/components/ResultTable";
import RosetteIcon from "@/components/RosetteIcon";
import Struck from "@/components/Struck";
import TrophyIcon from "@/components/TrophyIcon";
import { formatSeconds } from "@/lib/parseDecimal";
import { SCORE_STATE, type PublicClassResultsDto, type PublicResultEntryDto } from "@/lib/publicResults";
import type { CompetitionStartListDto, StartListEntryDto } from "@/lib/startList";

type SheetProps = { list: CompetitionStartListDto };

// One printed list for one class, starting on its own page. The heading is part of the table head,
// so the browser repeats it when a list continues on a second page.
function Sheet({
  list: { classId, classInfo },
  title,
  columnCount,
  columns,
  headingExtra,
  children,
}: SheetProps & {
  title: string;
  columnCount: number;
  columns: ReactNode;
  headingExtra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mt-10 break-before-page first:break-before-auto print:mt-0">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr>
            <th colSpan={columnCount} className="pb-3 font-normal">
              <h2 className="font-heading text-2xl font-extrabold text-navy">
                {title} · {classLabel({ id: classId, ...classInfo })}
              </h2>
              <p className="text-gray-700">
                {classInfo.competitionName}
                {classInfo.judgeName && <> · Domare: {classInfo.judgeName}</>}
              </p>
              {headingExtra}
            </th>
          </tr>
          <tr className="border-b">{columns}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </section>
  );
}

const startNumberOf = (entry: StartListEntryDto) => entry.startNumber ?? "–";

export function StartListSheet({ list }: SheetProps) {
  return (
    <Sheet
      list={list}
      title="Startlista"
      columnCount={4}
      columns={
        <>
          <th className="py-1 pr-4">Nr</th>
          <th className="py-1 pr-4">Hund</th>
          <th className="py-1 pr-4">Ras</th>
          <th className="py-1">Förare</th>
        </>
      }
    >
      {list.entries.map((entry) => (
        <tr key={entry.entryId} className="break-inside-avoid border-b">
          <td className="py-1 pr-4 font-medium">{startNumberOf(entry)}</td>
          <td className="py-1 pr-4">
            <Struck struck={entry.isStruck}>{entry.dogName}</Struck>
          </td>
          <td className="py-1 pr-4">{entry.dogBreed}</td>
          <td className="py-1">{entry.handlerName}</td>
        </tr>
      ))}
    </Sheet>
  );
}

// In the same order as the secretary enters them on the tablet.
const FILL_IN_COLUMNS = ["Vägringar", "5-fel", "Tid", "Status"];
const CELL_CLASS = "border border-gray-500 px-2";
// Set once per class, and needed to work out time faults.
const CLASS_FIELDS = ["Banlängd (meter)", "Referenstid (sekunder)"];

// The paper backup for the secretary, with empty cells to write the results in.
export function SecretaryFormSheet({ list }: SheetProps) {
  return (
    <Sheet
      list={list}
      title="Sekretariatslista"
      columnCount={2 + FILL_IN_COLUMNS.length}
      headingExtra={
        <p className="mt-4 flex flex-wrap gap-x-10 gap-y-4">
          {CLASS_FIELDS.map((field) => (
            <span key={field} className="flex gap-2">
              {field}: <span className="w-32 border-b border-gray-500" />
            </span>
          ))}
        </p>
      }
      columns={
        <>
          <th className={`${CELL_CLASS} w-12 py-1`}>Nr</th>
          <th className={`${CELL_CLASS} py-1`}>Hund och förare</th>
          {FILL_IN_COLUMNS.map((column) => (
            <th key={column} className={`${CELL_CLASS} w-[14%] py-1`}>
              {column}
            </th>
          ))}
        </>
      }
    >
      {list.entries.map((entry) => (
        <tr key={entry.entryId} className="h-12 break-inside-avoid">
          <td className={`${CELL_CLASS} font-medium`}>{startNumberOf(entry)}</td>
          <td className={`${CELL_CLASS} py-1`}>
            <div>
              <Struck struck={entry.isStruck}>{entry.dogName}</Struck>
              {entry.dogBreed && <span className="text-gray-600"> ({entry.dogBreed})</span>}
            </div>
            <div className="text-sm">{entry.handlerName}</div>
          </td>
          {FILL_IN_COLUMNS.map((column) => (
            <td key={column} className={CELL_CLASS} />
          ))}
        </tr>
      ))}
    </Sheet>
  );
}

// Disqualified runs have no placement, so they never get one. A shared last place gets it too.
const isAwarded = (entry: PublicResultEntryDto, count: number) =>
  entry.placement !== null && entry.placement <= count;

function AwardMark({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <span>
      {icon}
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function ResultSheet({
  list,
  results: { classInfo, entries },
  prizes,
  rosettes,
}: SheetProps & { results: PublicClassResultsDto; prizes: number; rosettes: number }) {
  const { timeTaken, courseLength, referenceTime } = classInfo;

  return (
    <Sheet
      list={list}
      title="Resultatlista"
      columnCount={timeTaken ? 5 : 4}
      headingExtra={
        <>
          <p className="text-gray-700">
            Banlängd: {courseLength} m
            {timeTaken && referenceTime !== null && <> · Referenstid: {formatSeconds(referenceTime)} s</>}
          </p>
          {(prizes > 0 || rosettes > 0) && (
            <p className="mt-2 flex gap-4 text-sm">
              {prizes > 0 && (
                <span className="flex items-center gap-1">
                  <TrophyIcon /> Pris
                </span>
              )}
              {rosettes > 0 && (
                <span className="flex items-center gap-1">
                  <RosetteIcon /> Rosett
                </span>
              )}
            </p>
          )}
        </>
      }
      columns={
        <>
          <th className="py-1 pr-4">Plats</th>
          <th className="py-1 pr-4">
            <span className="sr-only">Utmärkelse</span>
          </th>
          <th className="py-1 pr-4">Hund och förare</th>
          {timeTaken && <th className="py-1 pr-4 text-right">Tid</th>}
          <th className="py-1 text-right">Fel</th>
        </>
      }
    >
      {entries.map((entry) => (
        <tr key={entry.entryId} className="break-inside-avoid border-b align-top">
          <td className="py-1 pr-4 font-medium">{entry.placement ?? "–"}</td>
          <td className="py-1 pr-4">
            <span className="flex gap-1">
              {isAwarded(entry, prizes) && <AwardMark icon={<TrophyIcon />} label="Pris" />}
              {isAwarded(entry, rosettes) && <AwardMark icon={<RosetteIcon />} label="Rosett" />}
            </span>
          </td>
          <td className="py-1 pr-4">
            <div>
              {entry.dogName}
              {entry.dogBreed && <span className="text-gray-600"> ({entry.dogBreed})</span>}
            </div>
            <div className="text-sm">{entry.handlerName}</div>
          </td>
          {entry.state === SCORE_STATE.Disqualified ? (
            <td colSpan={timeTaken ? 2 : 1} className="py-1 text-right">
              Diskvalificerad
            </td>
          ) : (
            <>
              {timeTaken && (
                <td className="py-1 pr-4 text-right whitespace-nowrap">
                  {entry.timeSeconds === null ? "–" : `${formatSeconds(entry.timeSeconds)} s`}
                </td>
              )}
              <td className="py-1 text-right whitespace-nowrap">
                {formatSeconds(entry.totalFaults ?? 0)}
                <span className="block text-xs">{faultBreakdown(entry)}</span>
              </td>
            </>
          )}
        </tr>
      ))}
    </Sheet>
  );
}
