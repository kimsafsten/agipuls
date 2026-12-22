"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import CompetitionForm, { CompetitionDto, CompetitionFormValues } from "@/components/CompetitionForm";
import { apiFetch } from "@/lib/api";

export default function NewCompetitionPage() {
  const router = useRouter();

  async function handleSubmit(values: CompetitionFormValues) {
    const created = await apiFetch<CompetitionDto>("/api/competitions", {
      method: "POST",
      body: JSON.stringify(values),
    });
    // Straight to the new competition, where the next step is to add classes.
    router.push(`/admin/competitions/${created.id}`);
  }

  return (
    <div>
      <Link href="/admin" className="inline-flex min-h-11 items-center text-sm text-purple hover:underline">
        ← Tillbaka till tävlingarna
      </Link>

      <h1 className="font-heading text-3xl font-extrabold text-navy mt-1 mb-6">Ny tävling</h1>
      <CompetitionForm onSubmit={handleSubmit} submitLabel="Skapa" />
    </div>
  );
}
