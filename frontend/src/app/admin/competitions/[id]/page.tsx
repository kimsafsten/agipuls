"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import CompetitionHeader from "@/components/CompetitionHeader";
import { CompetitionDto, CompetitionFormValues } from "@/components/CompetitionForm";
import ClassGroupForm, { CreateClassGroupValues, RuleSetDto } from "@/components/ClassGroupForm";
import ClassGroupEditForm, { EditClassGroupValues } from "@/components/ClassGroupEditForm";
import SizeStartLists from "@/components/SizeStartLists";
import TrashIcon from "@/components/TrashIcon";
import { ApiError, apiFetch } from "@/lib/api";
import { classGroupLabel, SIZE_CATEGORIES, ANNAT_LEVEL, CLASS_STATUS } from "@/lib/classEnums";
import { countLabel } from "@/lib/countLabel";

// Grey until hovered, so a page full of delete icons does not read as a page full of warnings.
const DELETE_ICON_BUTTON_CLASS =
  "rounded p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700";

const groupKeyOf = (c: ClassDto) => `${c.type}-${c.level}-${c.customLevelName}`;

const HAS_ENTRIES_MESSAGE = "Kan inte tas bort eftersom den har anmälningar. Ta först bort anmälningarna.";
const SIZE_EXISTS_MESSAGE = "Klassen har redan den storleken. Listan har uppdaterats.";

// conflictMessage says what a 409 means for the request that failed.
function describeActionError(err: unknown, conflictMessage: string) {
  return err instanceof ApiError && err.status === 409 ? conflictMessage : "Något gick fel. Försök igen.";
}

type ClassDto = {
  id: string;
  type: number;
  level: number;
  customLevelName: string;
  sizeCategory: number;
  ruleSetId: string;
  judgeName: string;
  status: number;
};

