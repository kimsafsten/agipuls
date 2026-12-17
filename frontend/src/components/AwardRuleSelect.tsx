import { useId } from "react";
import { AWARD_MAX_COUNT, AWARD_RULE, canBeClearOnly, type AwardChoice } from "@/lib/awards";

const FIXED_OPTIONS = [
  { rule: AWARD_RULE.AllFinished, text: "Alla i mål" },
  { rule: AWARD_RULE.AllClear, text: "Alla felfria" },
  { rule: AWARD_RULE.Top3, text: "Topp 3" },
  { rule: AWARD_RULE.BestPercent15, text: "15 % bästa" },
];

// One setting: who gets a prize, or who gets a rosette. Declining ("Avböj") leaves it open to be set later.
export default function AwardRuleSelect({
  legend,
  countLabel,
  value,
  onChange,
  disabled = false,
}: {
  legend: string;
  countLabel: string;
  value: AwardChoice;
  onChange: (choice: AwardChoice) => void;
  disabled?: boolean;
}) {
  const name = useId();
  const choose = (rule: number | null) => onChange({ ...value, rule, clearOnly: canBeClearOnly(rule) && value.clearOnly });
  const radio = (rule: number | null, text: string) => (
    <label className="flex min-h-11 items-center gap-2">
      <input type="radio" name={name} checked={value.rule === rule} disabled={disabled} onChange={() => choose(rule)} />
      {text}
    </label>
  );

  return (
    <fieldset className="space-y-1">
      <legend className="font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-x-6 gap-y-1">
        {FIXED_OPTIONS.map(({ rule, text }) => (
          <div key={rule}>{radio(rule, text)}</div>
        ))}
        <div className="flex items-center gap-2">
          {radio(AWARD_RULE.Count, "Antal:")}
          <input
            type="number"
            min="0"
            max={AWARD_MAX_COUNT}
            inputMode="numeric"
            aria-label={countLabel}
            value={value.count}
            disabled={disabled || value.rule !== AWARD_RULE.Count}
            onChange={(e) => onChange({ ...value, count: e.target.value })}
            className="w-20 rounded border border-gray-400 px-2 py-1 disabled:opacity-40"
          />
        </div>
        {radio(null, "Avböj – ange senare")}
      </div>
      {canBeClearOnly(value.rule) && (
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            checked={value.clearOnly}
            disabled={disabled}
            onChange={(e) => onChange({ ...value, clearOnly: e.target.checked })}
          />
          Bara felfria
        </label>
      )}
    </fieldset>
  );
}
