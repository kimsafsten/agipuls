"use client";

import { useState } from "react";
import { RuleSetDto } from "@/components/ClassGroupForm";

export type EditClassGroupValues = {
  ruleSetId: string;
  judgeName: string;
  customLevelName: string | null;
};

export default function ClassGroupEditForm({
  ruleSets,
  initialValues,
  showCustomLevelName,
  onSubmit,
  onCancel,
}: {
  ruleSets: RuleSetDto[];
  initialValues: EditClassGroupValues;
  showCustomLevelName: boolean;
  onSubmit: (values: EditClassGroupValues) => Promise<void>;
  onCancel: () => void;
}) {
  const [ruleSetId, setRuleSetId] = useState(initialValues.ruleSetId);
  const [judgeName, setJudgeName] = useState(initialValues.judgeName);
  const [customLevelName, setCustomLevelName] = useState(initialValues.customLevelName ?? "");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (showCustomLevelName && !customLevelName.trim()) {
      setError("Eget nivånamn krävs.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        ruleSetId,
        judgeName: judgeName.trim(),
        customLevelName: showCustomLevelName ? customLevelName.trim() : null,
      });
    } catch {
      setError("Kunde inte spara klassen.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-2 max-w-md space-y-3 rounded border p-4">
      {showCustomLevelName && (
        <label className="block">
          <span className="block text-sm font-medium">Eget nivånamn</span>
          <input
            className="mt-1 w-full rounded border px-3 py-2"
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
          value={judgeName}
          onChange={(e) => setJudgeName(e.target.value)}
        />
      </label>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={submitting}
          className="rounded bg-purple px-4 py-2 font-medium text-white disabled:opacity-50"
        >
          {submitting ? "Sparar…" : "Spara"}
        </button>
        <button type="button" onClick={onCancel} className="rounded px-4 py-2 font-medium text-gray-600">
          Avbryt
        </button>
      </div>
    </form>
  );
}