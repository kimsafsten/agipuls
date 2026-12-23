"use client";

import { useState } from "react";
import { EMAIL_PATTERN, INPUT_LIMITS } from "@/lib/inputLimits";

export type CompetitionFormValues = {
  name: string;
  location: string;
  date: string;
  contactEmail: string;
};

export type CompetitionDto = CompetitionFormValues & { id: string };

const emptyValues: CompetitionFormValues = { name: "", location: "", date: "", contactEmail: "" };

// Today's date in Sweden as yyyy-MM-dd, the format of a date input.
function todayInSweden() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm" }).format(new Date());
}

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
      setError("Namn, plats, datum och kontakt-e-post är obligatoriska.");
      return;
    }

    if (!EMAIL_PATTERN.test(values.contactEmail)) {
      setError("Kontakt-e-posten måste vara en giltig adress, till exempel namn@exempel.se.");
      return;
    }

    // The API refuses this too: names are anonymized some days after the date, so a mistyped year
    // must not get through. A competition that has been held keeps its date.
    if (values.date !== initialValues.date && values.date < todayInSweden()) {
      setError("Datumet har passerat. Välj i dag eller ett senare datum.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmit(values);
    } catch {
      setError("Kunde inte spara tävlingen. Försök igen.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-md space-y-4">
      <label className="block">
        <span className="block text-sm font-medium">Namn</span>
        <input
          className="mt-1 w-full rounded border px-3 py-2"
          maxLength={INPUT_LIMITS.competitionName}
          value={values.name}
          onChange={(e) => set("name", e.target.value)}
        />
      </label>

      <label className="block">
        <span className="block text-sm font-medium">Plats</span>
        <input
          className="mt-1 w-full rounded border px-3 py-2"
          maxLength={INPUT_LIMITS.location}
          value={values.location}
          onChange={(e) => set("location", e.target.value)}
        />
      </label>

      <label className="block">
        <span className="block text-sm font-medium">Datum</span>
        <input
          type="date"
          className="mt-1 w-full rounded border px-3 py-2"
          value={values.date}
          onChange={(e) => set("date", e.target.value)}
        />
      </label>

      <label className="block">
        <span className="block text-sm font-medium">Kontakt-e-post</span>
        <input
          type="email"
          className="mt-1 w-full rounded border px-3 py-2"
          maxLength={INPUT_LIMITS.email}
          value={values.contactEmail}
          onChange={(e) => set("contactEmail", e.target.value)}
        />
      </label>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <button
        type="submit"
        disabled={submitting}
        className="rounded bg-purple px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {submitting ? "Sparar…" : submitLabel}
      </button>
    </form>
  );
}
