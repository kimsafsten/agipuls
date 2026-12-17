import AwardRuleSelect from "@/components/AwardRuleSelect";
import { settingFrom, UNSET_CHOICE, type AwardChoice, type AwardsDto } from "@/lib/awards";

export type AwardChoices = { prize: AwardChoice; rosette: AwardChoice };

export const UNSET_CHOICES: AwardChoices = { prize: UNSET_CHOICE, rosette: UNSET_CHOICE };

// Null while a choice isn't complete, i.e. a count that isn't a whole number yet.
export function awardsFrom({ prize, rosette }: AwardChoices): AwardsDto | null {
  const prizeSetting = settingFrom(prize);
  const rosetteSetting = settingFrom(rosette);
  return prizeSetting && rosetteSetting ? { prize: prizeSetting, rosette: rosetteSetting } : null;
}

export default function AwardSettingsFields({
  value,
  onChange,
  disabled = false,
}: {
  value: AwardChoices;
  onChange: (choices: AwardChoices) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-2">
      <AwardRuleSelect
        legend="Rosett"
        countLabel="Antal rosetter"
        value={value.rosette}
        onChange={(rosette) => onChange({ ...value, rosette })}
        disabled={disabled}
      />
      <AwardRuleSelect
        legend="Pris"
        countLabel="Antal priser"
        value={value.prize}
        onChange={(prize) => onChange({ ...value, prize })}
        disabled={disabled}
      />
    </div>
  );
}
