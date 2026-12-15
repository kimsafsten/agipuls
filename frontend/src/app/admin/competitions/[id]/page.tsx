"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import useSWR from "swr";
import CompetitionForm, { CompetitionDto, CompetitionFormValues } from "@/components/CompetitionForm";
import ClassGroupForm, { CreateClassGroupValues, RuleSetDto } from "@/components/ClassGroupForm";
import ClassGroupEditForm, { EditClassGroupValues } from "@/components/ClassGroupEditForm";
import StartList from "@/components/StartList";
import TrashIcon from "@/components/TrashIcon";
import { ApiError, apiFetch } from "@/lib/api";
import { CLASS_TYPES, CLASS_LEVELS, SIZE_CATEGORIES, ANNAT_LEVEL } from "@/lib/classEnums";

// Grey until hovered, so a page full of delete icons does not read as a page full of warnings.
const DELETE_ICON_BUTTON_CLASS =
  "rounded p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700";

const groupKeyOf = (c: ClassDto) => `${c.type}-${c.level}-${c.customLevelName}`;

function describeActionError(err: unknown) {
  return err instanceof ApiError && err.status === 409
    ? "Kan inte tas bort eftersom den har anmälningar. Ta först bort anmälningarna."
    : "Något gick fel. Försök igen.";
}

