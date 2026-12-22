import type { PublicUpNextEntryDto } from "@/lib/publicResults";

// Who is coming up on a running class, in running order.
export default function UpNext({ upNext }: { upNext: PublicUpNextEntryDto[] }) {
  if (upNext.length === 0) return null;

  return (
    <section className="mt-6" aria-labelledby="up-next-heading">
      <h2 id="up-next-heading" className="font-heading text-xl font-extrabold text-navy">
        Näst på tur
      </h2>
      <ol className="mt-2" aria-labelledby="up-next-heading">
        {upNext.map((entry) => (
          <li key={entry.entryId} className="mb-1 flex items-baseline gap-3 rounded bg-purple/15 px-3 py-2">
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
  );
}
