"use client";

import { useState } from "react";
import { ApiError } from "@/lib/api";
import { CLASS_TYPES, CLASS_LEVELS, SIZE_CATEGORIES, ANNAT_LEVEL } from "@/lib/classEnums";

export type ClassOptionDto = {
  id: string;
  type: number;
  level: number;
  customLevelName: string;
  sizeCategory: number;
};

export type AddEntryValues = {
  handlerName: string;
  handlerEmail: string;
  dogName: string;
  dogBreed: string;
  dateOfBirth: string;
  classIds: string[];
};

type ClassGroup = { key: string; type: number; level: number; customLevelName: string };

// The same for every size of a class.
function groupKey(c: ClassOptionDto) {
  return `${c.type}-${c.level}-${c.customLevelName}`;
}

function classGroups(classes: ClassOptionDto[]): ClassGroup[] {
  const map = new Map<string, ClassGroup>();
  for (const c of classes) {
    const key = groupKey(c);
    if (!map.has(key)) {
      map.set(key, { key, type: c.type, level: c.level, customLevelName: c.customLevelName });
    }
  }
  return [...map.values()];
}

function groupLabel(g: ClassGroup) {
  const typeLabel = CLASS_TYPES.find((t) => t.value === g.type)?.label;
  const levelLabel = g.level === ANNAT_LEVEL ? g.customLevelName : CLASS_LEVELS.find((l) => l.value === g.level)?.label;
  return `${typeLabel} · ${levelLabel}`;
}

export function classLabel(c: ClassOptionDto) {
  const typeLabel = CLASS_TYPES.find((t) => t.value === c.type)?.label;
  const levelLabel = c.level === ANNAT_LEVEL ? c.customLevelName : CLASS_LEVELS.find((l) => l.value === c.level)?.label;
  const sizeLabel = SIZE_CATEGORIES.find((s) => s.value === c.sizeCategory)?.label;
  return `${levelLabel} ${typeLabel} ${sizeLabel}`;
}

// The backend answers 409 for four different reasons and says which one in the body.
export function addErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError) || error.status !== 409) return "Kunde inte lägga till anmälan. Försök igen.";
  if (error.message.includes("struck entry")) return "Hunden har en struken anmälan i en av klasserna. Ångra strykningen först.";
  if (error.message.includes("already entered")) return "Hunden är redan anmäld i alla valda klasser.";
  if (error.message.includes("finished class")) return "Anmälningar kan inte läggas till i en avslutad klass.";
  return "Klassen ändrades samtidigt. Försök igen.";
}

export default function AddEntryForm({
  classes,
  onSubmit,
}: {
  classes: ClassOptionDto[];
  onSubmit: (values: AddEntryValues) => Promise<void>;
}) {
  const groups = classGroups(classes);

  const [handlerName, setHandlerName] = useState("");
  const [handlerEmail, setHandlerEmail] = useState("");
  const [dogName, setDogName] = useState("");
  const [dogBreed, setDogBreed] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [sizeCategory, setSizeCategory] = useState<number | "">("");
  const [groupKeys, setGroupKeys] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function toggleGroup(key: string) {
    setGroupKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (
      !handlerName.trim() ||
      !handlerEmail.trim() ||
      !dogName.trim() ||
      !dateOfBirth ||
      sizeCategory === "" ||
      groupKeys.length === 0
    ) {
      setError("Förarens namn, epost, hundens namn, född, storlek, och minst en klass krävs.");
      return;
    }

    // A picked class can be gone after the list was refetched. Its checkbox is gone too, so the
    // admin can't uncheck it: drop it from the choice and say so, instead of leaving it out silently.
    const gone = groupKeys.filter((key) => !groups.some((g) => g.key === key));
    if (gone.length > 0) {
      setGroupKeys((prev) => prev.filter((key) => !gone.includes(key)));
      setError("Inget lades till. En vald klass finns inte längre och har tagits bort från valet. Kontrollera valen och försök igen.");
      return;
    }

    // A picked class may lack the chosen size. Nothing is added then, so that the dog isn't
    // entered in only some of the classes without the admin knowing.
    const classIds: string[] = [];
    const missing: string[] = [];
    for (const group of groups.filter((g) => groupKeys.includes(g.key))) {
      const match = classes.find((c) => groupKey(c) === group.key && c.sizeCategory === sizeCategory);
      if (match) classIds.push(match.id);
      else missing.push(groupLabel(group));
    }

    if (missing.length > 0) {
      const sizeLabel = SIZE_CATEGORIES.find((s) => s.value === sizeCategory)?.label;
      const noun = missing.length > 1 ? "klasserna" : "klassen";
      setError(`Inget lades till. Storlek ${sizeLabel} saknas i: ${missing.join(", ")}. Byt storlek eller avmarkera ${noun}.`);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        handlerName: handlerName.trim(),
        handlerEmail: handlerEmail.trim(),
        dogName: dogName.trim(),
        dogBreed: dogBreed.trim(),
        dateOfBirth,
        classIds,
      });
      setHandlerName("");
      setHandlerEmail("");
      setDogName("");
      setDogBreed("");
      setDateOfBirth("");
      setSizeCategory("");
      setGroupKeys([]);
    } catch (err) {
      setError(addErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-md space-y-4">
      <label className="block">
        <span className="block text-sm font-medium">Förarens namn</span>
        <input
          className="mt-1 w-full rounded border px-3 py-2"
          value={handlerName}
          onChange={(e) => setHandlerName(e.target.value)}
        />
      </label>

      <label className="block">
        <span className="block text-sm font-medium">Förarens epost</span>
        <input
          type="email"
          className="mt-1 w-full rounded border px-3 py-2"
          value={handlerEmail}
          onChange={(e) => setHandlerEmail(e.target.value)}
        />
      </label>

      <label className="block">
        <span className="block text-sm font-medium">Hundens namn</span>
        <input
          className="mt-1 w-full rounded border px-3 py-2"
          value={dogName}
          onChange={(e) => setDogName(e.target.value)}
        />
      </label>

      <label className="block">
        <span className="block text-sm font-medium">Ras (valfritt)</span>
        <input
          className="mt-1 w-full rounded border px-3 py-2"
          value={dogBreed}
          onChange={(e) => setDogBreed(e.target.value)}
        />
      </label>

      <label className="block">
        <span className="block text-sm font-medium">Född</span>
        <input
          type="date"
          className="mt-1 w-full rounded border px-3 py-2"
          value={dateOfBirth}
          onChange={(e) => setDateOfBirth(e.target.value)}
        />
      </label>

      <label className="block">
        <span className="block text-sm font-medium">Storlek</span>
        <select
          className="mt-1 w-full rounded border px-3 py-2"
          value={sizeCategory}
          onChange={(e) => setSizeCategory(Number(e.target.value))}
        >
          <option value="" disabled>
            Välj storlek
          </option>
          {SIZE_CATEGORIES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </label>

      <fieldset className="block">
        <legend className="block text-sm font-medium">Klasser</legend>
        <div className="mt-1 space-y-1">
          {groups.map((g) => (
            <label key={g.key} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={groupKeys.includes(g.key)} onChange={() => toggleGroup(g.key)} />
              {groupLabel(g)}
            </label>
          ))}
        </div>
      </fieldset>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <button
        type="submit"
        disabled={submitting}
        className="rounded bg-purple px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {submitting ? "Lägger till…" : "Lägg till anmälan"}
      </button>
    </form>
  );
}
