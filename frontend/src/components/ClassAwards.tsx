import { useEffect, useRef, useState } from "react";
import AwardSettingsFields, { awardsFrom, type AwardChoices } from "@/components/AwardSettingsFields";
import { ApiError, apiFetch } from "@/lib/api";
import { COMPACT_BUTTON_CLASS, TEXT_BUTTON_CLASS } from "@/lib/buttonStyles";
import { choiceFrom, describeAward, hasSpreadableChange, sameAward, spreadQuestion, type AwardsDto } from "@/lib/awards";
import { CLASS_STATUS } from "@/lib/classEnums";

// Who gets a prize and a rosette once the start list is published: what it is, and a way to change it.
// levelName is the class's level as shown to people, for the question of copying to the same level.
export default function ClassAwards({
  classId,
  status,
  levelName,
  awards,
  onSaved,
}: {
  classId: string;
  status: number;
  levelName: string;
  awards: AwardsDto;
  // spreadToClasses: how many other classes were given the rule(s) too.
  onSaved: (awards: AwardsDto, spreadToClasses: number) => void;
}) {
  const [choices, setChoices] = useState<AwardChoices | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [spreadNote, setSpreadNote] = useState<string | null>(null);
  const finished = status === CLASS_STATUS.Finished;
  const nothingSet = awards.prize.rule === null && awards.rosette.rule === null;
  const edited = choices && awardsFrom(choices);
  const editing = choices !== null;
  const formRef = useRef<HTMLDivElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);

  // The form and the button that opens it replace each other, so focus is moved along.
  useEffect(() => {
    if (editing) {
      wasEditing.current = true;
      formRef.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
    } else if (wasEditing.current) {
      wasEditing.current = false;
      editButtonRef.current?.focus();
    }
  }, [editing]);

  async function handleSave() {
    if (!edited) return;
    // The result list of a finished class follows these settings, so a change must not go unseen.
    const replaces =
      (awards.prize.rule !== null && !sameAward(awards.prize, edited.prize)) ||
      (awards.rosette.rule !== null && !sameAward(awards.rosette, edited.rosette));
    if (finished && replaces && !confirm("Klassen är avslutad. Ändringen kan ändra vilka som får pris eller rosett på resultatlistan. Ändra ändå?")) {
      return;
    }

    const applyToSameLevel = hasSpreadableChange(awards, edited) && confirm(spreadQuestion(levelName));

    setSaving(true);
    setError(null);
    setSpreadNote(null);
    try {
      const saved = await apiFetch<{ spreadToClasses: number }>(`/api/classes/${classId}/awards`, {
        method: "PUT",
        body: JSON.stringify({ ...edited, acknowledgeFinished: finished, applyToSameLevel }),
      });
      const spread = saved?.spreadToClasses ?? 0;
      if (spread > 0) {
        setSpreadNote(spread === 1 ? "Gäller nu även 1 annan klass." : `Gäller nu även ${spread} andra klasser.`);
      }
      onSaved(edited, spread);
      setChoices(null);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 409
          ? "Klassen har ändrats under tiden, till exempel avslutats. Ladda om sidan och försök igen."
          : "Kunde inte spara priser och rosetter. Försök igen.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-2 text-sm">
      {choices ? (
        <div ref={formRef} className="space-y-2">
          <AwardSettingsFields value={choices} onChange={setChoices} disabled={saving} />
          <div className="flex gap-3">
            <button
              onClick={handleSave}
              disabled={!edited || saving}
              className={`${COMPACT_BUTTON_CLASS} bg-navy text-white`}
            >
              Spara
            </button>
            <button onClick={() => setChoices(null)} disabled={saving} className={`${COMPACT_BUTTON_CLASS} border`}>
              Avbryt
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>Rosett: {describeAward(awards.rosette)}</span>
          <span>Pris: {describeAward(awards.prize)}</span>
          <button
            ref={editButtonRef}
            onClick={() => setChoices({ prize: choiceFrom(awards.prize), rosette: choiceFrom(awards.rosette) })}
            className={`${TEXT_BUTTON_CLASS} -ml-2`}
          >
            {nothingSet ? "Ange priser och rosetter" : "Ändra priser och rosetter"}
          </button>
        </div>
      )}
      {spreadNote && <p className="mt-1 text-gray-600">{spreadNote}</p>}
      {error && (
        <p role="alert" className="mt-1 text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
