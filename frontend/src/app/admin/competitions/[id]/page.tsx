"use client";

import { useParams, useRouter } from "next/navigation";
import useSWR from "swr";
import CompetitionForm, { CompetitionDto, CompetitionFormValues } from "@/components/CompetitionForm";
import { apiFetch } from "@/lib/api";

export default function EditCompetitionPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data, error, isLoading } = useSWR<CompetitionDto>(`/api/competitions/${id}`, apiFetch);

  async function handleSubmit(values: CompetitionFormValues) {
    await apiFetch(`/api/competitions/${id}`, {
      method: "PUT",
      body: JSON.stringify(values),
    });
    router.push("/admin");
  }

  if (isLoading) return <p>Laddar…</p>;
  if (error || !data) return <p className="text-red-600">Kunde inte ladda tävlingen.</p>;

  return (
    <div>
      <h1 className="font-heading text-3xl font-extrabold text-navy mb-6">Redigera tävling</h1>
      <CompetitionForm
        initialValues={{
          name: data.name,
          location: data.location,
          date: data.date,
          contactEmail: data.contactEmail,
        }}
        onSubmit={handleSubmit}
        submitLabel="Spara"
      />
    </div>
  );
}