function countLabel(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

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
  const [showAddClassForm, setShowAddClassForm] = useState(false);
  const [openStartListClassId, setOpenStartListClassId] = useState<string | null>(null);
  const [addSizeKey, setAddSizeKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function handleUpdateClass(group: ClassDto[], values: EditClassGroupValues) {
    await apiFetch(`/api/competitions/${id}/classes/group`, {
      method: "PUT",
      body: JSON.stringify({ ids: group.map((c) => c.id), ...values }),
    });
    setEditingKey(null);
    mutateClasses();
  }

  // Runs a delete or add request, showing why it failed. Returns whether it went through.
  async function runAction(action: () => Promise<unknown>) {
    setActionError(null);
    try {
      await action();
      return true;
    } catch (err) {
      setActionError(describeActionError(err));
      return false;
    }
  }

  async function handleDeleteCompetition(name: string, classCount: number) {
    const contents = classCount > 0 ? ` och ${countLabel(classCount, "klass", "klasser")}` : "";
    if (!confirm(`Ta bort tävlingen "${name}"${contents}? Det går inte att ångra.`)) {
      return;
    }

    if (await runAction(() => apiFetch(`/api/competitions/${id}`, { method: "DELETE" }))) {
      router.push("/admin");
    }
  }

  function afterClassesDeleted(deleted: ClassDto[], groupKey: string) {
    const deletedIds = new Set(deleted.map((c) => c.id));
    if (openStartListClassId && deletedIds.has(openStartListClassId)) {
      setOpenStartListClassId(null);
    }
    // A group with no sizes left disappears from the list, so its forms must close too.
    const groupIsGone = !(classes ?? []).some((c) => groupKeyOf(c) === groupKey && !deletedIds.has(c.id));
    if (groupIsGone) {
      if (editingKey === groupKey) setEditingKey(null);
      if (addSizeKey === groupKey) setAddSizeKey(null);
    }
    mutateClasses();
  }

  async function handleDeleteGroup(group: ClassDto[], groupKey: string, label: string) {
    if (!confirm(`Ta bort klassen ${label} med alla storlekar? Det går inte att ångra.`)) {
      return;
    }

    const query = group.map((c) => `ids=${c.id}`).join("&");
    const ok = await runAction(() =>
      apiFetch(`/api/competitions/${id}/classes/group?${query}`, { method: "DELETE" }),
    );
    if (ok) afterClassesDeleted(group, groupKey);
  }

  async function handleDeleteSize(c: ClassDto, label: string, sizeLabel: string | undefined) {
    if (!confirm(`Ta bort storleken ${sizeLabel} i klassen ${label}? Det går inte att ångra.`)) {
      return;
    }

    if (await runAction(() => apiFetch(`/api/classes/${c.id}`, { method: "DELETE" }))) {
      afterClassesDeleted([c], groupKeyOf(c));
    }
  }

  async function handleAddSize(group: ClassDto[], sizeCategory: number) {
    const ok = await runAction(() =>
      apiFetch(`/api/classes/${group[0].id}/sizes`, { method: "POST", body: JSON.stringify({ sizeCategory }) }),
    );
    if (ok) await mutateClasses();
  }

  if (isLoading) return <p>Laddar…</p>;
  if (error || !data) return <p className="text-red-600">Kunde inte ladda tävlingen.</p>;

  const ruleSetName = (ruleSetId: string) => ruleSets?.find((r) => r.id === ruleSetId)?.name ?? ruleSetId;

  const groups = new Map<string, ClassDto[]>();
  for (const c of classes ?? []) {
    const key = groupKeyOf(c);
    groups.set(key,[...(groups.get(key) ?? []), c]);
  }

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

      <div className="mt-10 mb-4 flex items-center justify-between">
        <h2 className="font-heading text-2xl font-bold text-navy">Klasser</h2>
        <div className="flex items-center gap-4">
          <button
            onClick={() => setShowAddClassForm((v) => !v)}
            className="rounded bg-purple px-4 py-2 font-medium text-white"
          >
            {showAddClassForm ? "Stäng" : "+ Ny klass"}
          </button>
          <Link
            href={`/admin/competitions/${id}/entries`}
            className="rounded bg-purple px-4 py-2 font-medium text-white"
          >
            Hantera anmälningar →
          </Link>
        </div>
      </div>

      {showAddClassForm && ruleSets && (
        <div className="mb-6">
          <ClassGroupForm ruleSets={ruleSets} onSubmit={handleCreateClass} />
        </div>
      )}

      {actionError && (
        <p role="alert" className="mt-4 max-w-2xl text-red-600">
          {actionError}
        </p>
      )}

      <ul className="mt-6 max-w-2xl divide-y">
        {[...groups.entries()].map(([key, group]) => {
          const first = group[0];
          const typeLabel = CLASS_TYPES.find((t) => t.value === first.type)?.label;
          const levelLabel = first.customLevelName || CLASS_LEVELS.find((l) => l.value === first.level)?.label;
          const classLabel = `${typeLabel} · ${levelLabel}`;
          const missingSizes = SIZE_CATEGORIES.filter((s) => !group.some((c) => c.sizeCategory === s.value));
          return (
            <li key={key} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-medium text-navy">{classLabel}</span>
                  <span className="ml-2 text-sm text-gray-600">
                    Domare: {first.judgeName || "inte tilldelad"} · {ruleSetName(first.ruleSetId)}
                  </span>
                </div>
                <div className="flex items-center gap-4">
                  <button
                    onClick={() => setEditingKey(editingKey === key ? null : key)}
                    className="text-sm text-purple hover:underline"
                  >
                    {editingKey === key ? "Stäng" : "Redigera klass"}
                  </button>
                  <button
                    onClick={() => handleDeleteGroup(group, key, classLabel)}
                    aria-label={`Ta bort klassen ${classLabel}`}
                    title="Ta bort klass"
                    className={DELETE_ICON_BUTTON_CLASS}
                  >
                    <TrashIcon />
                  </button>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap gap-3">
                {group.map((c) => {
                  const sizeLabel = SIZE_CATEGORIES.find((s) => s.value === c.sizeCategory)?.label;
                  const isOpen = openStartListClassId === c.id;
                  return (
                    <div key={c.id}>
                      <div className="flex items-center gap-1 rounded border border-purple py-0.5 pl-2 pr-0.5">
                        <button
                          onClick={() => setOpenStartListClassId(isOpen ? null : c.id)}
                          className="text-sm text-navy hover:underline"
                        >
                          {sizeLabel} · Startlista {isOpen ? "▲" : "▼"}
                        </button>
                        <button
                          onClick={() => handleDeleteSize(c, classLabel, sizeLabel)}
                          aria-label={`Ta bort ${sizeLabel} i ${classLabel}`}
                          title="Ta bort storlek"
                          className={DELETE_ICON_BUTTON_CLASS}
                        >
                          <TrashIcon className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {isOpen && <StartList classId={c.id} />}
                    </div>
                  );
                })}
              </div>

              {missingSizes.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <button
                    onClick={() => setAddSizeKey(addSizeKey === key ? null : key)}
                    aria-expanded={addSizeKey === key}
                    className="text-sm text-purple hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple"
                  >
                    + Lägg till storlek
                  </button>
                  {addSizeKey === key &&
                    missingSizes.map((s) => (
                      <button
                        key={s.value}
                        onClick={() => handleAddSize(group, s.value)}
                        aria-label={`Lägg till ${s.label} i ${classLabel}`}
                        className="rounded border border-purple px-2 py-0.5 text-sm text-purple hover:bg-purple hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple"
                      >
                        + {s.label}
                      </button>
                    ))}
                </div>
              )}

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

      <div className="mt-12 max-w-2xl border-t pt-6">
        <button
          onClick={() => handleDeleteCompetition(data.name, groups.size)}
          className="rounded border border-red-700 px-4 py-2 font-medium text-red-700 hover:bg-red-700 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
        >
          Ta bort tävling
        </button>
        <p className="mt-2 text-sm text-gray-600">
          Går bara att ta bort om inga anmälningar finns. Det går inte att ångra.
        </p>
      </div>
    </div>
  );
}
