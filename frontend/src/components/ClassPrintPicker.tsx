import { classLabel } from "@/components/AddEntryForm";
import { CLASS_STATUS } from "@/lib/classEnums";
import type { CompetitionStartListDto } from "@/lib/startList";

// Which classes the start lists and secretary lists are printed for. Finished classes are only
// there to be ticked: their lists are not needed any more, so they start unchecked (see isChosen).
export const isChosen = (list: CompetitionStartListDto, choice: Record<string, boolean>) =>
  choice[list.classId] ?? list.classInfo.status !== CLASS_STATUS.Finished;

export default function ClassPrintPicker({
  classes,
  choice,
  onChange,
  onChangeAll,
}: {
  classes: CompetitionStartListDto[];
  choice: Record<string, boolean>;
  onChange: (classId: string, chosen: boolean) => void;
  onChangeAll: (chosen: boolean) => void;
}) {
  const allButton = "inline-flex min-h-11 items-center text-sm text-purple underline hover:no-underline";

  return (
    <fieldset className="space-y-1">
      <legend className="font-medium">Vilka klasser ska skrivas ut?</legend>
      <div className="flex gap-x-4">
        <button type="button" onClick={() => onChangeAll(true)} className={allButton}>
          Markera alla
        </button>
        <button type="button" onClick={() => onChangeAll(false)} className={allButton}>
          Avmarkera alla
        </button>
      </div>
      {classes.map((list) => (
        <div key={list.classId} className="flex flex-wrap items-center gap-x-4">
          <label className="flex min-h-11 min-w-48 items-center gap-2">
            <input
              type="checkbox"
              checked={isChosen(list, choice)}
              onChange={(e) => onChange(list.classId, e.target.checked)}
            />
            {classLabel({ id: list.classId, ...list.classInfo })}
          </label>
          {list.classInfo.status === CLASS_STATUS.Finished && <span className="text-sm text-gray-700">Avslutad</span>}
        </div>
      ))}
    </fieldset>
  );
}
