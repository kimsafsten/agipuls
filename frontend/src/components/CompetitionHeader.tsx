"use client";

import { useId, useRef, useState } from "react";
import CompetitionForm, { CompetitionDto, CompetitionFormValues } from "@/components/CompetitionForm";
import FormattedDate from "@/components/FormattedDate";

// The competition's name and details, with the edit form folded away until it is asked for,
// so that the classes below get the room.
export default function CompetitionHeader({
  competition,
  onSave,
}: {
  competition: CompetitionDto;
  onSave: (values: CompetitionFormValues) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const formId = useId();

  async function handleSubmit(values: CompetitionFormValues) {
    await onSave(values);
    setEditing(false);
    setSaved(true);
    // The form, and the button that was focused in it, is gone: keep the focus on the page.
    toggleRef.current?.focus();
  }

  return (
    <header className="mb-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl font-extrabold text-navy">{competition.name}</h1>
          <p className="mt-1 text-sm text-gray-600">
            <FormattedDate iso={competition.date} /> · {competition.location} · {competition.contactEmail}
          </p>
        </div>
        <button
          ref={toggleRef}
          type="button"
          onClick={() => {
            setEditing((v) => !v);
            setSaved(false);
          }}
          aria-expanded={editing}
          aria-controls={editing ? formId : undefined}
          className="rounded bg-purple px-4 py-2 font-medium text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple"
        >
          Redigera tävling
        </button>
      </div>

      {/* Always in the page, so that screen readers pick up the text when it appears. */}
      <p role="status" className="mt-2 text-sm text-green-800">
        {saved ? "Tävlingen är sparad." : ""}
      </p>

      {editing && (
        <div id={formId} className="mt-4">
          <CompetitionForm
            initialValues={{
              name: competition.name,
              location: competition.location,
              date: competition.date,
              contactEmail: competition.contactEmail,
            }}
            onSubmit={handleSubmit}
            submitLabel="Spara"
          />
        </div>
      )}
    </header>
  );
}
