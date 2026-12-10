import { formatSeconds } from "@/lib/parseDecimal";
import { SCORE_STATE, type PublicResultEntryDto } from "@/lib/publicResults";

// Only worth a second line when there are time faults; otherwise the total is all course faults.
function faultBreakdown(entry: PublicResultEntryDto): string {
  if (!entry.timeFaults) return "";
  return `Banfel ${formatSeconds(entry.courseFaultPoints ?? 0)} · Tidsfel ${formatSeconds(entry.timeFaults)}`;
}

function ResultCells({ entry, timeTaken }: { entry: PublicResultEntryDto; timeTaken: boolean }) {
  // Runs without a placement get one label across the time and fault columns. The label is
  // text, so the colour is never the only thing that tells them apart.
  if (entry.state !== SCORE_STATE.Ranked) {
    const disqualified = entry.state === SCORE_STATE.Disqualified;
    return (
      <td
        colSpan={timeTaken ? 2 : 1}
        className={`py-2 text-right ${disqualified ? "font-medium text-red-700" : "text-gray-700"}`}
      >
        {disqualified ? "Diskvalificerad" : "Ej klar"}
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
      <td className="py-2 text-right">
        <span className="block font-medium">{formatSeconds(entry.totalFaults ?? 0)}</span>
        {breakdown && <span className="block text-xs text-gray-700">{breakdown}</span>}
      </td>
    </>
  );
}

export default function ResultTable({
  caption,
  entries,
  timeTaken,
}: {
  caption: string;
  entries: PublicResultEntryDto[];
  timeTaken: boolean;
}) {
  return (
    <table className="mt-6 w-full text-left">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b border-gray-400">
          <th scope="col" className="py-2 pr-3">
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
        {entries.map((entry) => (
          <tr key={entry.entryId} className="border-b align-top">
            <td className="py-2 pr-3 font-heading text-lg font-extrabold">{entry.placement ?? "–"}</td>
            <th scope="row" className="py-2 pr-3 font-normal">
              <span className="block font-medium">{entry.dogName}</span>
              <span className="block text-sm text-gray-700">{entry.handlerName}</span>
              {entry.dogBreed && <span className="block text-sm text-gray-700">{entry.dogBreed}</span>}
            </th>
            <ResultCells entry={entry} timeTaken={timeTaken} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}
