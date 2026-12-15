import Link from "next/link";
import CompetitionList from "@/components/CompetitionList";

export default function ResultsPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/" className="text-sm text-purple hover:underline">
        ← Idag
      </Link>

      <h1 className="mt-4 font-heading text-3xl font-extrabold text-navy">Alla resultat</h1>
      <p className="mt-1 text-gray-700">Dagens och tidigare tävlingar. Välj en för att se resultaten.</p>

      <CompetitionList
        url="/api/public/results"
        pathSuffix="/results"
        emptyText="Inga resultat än."
        errorText="Kunde inte ladda resultat."
      />
    </div>
  );
}
