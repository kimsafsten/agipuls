import type { ReactNode } from "react";
import RosetteIcon from "@/components/RosetteIcon";
import TrophyIcon from "@/components/TrophyIcon";
import { formatSeconds } from "@/lib/parseDecimal";
import { SCORE_STATE, type PublicResultEntryDto } from "@/lib/publicResults";

// Only worth a second line when there are time faults; otherwise the total is all course faults.
export function faultBreakdown(entry: PublicResultEntryDto): string {
  if (!entry.timeFaults) return "";
  return `Banfel ${formatSeconds(entry.courseFaultPoints ?? 0)} · Tidsfel ${formatSeconds(entry.timeFaults)}`;
}

function ResultCells({ entry, timeTaken }: { entry: PublicResultEntryDto; timeTaken: boolean }) {
  // A disqualified run gets one label across the time and fault columns. The label is text,
  // so the colour is never the only thing that tells it apart.
  if (entry.state === SCORE_STATE.Disqualified) {
    return (
      <td colSpan={timeTaken ? 2 : 1} className="py-2 pr-1 text-right font-medium text-red-800">
        Diskvalificerad
      </td>
    );
  }

  const breakdown = faultBreakdown(entry);

  return (
    <>
      {timeTaken && (
        <td className="py-2 pr-3 text-right whitespace-nowrap">
          {entry.timeSeconds === null ? "–" : `${formatSeconds(entry.timeSeconds)} s`}
        </td>
      )}
      <td className="py-2 pr-1 text-right">
        <span className="block font-medium">{formatSeconds(entry.totalFaults ?? 0)}</span>
        {breakdown && <span className="block text-xs text-gray-700">{breakdown}</span>}
      </td>
    </>
  );
}

// A run that is over is light green while the class is running, and the latest one stays white. A disqualified run
// is red whether the class is running or not. None of it stands alone: the labels "Diskvalificerad" and "Senaste"
// say the same. Green needs no label of its own, since while the class is running every row is a finished run;
// it only sets them apart from the dogs that are up next.
// The tone is also put on the row as data-tone, so that the tests check which tone a row has, not which colour.
type RowTone = "disqualified" | "latest" | "finished" | "plain";

const TONE_CLASS: Record<RowTone, string> = {
  disqualified: "bg-red-100",
  latest: "bg-white",
  finished: "bg-green-100",
  plain: "",
};

function rowTone(entry: PublicResultEntryDto, isLatest: boolean, running: boolean): RowTone {
  if (entry.state === SCORE_STATE.Disqualified) return "disqualified";
  if (isLatest) return "latest";
  return running ? "finished" : "plain";
}

// The icon is the only thing sighted users get, so the label is also its tooltip; screen readers get it as text.
function AwardMark({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <span title={label} className="inline-flex">
      {icon}
      <span className="sr-only">{label}</span>
    </span>
  );
}

export default function ResultTable({
  caption,
  entries,
  timeTaken,
  latestEntryId = null,
  running = false,
}: {
  caption: string;
  entries: PublicResultEntryDto[];
  timeTaken: boolean;
  // The dog that ran last, marked with a "Senaste" label.
  latestEntryId?: string | null;
  // While the class is running the runs that are over are green, so they stand apart from what is still to come.
  running?: boolean;
}) {
  return (
    <table className="mt-6 w-full text-left">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b border-gray-400">
          <th scope="col" className="py-2 pr-3 pl-1">
            Plats
          </th>
          <th scope="col" className="py-2 pr-3">
            Ekipage
          </th>
          {timeTaken && (
            <th scope="col" className="py-2 pr-3 text-right">
              Tid
            </th>
          )}
          <th scope="col" className="py-2 text-right">
            Fel
          </th>
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => {
          const isLatest = entry.entryId === latestEntryId;
          const tone = rowTone(entry, isLatest, running);
          return (
            <tr key={entry.entryId} data-tone={tone} className={`border-b align-top ${TONE_CLASS[tone]}`}>
              <td className="py-2 pr-3 pl-1">
                <span className="block font-heading text-lg font-extrabold">{entry.placement ?? "–"}</span>
                {(entry.hasPrize || entry.hasRosette) && (
                  <span className="mt-1 flex gap-1">
                    {entry.hasPrize ? (
                      <AwardMark icon={<TrophyIcon className="h-5 w-5 text-amber-600" />} label="Pris" />
                    ) : (
                      // Keeps the rosettes of the column in line when a dog only gets a rosette.
                      <span aria-hidden="true" className="h-5 w-5" />
                    )}
                    {entry.hasRosette && <AwardMark icon={<RosetteIcon className="h-5 w-5 text-purple" />} label="Rosett" />}
                  </span>
                )}
              </td>
              <th scope="row" className="py-2 pr-3 font-normal">
                {isLatest && (
                  <span className="mb-1 inline-block rounded-full bg-purple px-2 py-0.5 text-xs font-bold text-white">
                    Senaste
                  </span>
                )}
                <span className="block font-medium">{entry.dogName}</span>
                <span className="block text-sm text-gray-700">{entry.handlerName}</span>
                {entry.dogBreed && <span className="block text-sm text-gray-700">{entry.dogBreed}</span>}
              </th>
              <ResultCells entry={entry} timeTaken={timeTaken} />
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