export default function EditCompetitionPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const { data, error, mutate: mutateCompetition } = useSWR<CompetitionDto>(`/api/competitions/${id}`, apiFetch);
  const {
    data: classes,
    error: classesError,
    mutate: mutateClasses,
  } = useSWR<ClassDto[]>(`/api/competitions/${id}/classes`, apiFetch);
  const { data: ruleSets, error: ruleSetsError } = useSWR<RuleSetDto[]>("/api/rulesets", apiFetch);

  async function handleSubmit(values: CompetitionFormValues) {
    await apiFetch(`/api/competitions/${id}`, {
      method: "PUT",
      body: JSON.stringify(values),
    });
    // Show what was saved at once. A refetch could fail and then replace the whole page with an error.
    await mutateCompetition((current) => current && { ...current, ...values }, { revalidate: false });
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
  const [addSizeKey, setAddSizeKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function handleUpdateClass(group: ClassDto[], values: EditClassGroupValues) {
    try {
      await apiFetch(`/api/competitions/${id}/classes/group`, {
        method: "PUT",
        body: JSON.stringify({ ids: group.map((c) => c.id), ...values }),
      });
    } catch (err) {
      // A class may have started since the page was loaded, which locks its rule set.
      await mutateClasses();
      throw err;
    }
    setEditingKey(null);
    mutateClasses();
  }

  // Runs a delete or add request, showing why it failed. Returns whether it went through.
  async function runAction(action: () => Promise<unknown>, conflictMessage: string) {
    setActionError(null);
    try {
      await action();
      return true;
    } catch (err) {
      setActionError(describeActionError(err, conflictMessage));
      return false;
    }
  }

  async function handleDeleteCompetition(name: string, classCount: number) {
    const contents = classCount > 0 ? ` och ${countLabel(classCount, "klass", "klasser")}` : "";
    if (!confirm(`Ta bort tävlingen "${name}"${contents}? Det går inte att ångra.`)) {
      return;
    }

    if (await runAction(() => apiFetch(`/api/competitions/${id}`, { method: "DELETE" }), HAS_ENTRIES_MESSAGE)) {
      // Drop it from the cached list at once, so the list does not show it until it has been refetched.
      await mutate<CompetitionDto[]>("/api/competitions", (list) => list?.filter((c) => c.id !== id), {
        revalidate: false,
      });
      router.push("/admin");
    }
  }

  async function afterClassesDeleted(deleted: ClassDto[], groupKey: string) {
    const deletedIds = new Set(deleted.map((c) => c.id));
    // A group with no sizes left disappears from the list, so its forms must close too.
    const groupIsGone = !(classes ?? []).some((c) => groupKeyOf(c) === groupKey && !deletedIds.has(c.id));
    if (groupIsGone) {
      if (editingKey === groupKey) setEditingKey(null);
      if (addSizeKey === groupKey) setAddSizeKey(null);
    }
    await mutateClasses();
  }

  async function handleDeleteGroup(group: ClassDto[], groupKey: string, label: string) {
    if (!confirm(`Ta bort klassen ${label} med alla storlekar? Det går inte att ångra.`)) {
      return;
    }

    const query = group.map((c) => `ids=${c.id}`).join("&");
    const ok = await runAction(
      () => apiFetch(`/api/competitions/${id}/classes/group?${query}`, { method: "DELETE" }),
      HAS_ENTRIES_MESSAGE,
    );
    if (ok) await afterClassesDeleted(group, groupKey);
  }

  async function handleDeleteSize(c: ClassDto, label: string, sizeLabel: string | undefined) {
    if (!confirm(`Ta bort storleken ${sizeLabel} i klassen ${label}? Det går inte att ångra.`)) {
      return;
    }

    if (await runAction(() => apiFetch(`/api/classes/${c.id}`, { method: "DELETE" }), HAS_ENTRIES_MESSAGE)) {
      await afterClassesDeleted([c], groupKeyOf(c));
    }
  }

  async function handleAddSize(group: ClassDto[], sizeCategory: number) {
    await runAction(
      () => apiFetch(`/api/classes/${group[0].id}/sizes`, { method: "POST", body: JSON.stringify({ sizeCategory }) }),
      SIZE_EXISTS_MESSAGE,
    );
    // Also after a refusal: the size is most likely there already, so the list on screen is out of date.
    await mutateClasses();
  }

  // A page already on screen stays, even if a later refetch fails.
  if (!data) {
    return error ? <p className="text-red-700">Kunde inte ladda tävlingen.</p> : <p>Laddar…</p>;
  }

  const ruleSetName = (ruleSetId: string) => ruleSets?.find((r) => r.id === ruleSetId)?.name ?? ruleSetId;

  const groups = new Map<string, ClassDto[]>();
  for (const c of classes ?? []) {
    const key = groupKeyOf(c);
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }

  return (
    <div>
      {/* There is an error alongside data when the page on screen is from an earlier fetch. */}
      {error && (
        <p role="alert" className="mb-4 max-w-2xl rounded border border-red-700 bg-red-50 px-4 py-2 text-red-700">
          {error instanceof ApiError && error.status === 404
            ? "Tävlingen finns inte längre, någon kan ha tagit bort den. Sidan visar hur den såg ut senast."
            : "Sidan kunde inte uppdateras och kan vara inaktuell. Sena ändringar kan saknas."}
        </p>
      )}

      <CompetitionHeader competition={data} onSave={handleSubmit} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-2xl font-bold text-navy">Klasser</h2>
        <div className="flex flex-wrap items-center gap-4">
          <button
            onClick={() => {
              setActionError(null);
              setShowAddClassForm((v) => !v);
            }}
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
          <Link
            href={`/admin/competitions/${id}/print`}
            className="rounded border border-purple px-4 py-2 font-medium text-purple"
          >
            Skriv ut listor →
          </Link>
        </div>
      </div>

      {/* The classes are fetched apart from the competition, so they can be out of date on their own. */}
      {classesError && (
        <p role="alert" className="mb-4 max-w-2xl rounded border border-red-700 bg-red-50 px-4 py-2 text-red-700">
          {classes
            ? "Klasserna kunde inte uppdateras och kan vara inaktuella."
            : "Kunde inte ladda klasserna. Listan nedan kan vara ofullständig."}
        </p>
      )}

      {showAddClassForm && !ruleSets && ruleSetsError && (
        <p role="alert" className="mb-4 text-red-700">
          Kunde inte ladda regelverken, så klassen kan inte läggas till just nu.
        </p>
      )}

      {showAddClassForm && ruleSets && (
        <div className="mb-6">
          <ClassGroupForm ruleSets={ruleSets} onSubmit={handleCreateClass} />
        </div>
      )}

      {actionError && (
        <p role="alert" className="mt-4 max-w-2xl text-red-700">
          {actionError}
        </p>
      )}

      {/* Only once the classes have loaded, so it neither flashes while loading nor hides a load error.
          Not while the form is open: it points at the button that has opened it. */}
      {classes && groups.size === 0 && !showAddClassForm && (
        <p className="mt-6 max-w-2xl text-gray-600">
          Tävlingen har inga klasser än. Börja med att lägga till en klass med &quot;+ Ny klass&quot;. När klasserna
          finns kan du importera anmälningar och skriva ut listor.
        </p>
      )}

      <ul className="mt-6 max-w-2xl divide-y">
        {[...groups.entries()].map(([key, group]) => {
          const first = group[0];
          const classLabel = classGroupLabel(first.type, first.level, first.customLevelName);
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
                    onClick={() => {
                      setActionError(null);
                      setEditingKey(editingKey === key ? null : key);
                    }}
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

              <SizeStartLists
                sizes={group}
                onStatusMayHaveChanged={() => mutateClasses()}
                renderActions={(c) => {
                  const sizeLabel = SIZE_CATEGORIES.find((s) => s.value === c.sizeCategory)?.label;
                  return (
                    <div className="flex items-center gap-3">
                      {c.status === CLASS_STATUS.Finished && (
                        <Link
                          href={`/admin/competitions/${id}/results/${c.id}`}
                          aria-label={`Rätta resultat för ${sizeLabel} i ${classLabel}`}
                          className="inline-flex min-h-11 items-center text-sm text-purple hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple"
                        >
                          Rätta resultat
                        </Link>
                      )}
                      <button
                        onClick={() => handleDeleteSize(c, classLabel, sizeLabel)}
                        aria-label={`Ta bort ${sizeLabel} i ${classLabel}`}
                        title="Ta bort storlek"
                        className={DELETE_ICON_BUTTON_CLASS}
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                }}
              />

              {missingSizes.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <button
                    onClick={() => {
                      setActionError(null);
                      setAddSizeKey(addSizeKey === key ? null : key);
                    }}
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
                  ruleSetLocked={group.some(
                    (c) => c.status === CLASS_STATUS.Started || c.status === CLASS_STATUS.Finished,
                  )}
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
