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
// say the same.
function rowTone(entry: PublicResultEntryDto, isLatest: boolean, running: boolean): string {
  if (entry.state === SCORE_STATE.Disqualified) return "bg-red-100";
  if (isLatest) return "bg-white";
  return running ? "bg-green-100" : "";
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
          return (
            <tr key={entry.entryId} className={`border-b align-top ${rowTone(entry, isLatest, running)}`}>
              <td className="py-2 pr-3 pl-1 font-heading text-lg font-extrabold">{entry.placement ?? "–"}</td>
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
