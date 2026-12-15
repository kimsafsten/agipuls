import ResultTable from "@/components/ResultTable";
import type { PublicResultEntryDto } from "@/lib/publicResults";

// How the last dog did, shown with the same columns as the results table below it.
// The caption names the dog so a screen reader does not hear the heading twice.
export default function LatestResult({
  latest,
  timeTaken,
}: {
  latest: PublicResultEntryDto;
  timeTaken: boolean;
}) {
  return (
    <section className="mt-6" aria-labelledby="latest-heading">
      <h2 id="latest-heading" className="font-heading text-xl font-extrabold text-navy">
        Senaste resultat
      </h2>
      <ResultTable caption={`Senaste resultat för ${latest.dogName}`} entries={[latest]} timeTaken={timeTaken} />
    </section>
  );
}
