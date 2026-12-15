import ResultTable from "@/components/ResultTable";
import type { PublicResultEntryDto, PublicUpNextEntryDto } from "@/lib/publicResults";

// What a spectator wants first on a running class: who is coming up, and how the last dog did.
// The latest result is shown with the same columns as the table below it.
export default function UpNext({
  upNext,
  latest,
  timeTaken,
}: {
  upNext: PublicUpNextEntryDto[];
  latest: PublicResultEntryDto | undefined;
  timeTaken: boolean;
}) {
  return (
    <>
      {upNext.length > 0 && (
        <section className="mt-6" aria-labelledby="up-next-heading">
          <h2 id="up-next-heading" className="font-heading text-xl font-extrabold text-navy">
            Näst på tur
          </h2>
          <ol className="mt-2">
            {upNext.map((entry) => (
              <li key={entry.entryId} className="flex items-baseline gap-3 border-b py-2">
                <span className="w-8 font-heading text-lg font-extrabold">
                  <span className="sr-only">Startnummer </span>
                  {entry.startNumber ?? "–"}
                </span>
                <span>
                  <span className="block font-medium">{entry.dogName}</span>
                  <span className="block text-sm text-gray-700">{entry.handlerName}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {latest && (
        <section className="mt-6" aria-labelledby="latest-heading">
          <h2 id="latest-heading" className="font-heading text-xl font-extrabold text-navy">
            Senaste resultat
          </h2>
          <ResultTable caption="Senaste resultat" entries={[latest]} timeTaken={timeTaken} />
        </section>
      )}
    </>
  );
}
