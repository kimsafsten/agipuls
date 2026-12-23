"use client";

import { useState } from "react";
import { CLASS_TYPES, CLASS_LEVELS, ANNAT_LEVEL } from "@/lib/classEnums";
import { INPUT_LIMITS } from "@/lib/inputLimits";

export type RuleSetDto = { id: string; name: string; isDefault: boolean };

export type CreateClassGroupValues = {
  type: number;
  level: number;
  customLevelName: string | null;
  ruleSetId: string;
  judgeName: string;
};

export default function ClassGroupForm({
  ruleSets,
  onSubmit,
}: {
  ruleSets: RuleSetDto[];
  onSubmit: (values: CreateClassGroupValues) => Promise<void>;
}) {
  const [type, setType] = useState(CLASS_TYPES[0].value);
  const [level, setLevel] = useState(CLASS_LEVELS[0].value);
  const [customLevelName, setCustomLevelName] = useState("");
  const [ruleSetId, setRuleSetId] = useState(
    (ruleSets.find((r) => r.isDefault) ?? ruleSets[0])?.id ?? "",
  );
  const [judgeName, setJudgeName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!ruleSetId || (level === ANNAT_LEVEL && !customLevelName.trim())) {
      setError("Regelset och (för 'Annat') ett eget nivånamn krävs.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        type,
        level,
        customLevelName: level === ANNAT_LEVEL ? customLevelName.trim() : null,
        ruleSetId,
        judgeName: judgeName.trim(),
      });
      setJudgeName("");
      setCustomLevelName("");
    } catch {
      setError("Kunde inte skapa klassen. Den kanske redan finns för den här tävlingen.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-md space-y-4">
      <label className="block">
        <span className="block text-sm font-medium">Typ</span>
        <select
          className="mt-1 w-full rounded border px-3 py-2"
          value={type}
          onChange={(e) => setType(Number(e.target.value))}
        >
          {CLASS_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </label>

      <label className="block">
        <span className="block text-sm font-medium">Nivå</span>
        <select
          className="mt-1 w-full rounded border px-3 py-2"
          value={level}
          onChange={(e) => setLevel(Number(e.target.value))}
        >
          {CLASS_LEVELS.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </select>
      </label>

      {level === ANNAT_LEVEL && (
        <label className="block">
          <span className="block text-sm font-medium">Eget nivånamn</span>
          <input
            className="mt-1 w-full rounded border px-3 py-2"
            maxLength={INPUT_LIMITS.customLevelName}
            value={customLevelName}
            onChange={(e) => setCustomLevelName(e.target.value)}
          />
        </label>
      )}

      <label className="block">
        <span className="block text-sm font-medium">Regelset</span>
        <select
          className="mt-1 w-full rounded border px-3 py-2"
          value={ruleSetId}
          onChange={(e) => setRuleSetId(e.target.value)}
        >
          {ruleSets.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>

      <label className="block">
        <span className="block text-sm font-medium">Domare (valfritt)</span>
        <input
          className="mt-1 w-full rounded border px-3 py-2"
          maxLength={INPUT_LIMITS.judgeName}
          value={judgeName}
          onChange={(e) => setJudgeName(e.target.value)}
        />
      </label>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <button
        type="submit"
        disabled={submitting}
        className="rounded bg-purple px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {submitting ? "Skapar…" : "Skapa klass"}
      </button>
    </form>
  );
}