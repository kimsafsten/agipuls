"use client";

import { useState } from "react";
import { ClassOptionDto, classLabel } from "@/components/AddEntryForm";
import { apiFetch, ApiError } from "@/lib/api";
import { CLASS_STATUS, SIZE_CATEGORIES } from "@/lib/classEnums";
import { EntryDto, entryClass } from "@/lib/entries";

export type MoveClassDto = ClassOptionDto & { status: number };

export type EntryAction = "move" | "size" | "duplicate";

// The body of the 409 the move endpoints give when a rule stops the move (MoveBlockedDto).
type MoveBlocked = { reason: string; classId: string };

const BLOCKED_MESSAGES: Record<string, (className: string) => string> = {
  ClassFinished: (className) => `${className} är avslutad.`,
  HasResult: (className) => `Loppet i ${className} har redan ett resultat.`,
  AlreadyEntered: (className) => `Hunden är redan anmäld i ${className}.`,
  NoMatchingClass: (className) => `${className} har ingen motsvarande klass i den nya storleken.`,
};

function parseBlocked(body: string): MoveBlocked | null {
  try {
    const parsed = JSON.parse(body);
    return typeof parsed?.reason === "string" ? parsed : null;
  } catch {
    return null;
  }
}

export function moveErrorMessage(error: unknown, classes: MoveClassDto[], action: EntryAction = "move"): string {
  const adding = action === "duplicate";
  if (!(error instanceof ApiError) || error.status !== 409) {
    return `Kunde inte ${adding ? "lägga till" : "flytta"} anmälan. Försök igen.`;
  }

  // A 409 without a reason means that the class changed while the entry was saved.
  const blocked = parseBlocked(error.message);
  const message = blocked && BLOCKED_MESSAGES[blocked.reason];
  if (!blocked || !message) return "Klassen ändrades samtidigt. Försök igen.";

  const stopping = classes.find((c) => c.id === blocked.classId);
  const outcome = adding ? "Inget lades till." : "Inget flyttades.";
  return `${outcome} ${message(stopping ? classLabel(stopping) : "En klass")}`;
}

export default function MoveEntryForm({
  entry,
  dogEntries,
  classes,
  onDone,
}: {
  entry: EntryDto;
  // All of the dog's entries, this one included.
  dogEntries: EntryDto[];
  classes: MoveClassDto[];
  // Gets the entries that were created.
  onDone: (created: EntryDto[], action: EntryAction) => Promise<void>;
}) {
  const [classId, setClassId] = useState("");
  const [size, setSize] = useState<number | "">("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // An entry in a finished class stays there, but the dog can still be entered in another one.
  const finished = entry.classStatus === CLASS_STATUS.Finished;
  const dogClassIds = new Set(dogEntries.map((e) => e.classId));
  const targets = classes.filter(
    (c) => !dogClassIds.has(c.id) && c.sizeCategory === entry.classSizeCategory && c.status !== CLASS_STATUS.Finished,
  );

  async function send(action: EntryAction, body: object) {
    setError(null);
    setSubmitting(true);
    try {
      const created = await apiFetch<EntryDto[]>(`/api/entries/${entry.id}/${action}`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      await onDone(created, action);
    } catch (err) {
      setError(moveErrorMessage(err, classes, action));
    } finally {
      setSubmitting(false);
    }
  }

  function handleDuplicate() {
    const target = targets.find((c) => c.id === classId);
    if (!target) return;

    // Unlike a move, which can be moved back, this can't be undone once the class is started.
    const question = `Lägga till ${entry.dogName} i ${classLabel(target)}? Klassen har startat, så anmälan kan inte tas bort efteråt.`;
    if (target.status === CLASS_STATUS.Started && !confirm(question)) {
      return;
    }

    return send("duplicate", { targetClassId: classId });
  }

  function handleChangeSize() {
    if (size === "") return;

    const moves = dogEntries
      .filter((e) => e.classSizeCategory !== size)
      .map((e) => `${classLabel(entryClass(e))} → ${classLabel({ ...entryClass(e), sizeCategory: size })}`);
    if (!confirm(`Byta storlek på ${entry.dogName}? Dessa anmälningar flyttas:\n${moves.join("\n")}`)) {
      return;
    }

    return send("size", { sizeCategory: size });
  }

  return (
    <div className="mt-3 space-y-3 rounded border border-gray-200 p-3 text-sm">
      <div className="flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="block font-medium">Ny klass</span>
          <select
            className="mt-1 rounded border px-3 py-2"
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
          >
            <option value="" disabled>
              Välj klass
            </option>
            {targets.map((c) => (
              <option key={c.id} value={c.id}>
                {classLabel(c)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => send("move", { targetClassId: classId })}
          disabled={finished || submitting || classId === ""}
          className="rounded bg-purple px-4 py-2 font-medium text-white disabled:opacity-50"
        >
          Byt klass
        </button>
        <button
          type="button"
          onClick={handleDuplicate}
          disabled={submitting || classId === ""}
          className="rounded border border-purple px-4 py-2 font-medium text-purple disabled:opacity-50"
        >
          Kopiera
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="block font-medium">Ny storlek</span>
          <select
            className="mt-1 rounded border px-3 py-2"
            value={size}
            disabled={finished}
            onChange={(e) => setSize(Number(e.target.value))}
          >
            <option value="" disabled>
              Välj storlek
            </option>
            {SIZE_CATEGORIES.filter((s) => s.value !== entry.classSizeCategory).map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={handleChangeSize}
          disabled={finished || submitting || size === ""}
          className="rounded bg-purple px-4 py-2 font-medium text-white disabled:opacity-50"
        >
          Byt storlek
        </button>
      </div>
      <p className="text-gray-600">
        {finished
          ? "Klassen är avslutad, så anmälan kan bara kopieras."
          : "Storleken byts i alla hundens klasser."}
      </p>

      {error && <p className="text-red-600">{error}</p>}
    </div>
  );
}
