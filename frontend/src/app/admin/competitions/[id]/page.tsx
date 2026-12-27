"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import CompetitionHeader from "@/components/CompetitionHeader";
import { CompetitionDto, CompetitionFormValues } from "@/components/CompetitionForm";
import ClassGroupForm, { CreateClassGroupValues, RuleSetDto } from "@/components/ClassGroupForm";
import ClassGroupEditForm, { EditClassGroupValues } from "@/components/ClassGroupEditForm";
import LoadError from "@/components/LoadError";
import Skeleton from "@/components/Skeleton";
import SizeStartLists from "@/components/SizeStartLists";
import TrashIcon from "@/components/TrashIcon";
import { ApiError, apiFetch } from "@/lib/api";
import { classGroupLabel, SIZE_CATEGORIES, ANNAT_LEVEL, CLASS_STATUS } from "@/lib/classEnums";
import {
  CHIP_BUTTON_CLASS,
  DANGER_BUTTON_CLASS,
  DELETE_ICON_BUTTON_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  TEXT_BUTTON_CLASS,
} from "@/lib/buttonStyles";
import { countLabel } from "@/lib/countLabel";

const groupKeyOf = (c: ClassDto) => `${c.type}-${c.level}-${c.customLevelName}`;

// Struck entries do not block a delete, they go with it. Only the active ones do, and they can be struck.
const HAS_ENTRIES_MESSAGE = "Kan inte tas bort eftersom den har aktiva anmälningar. Stryk dem först.";
const SIZE_EXISTS_MESSAGE = "Klassen har redan den storleken. Listan har uppdaterats.";

// The struck entries are deleted with what is deleted, and with them what is needed to refund the fees.
// The organizer says in this question that the refunds are done. Empty when there is nothing to warn about.
function refundQuestion(subject: string, struckCount: number) {
  if (struckCount === 0) return "";
  return `\n\n${subject} har ${countLabel(struckCount, "struken anmälan", "strukna anmälningar")}. Strukna anmälningar raderas när den tas bort, och därmed även uppgifterna du behöver för att återbetala. Har alla fått pengarna tillbaka?`;
}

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
  entryCount: number;
  // Not counted in entryCount.
  struckEntryCount: number;
  isDrawn: boolean;
};

const struckCountOf = (list: ClassDto[]) => list.reduce((sum, c) => sum + c.struckEntryCount, 0);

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
  const {
    data: ruleSets,
    error: ruleSetsError,
    mutate: mutateRuleSets,
  } = useSWR<RuleSetDto[]>("/api/rulesets", apiFetch);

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
    void mutateClasses();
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
    void mutateClasses();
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
    const refund = refundQuestion("Tävlingen", struckCountOf(classes ?? []));
    if (!confirm(`Ta bort tävlingen "${name}"${contents}? Det går inte att ångra.${refund}`)) {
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
    const refund = refundQuestion("Klassen", struckCountOf(group));
    if (!confirm(`Ta bort klassen ${label} med alla storlekar? Det går inte att ångra.${refund}`)) {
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
    const refund = refundQuestion("Storleken", c.struckEntryCount);
    if (!confirm(`Ta bort storleken ${sizeLabel} i klassen ${label}? Det går inte att ångra.${refund}`)) {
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
    return error ? (
      <LoadError onRetry={() => mutateCompetition()}>Kunde inte ladda tävlingen.</LoadError>
    ) : (
      <Skeleton heading rows={4} />
    );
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
        {/* One filled button, the one that leads on to the next step. The others are outlined. */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => {
              setActionError(null);
              setShowAddClassForm((v) => !v);
            }}
            className={SECONDARY_BUTTON_CLASS}
          >
            {showAddClassForm ? "Stäng" : "+ Ny klass"}
          </button>
          <Link href={`/admin/competitions/${id}/print`} className={SECONDARY_BUTTON_CLASS}>
            Skriv ut listor →
          </Link>
          <Link href={`/admin/competitions/${id}/entries`} className={PRIMARY_BUTTON_CLASS}>
            Hantera anmälningar →
          </Link>
        </div>
      </div>

      {/* The classes are fetched apart from the competition, so they can be out of date on their own. */}
      {classesError && (
        <LoadError
          onRetry={() => mutateClasses()}
          className="mb-4 max-w-2xl rounded border border-red-700 bg-red-50 px-4 py-2"
        >
          {classes
            ? "Klasserna kunde inte uppdateras och kan vara inaktuella."
            : "Kunde inte ladda klasserna. Listan nedan kan vara ofullständig."}
        </LoadError>
      )}

      {showAddClassForm && !ruleSets && ruleSetsError && (
        <LoadError onRetry={() => mutateRuleSets()} className="mb-4">
          Kunde inte ladda regelverken, så klassen kan inte läggas till just nu.
        </LoadError>
      )}

      {showAddClassForm && ruleSets && (
        <div className="mb-6">
          <ClassGroupForm ruleSets={ruleSets} onSubmit={handleCreateClass} />
        </div>
      )}

      {actionError && (
        <p role="alert" className="mt-4 text-red-700">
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

      {/* One class per card, two columns on a wide screen. items-start so that a start list opened in
          one card does not stretch the card next to it. */}
      <ul className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        {[...groups.entries()].map(([key, group]) => {
          const first = group[0];
          const classLabel = classGroupLabel(first.type, first.level, first.customLevelName);
          const missingSizes = SIZE_CATEGORIES.filter((s) => !group.some((c) => c.sizeCategory === s.value));
          return (
            <li key={key} className="rounded border bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-heading text-lg font-bold text-navy">{classLabel}</h3>
                  <p className="text-sm text-gray-700">
                    Domare: {first.judgeName || "inte tilldelad"} · {ruleSetName(first.ruleSetId)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setActionError(null);
                      setEditingKey(editingKey === key ? null : key);
                    }}
                    aria-label={editingKey === key ? `Stäng redigeringen av ${classLabel}` : `Redigera klassen ${classLabel}`}
                    className={TEXT_BUTTON_CLASS}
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
                onClassMayHaveChanged={() => mutateClasses()}
                renderActions={(c) => {
                  const sizeLabel = SIZE_CATEGORIES.find((s) => s.value === c.sizeCategory)?.label;
                  return (
                    <div className="flex items-center gap-1">
                      {c.status === CLASS_STATUS.Finished && (
                        <Link
                          href={`/admin/competitions/${id}/results/${c.id}`}
                          aria-label={`Rätta resultat för ${sizeLabel} i ${classLabel}`}
                          className={TEXT_BUTTON_CLASS}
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
                        <TrashIcon />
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
                    aria-label={`+ Lägg till storlek i ${classLabel}`}
                    className={`${TEXT_BUTTON_CLASS} -ml-2`}
                  >
                    + Lägg till storlek
                  </button>
                  {addSizeKey === key &&
                    missingSizes.map((s) => (
                      <button
                        key={s.value}
                        onClick={() => handleAddSize(group, s.value)}
                        aria-label={`Lägg till ${s.label} i ${classLabel}`}
                        className={CHIP_BUTTON_CLASS}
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

      <div className="mt-12 border-t pt-6">
        <button
          onClick={() => handleDeleteCompetition(data.name, groups.size)}
          className={DANGER_BUTTON_CLASS}
        >
          Ta bort tävling
        </button>
        <p className="mt-2 text-sm text-gray-600">
          Går att ta bort när alla anmälningar är strukna och återbetalade. Det går inte att ångra.
        </p>
      </div>
    </div>
  );
}
