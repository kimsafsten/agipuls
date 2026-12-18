import type { Metadata } from "next";
import Link from "next/link";
import CompetitionList from "@/components/CompetitionList";

export const metadata: Metadata = { title: "Alla tävlingar · AgiPuls" };

export default function CompetitionsPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/" className="inline-flex min-h-11 items-center text-sm text-purple hover:underline">
        ← Idag
      </Link>

      <h1 className="mt-1 font-heading text-3xl font-extrabold text-navy">Alla tävlingar</h1>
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
