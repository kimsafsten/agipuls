"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import useSWR from "swr";
import CompetitionForm, { CompetitionDto, CompetitionFormValues } from "@/components/CompetitionForm";
import ClassGroupForm, { CreateClassGroupValues, RuleSetDto } from "@/components/ClassGroupForm";
import ClassGroupEditForm, { EditClassGroupValues } from "@/components/ClassGroupEditForm";
import { apiFetch } from "@/lib/api";
import { CLASS_TYPES, CLASS_LEVELS, SIZE_CATEGORIES, ANNAT_LEVEL } from "@/lib/classEnums";

type ClassDto = {
  id: string;
  type: number;
  level: number;
  customLevelName: string;
  sizeCategory: number;
  ruleSetId: string;
  judgeName: string;
};

export default function EditCompetitionPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data, error, isLoading } = useSWR<CompetitionDto>(`/api/competitions/${id}`, apiFetch);
  const { data: classes, mutate: mutateClasses } = useSWR<ClassDto[]>(`/api/competitions/${id}/classes`, apiFetch);
  const { data: ruleSets } = useSWR<RuleSetDto[]>("/api/rulesets", apiFetch);

  async function handleSubmit(values: CompetitionFormValues) {
    await apiFetch(`/api/competitions/${id}`, {
      method: "PUT",
      body: JSON.stringify(values),
    });
    router.push("/admin");
  }

  async function handleCreateClass(values: CreateClassGroupValues) {
    await apiFetch(`/api/competitions/${id}/classes`, {
      method: "POST",
      body: JSON.stringify(values),
    });
    mutateClasses();
  }

  const [editingKey, setEditingKey] = useState<string | null>(null);

  async function handleUpdateClass(group: ClassDto[], values: EditClassGroupValues) {
    await Promise.all(
      group.map((c) =>
        apiFetch(`/api/classes/${c.id}`, {
          method: "PUT",
          body: JSON.stringify(values),
        })
      )
    );
    setEditingKey(null);
    mutateClasses();
  }

  if (isLoading) return <p>Loading…</p>;
  if (error || !data) return <p className="text-red-600">Could not load this competition.</p>;

  const ruleSetName = (ruleSetId: string) => ruleSets?.find((r) => r.id === ruleSetId)?.name ?? ruleSetId;

  const groups = new Map<string, ClassDto[]>();
  for (const c of classes ?? []) {
    const key = `${c.type}-${c.level}-${c.customLevelName}`;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }

  return (
    <div>
      <h1 className="font-heading text-3xl font-extrabold text-navy mb-6">Edit competition</h1>
      <CompetitionForm
        initialValues={{
          name: data.name,
          location: data.location,
          date: data.date,
          contactEmail: data.contactEmail,
        }}
        onSubmit={handleSubmit}
        submitLabel="Save"
      />

      <h2 className="font-heading text-2xl font-bold text-navy mt-10 mb-4">Klasser</h2>

      {ruleSets && <ClassGroupForm ruleSets={ruleSets} onSubmit={handleCreateClass} />}

      <ul className="mt-6 max-w-2xl divide-y">
        {[...groups.entries()].map(([key, group]) => {
          const first = group[0];
          const typeLabel = CLASS_TYPES.find((t) => t.value === first.type)?.label;
          const levelLabel = first.customLevelName || CLASS_LEVELS.find((l) => l.value === first.level)?.label;
          return (
            <li key={key} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-medium text-navy">
                    {typeLabel} · {levelLabel}
                  </span>
                  <span className="ml-2 text-sm text-gray-600">
                    Domare: {first.judgeName || "inte tilldelad"} · {ruleSetName(first.ruleSetId)} ·{" "}
                    {group.map((c) => SIZE_CATEGORIES.find((s) => s.value === c.sizeCategory)?.label).join(", ")}
                  </span>
                </div>
                <button
                  onClick={() => setEditingKey(editingKey === key ? null : key)}
                  className="text-sm text-purple hover:underline"
                >
                  {editingKey === key ? "Stäng" : "Redigera klass"}
                </button>
              </div>

              {editingKey === key && ruleSets && (
                <ClassGroupEditForm
                  ruleSets={ruleSets}
                  showCustomLevelName={first.level === ANNAT_LEVEL}
                  initialValues={{
                    ruleSetId: first.ruleSetId,
                    judgeName: first.judgeName,
                    customLevelName: first.customLevelName || null,
                  }}
                  onSubmit={(values) => handleUpdateClass(group, values)}
                  onCancel={() => setEditingKey(null)}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}