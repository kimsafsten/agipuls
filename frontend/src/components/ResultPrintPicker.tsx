import { classLabel } from "@/components/AddEntryForm";
import { describeAward } from "@/lib/awards";
import type { CompetitionStartListDto } from "@/lib/startList";

export default function ResultPrintPicker({
  classes,
  picked,
  onChange,
}: {
  classes: CompetitionStartListDto[];
  picked: Record<string, boolean>;
  onChange: (classId: string, picked: boolean) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="font-medium">Vilka resultatlistor ska skrivas ut?</legend>
      {classes.map(({ classId, classInfo }) => {
        const { prize, rosette } = classInfo;
        const unset = prize.rule === null && rosette.rule === null;

        return (
          <div key={classId} className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <label className="flex min-h-11 min-w-48 items-center gap-2">
              <input type="checkbox" checked={picked[classId] ?? false} onChange={(e) => onChange(classId, e.target.checked)} />
              {classLabel({ id: classId, ...classInfo })}
            </label>
            <span className="text-sm text-gray-700">
              Rosett: {describeAward(rosette)} · Pris: {describeAward(prize)}
            </span>
            {unset && (
              <span className="text-sm text-gray-700">
                Ange dem under klassen om listan ska visa vilka som får pris och rosett.
              </span>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}
