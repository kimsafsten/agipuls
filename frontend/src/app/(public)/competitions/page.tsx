import Link from "next/link";
import CompetitionList from "@/components/CompetitionList";

export default function CompetitionsPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/" className="text-sm text-purple hover:underline">
        ← Idag
      </Link>

      <h1 className="mt-4 font-heading text-3xl font-extrabold text-navy">Alla tävlingar</h1>
      <p className="mt-1 text-gray-700">Dagens och kommande tävlingar. Välj en för att se anmälda och startlistor.</p>

      <CompetitionList
        url="/api/public/competitions"
        pathSuffix=""
        emptyText="Inga tävlingar än."
        errorText="Kunde inte ladda tävlingar."
      />
    </div>
  );
}
