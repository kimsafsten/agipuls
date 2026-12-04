"use client";

import { useState } from "react";

export type CompetitionFormValues = {
  name: string;
  location: string;
  date: string;
  contactEmail: string;
};

export type CompetitionDto = CompetitionFormValues & { id: string };

const emptyValues: CompetitionFormValues = { name: "", location: "", date: "", contactEmail: "" };

export default function CompetitionForm({
  initialValues = emptyValues,
  onSubmit,
  submitLabel,
}: {
  initialValues?: CompetitionFormValues;
  onSubmit: (values: CompetitionFormValues) => Promise<void>;
  submitLabel: string;
}) {
  const [values, setValues] = useState(initialValues);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function set<K extends keyof CompetitionFormValues>(key: K, value: string) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!values.name.trim() || !values.location.trim() || !values.contactEmail.trim() || !values.date) {
      setError("Name, location, date and contact email are all required.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmit(values);
    } catch {
      setError("Could not save the competition. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-md space-y-4">
      <label className="block">
        <span className="block text-sm font-medium">Name</span>
        <input
          className="mt-1 w-full rounded border px-3 py-2"
          value={values.name}
          onChange={(e) => set("name", e.target.value)}
        />
      </label>

      <label className="block">
        <span className="block text-sm font-medium">Location</span>
        <input
          className="mt-1 w-full rounded border px-3 py-2"
          value={values.location}
          onChange={(e) => set("location", e.target.value)}
        />
      </label>

      <label className="block">
        <span className="block text-sm font-medium">Date</span>
        <input
          type="date"
          className="mt-1 w-full rounded border px-3 py-2"
          value={values.date}
          onChange={(e) => set("date", e.target.value)}
        />
      </label>

      <label className="block">
        <span className="block text-sm font-medium">Contact email</span>
        <input
          type="email"
          className="mt-1 w-full rounded border px-3 py-2"
          value={values.contactEmail}
          onChange={(e) => set("contactEmail", e.target.value)}
        />
      </label>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        type="submit"
        disabled={submitting}
        className="rounded bg-purple px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {submitting ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}
