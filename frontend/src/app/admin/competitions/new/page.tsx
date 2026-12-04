"use client";

import { useRouter } from "next/navigation";
import CompetitionForm, { CompetitionFormValues } from "@/components/CompetitionForm";
import { apiFetch } from "@/lib/api";

export default function NewCompetitionPage() {
  const router = useRouter();

  async function handleSubmit(values: CompetitionFormValues) {
    await apiFetch("/api/competitions", {
      method: "POST",
      body: JSON.stringify(values),
    });
    router.push("/admin");
  }

  return (
    <div>
      <h1 className="font-heading text-3xl font-extrabold text-navy mb-6">Ny tävling</h1>
      <CompetitionForm onSubmit={handleSubmit} submitLabel="Skapa" />
    </div>
  );
}
