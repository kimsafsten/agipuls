"use client";

import { useEffect, useId, useState } from "react";
import { RuleSetDto } from "@/components/ClassGroupForm";
import { ApiError } from "@/lib/api";
import { INPUT_LIMITS } from "@/lib/inputLimits";

export type EditClassGroupValues = {
  ruleSetId: string;
  judgeName: string;
  customLevelName: string | null;
};

export default function ClassGroupEditForm({
  ruleSets,
  initialValues,
  showCustomLevelName,
  ruleSetLocked,
  onSubmit,
  onCancel,
}: {
  ruleSets: RuleSetDto[];
  initialValues: EditClassGroupValues;
  showCustomLevelName: boolean;
  ruleSetLocked: boolean;
  onSubmit: (values: EditClassGroupValues) => Promise<void>;
  onCancel: () => void;
}) {
  const [ruleSetId, setRuleSetId] = useState(initialValues.ruleSetId);
  const [judgeName, setJudgeName] = useState(initialValues.judgeName);
  const [customLevelName, setCustomLevelName] = useState(initialValues.customLevelName ?? "");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // A choice made before the lock was known is dropped, so the form never sends a change it can't make.
  const selectedRuleSetId = ruleSetLocked ? initialValues.ruleSetId : ruleSetId;
  const lockedNoteId = useId();

  // When the form closes from the inside, focus goes back to the button that opened it.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    return () => {
      if (document.activeElement === document.body) opener?.focus();
    };
  }, []);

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
        ruleSetId: selectedRuleSetId,
        judgeName: judgeName.trim(),
        customLevelName: showCustomLevelName ? customLevelName.trim() : null,
      });
    } catch (err) {
      // A 409 can also mean a duplicate level name, so a renamed class gets the general message.
      const ruleSetRefused =
        err instanceof ApiError &&
        err.status === 409 &&
        selectedRuleSetId !== initialValues.ruleSetId &&
        (!showCustomLevelName || customLevelName.trim() === initialValues.customLevelName);
      setError(
        ruleSetRefused
          ? "Regelsetet kan inte ändras för en klass som har startat eller avslutats."
          : "Kunde inte spara klassen.",
      );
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
            maxLength={INPUT_LIMITS.customLevelName}
            value={customLevelName}
            onChange={(e) => setCustomLevelName(e.target.value)}
          />
        </label>
      )}

      <div>
        <label className="block">
          <span className="block text-sm font-medium">Regelset</span>
          <select
            className="mt-1 w-full rounded border px-3 py-2 disabled:opacity-50"
            value={selectedRuleSetId}
            onChange={(e) => setRuleSetId(e.target.value)}
            disabled={ruleSetLocked}
            aria-describedby={ruleSetLocked ? lockedNoteId : undefined}
          >
            {ruleSets.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        {ruleSetLocked && (
          <p id={lockedNoteId} className="mt-1 text-sm text-gray-600">
            Regelsetet kan inte ändras eftersom klassen har startat eller avslutats.
          </p>
        )}
      </div>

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