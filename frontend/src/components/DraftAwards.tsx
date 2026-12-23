import { useState } from "react";
import AwardSettingsFields, { awardsFrom, type AwardChoices } from "@/components/AwardSettingsFields";
import { COMPACT_BUTTON_CLASS, TEXT_BUTTON_CLASS } from "@/lib/buttonStyles";
import { describeAward } from "@/lib/awards";
import { useFormFocus } from "@/lib/useFormFocus";

// The prize and rosette choices of a start list that isn't published yet, folded away like ClassAwards does it
// after publishing: one line with what is chosen, and a way to change it. Nothing is saved here: the choices
// are kept by the page around and go along when the start list is published.
export default function DraftAwards({
  choices,
  onChange,
  disabled = false,
}: {
  choices: AwardChoices;
  onChange: (choices: AwardChoices) => void;
  disabled?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const awards = awardsFrom(choices);
  // A choice that isn't complete (a count not filled in) can't be folded away, so it can't be missed.
  const open = editing || awards === null;
  const { formRef, editButtonRef } = useFormFocus(open);

  if (open) {
    return (
      <div ref={formRef} className="mt-3 space-y-2 text-sm">
        <AwardSettingsFields value={choices} onChange={onChange} disabled={disabled} />
        <button
          onClick={() => setEditing(false)}
          disabled={awards === null || disabled}
          className={`${COMPACT_BUTTON_CLASS} border`}
        >
          Klar
        </button>
      </div>
    );
  }

  const nothingSet = awards.prize.rule === null && awards.rosette.rule === null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      <span>Rosett: {describeAward(awards.rosette)}</span>
      <span>Pris: {describeAward(awards.prize)}</span>
      <button
        ref={editButtonRef}
        onClick={() => setEditing(true)}
        disabled={disabled}
        className={`${TEXT_BUTTON_CLASS} -ml-2`}
      >
        {nothingSet ? "Ange priser och rosetter" : "Ändra priser och rosetter"}
      </button>
    </div>
  );
}
