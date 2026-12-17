// Mirrors AwardRule and AwardSetting in the backend.
export const AWARD_RULE = { AllFinished: 0, AllClear: 1, Top3: 2, BestPercent15: 3, Count: 4 } as const;

// The highest count the backend accepts (AwardSetting.MaxCount); no class has more dogs than this.
export const AWARD_MAX_COUNT = 1000;

// rule is null while nobody has said who gets it (the admin declined). count is only set for Count.
export type AwardSettingDto = { rule: number | null; count: number | null; clearOnly: boolean };

export const UNSET_AWARD: AwardSettingDto = { rule: null, count: null, clearOnly: false };

// What the admin has picked in the form. The count is kept as typed, and only used once it is a whole
// number from 0 to AWARD_MAX_COUNT.
export type AwardChoice = { rule: number | null; count: string; clearOnly: boolean };

export const UNSET_CHOICE: AwardChoice = { rule: null, count: "", clearOnly: false };

export type AwardsDto = { prize: AwardSettingDto; rosette: AwardSettingDto };

// The rules that go by placement, and so can be limited to clear runs.
export const canBeClearOnly = (rule: number | null) =>
  rule === AWARD_RULE.Top3 || rule === AWARD_RULE.BestPercent15 || rule === AWARD_RULE.Count;

export const choiceFrom = ({ rule, count, clearOnly }: AwardSettingDto): AwardChoice => ({
  rule,
  count: count === null ? "" : String(count),
  clearOnly,
});

// Null while the choice isn't complete: a count has to be a whole number, not above AWARD_MAX_COUNT.
export function settingFrom({ rule, count, clearOnly }: AwardChoice): AwardSettingDto | null {
  if (rule === AWARD_RULE.Count) {
    return /^\d{1,4}$/.test(count) && Number(count) <= AWARD_MAX_COUNT ? { rule, count: Number(count), clearOnly } : null;
  }
  return { rule, count: null, clearOnly: canBeClearOnly(rule) && clearOnly };
}

const RULE_TEXT: Record<number, string> = {
  [AWARD_RULE.AllFinished]: "Alla i mål",
  [AWARD_RULE.AllClear]: "Alla felfria",
  [AWARD_RULE.Top3]: "Topp 3",
  [AWARD_RULE.BestPercent15]: "15 % bästa",
};

export function describeAward({ rule, count, clearOnly }: AwardSettingDto): string {
  if (rule === null) return "Ej angivet";
  const text = rule === AWARD_RULE.Count ? `Antal: ${count}` : RULE_TEXT[rule];
  return clearOnly ? `${text}, bara felfria` : text;
}

export const sameAward = (a: AwardSettingDto, b: AwardSettingDto) =>
  a.rule === b.rule && a.count === b.count && a.clearOnly === b.clearOnly;

// A rule that holds for any class can be copied to the other classes of the level. Declining says
// nothing, and a count belongs to the one class it was set for.
const canSpread = ({ rule }: AwardSettingDto) => rule !== null && rule !== AWARD_RULE.Count;

// Whether to ask about copying to the other classes of the level: when saving gives this class a
// rule that can be copied and that it didn't have. Mirrors AwardSetting.ToSpread in the backend.
export const hasSpreadableChange = (saved: AwardsDto, next: AwardsDto) =>
  (canSpread(next.prize) && !sameAward(saved.prize, next.prize)) ||
  (canSpread(next.rosette) && !sameAward(saved.rosette, next.rosette));

export const spreadQuestion = (level: string) =>
  `Ska samma regel gälla för alla andra ${level}-klasser i tävlingen? Klasser som redan har en annan regel får den ersatt. Avslutade klasser ändras inte.`;
