import { classLabel } from "@/components/AddEntryForm";
import type { CompetitionStartListDto } from "@/lib/startList";

// The counts are kept as typed; they are only used once both are whole numbers.
export type ResultChoice = { selected: boolean; prizes: string; rosettes: string };

const EMPTY_CHOICE: ResultChoice = { selected: false, prizes: "", rosettes: "" };

export const hasCounts = ({ prizes, rosettes }: ResultChoice) => /^\d+$/.test(prizes) && /^\d+$/.test(rosettes);

const COUNT_FIELDS = [
  { key: "prizes", text: "Antal priser" },
  { key: "rosettes", text: "Antal rosetter" },
] as const;

export default function ResultPrintPicker({
  classes,
  choices,
  onChange,
}: {
  classes: CompetitionStartListDto[];
  choices: Record<string, ResultChoice>;
  onChange: (classId: string, choice: ResultChoice) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="font-medium">Vilka resultatlistor ska skrivas ut?</legend>
      {classes.map(({ classId, classInfo }) => {
        const label = classLabel({ id: classId, ...classInfo });
        const choice = choices[classId] ?? EMPTY_CHOICE;
        const change = (part: Partial<ResultChoice>) => onChange(classId, { ...choice, ...part });

        return (
          <div key={classId} className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <label className="flex min-h-11 min-w-48 items-center gap-2">
              <input type="checkbox" checked={choice.selected} onChange={(e) => change({ selected: e.target.checked })} />
              {label}
            </label>
            {choice.selected &&
              COUNT_FIELDS.map(({ key, text }) => (
                <label key={key} className="flex items-center gap-2">
                  {text}
                  <input
                    type="number"
                    min="0"
                    inputMode="numeric"
                    aria-label={`${text} ${label}`}
                    value={choice[key]}
                    onChange={(e) => change({ [key]: e.target.value })}
                    className="w-20 rounded border border-gray-400 px-2 py-1"
                  />
                </label>
              ))}
          </div>
        );
      })}
    </fieldset>
  );
}
