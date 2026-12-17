import { describe, expect, it } from "vitest";
import { AWARD_RULE, choiceFrom, describeAward, hasSpreadableChange, sameAward, settingFrom, spreadQuestion, UNSET_AWARD } from "./awards";

describe("describeAward", () => {
  it.each([
    [{ rule: null, count: null, clearOnly: false }, "Ej angivet"],
    [{ rule: AWARD_RULE.AllFinished, count: null, clearOnly: false }, "Alla i mål"],
    [{ rule: AWARD_RULE.AllClear, count: null, clearOnly: false }, "Alla felfria"],
    [{ rule: AWARD_RULE.Top3, count: null, clearOnly: false }, "Topp 3"],
    [{ rule: AWARD_RULE.BestPercent15, count: null, clearOnly: true }, "15 % bästa, bara felfria"],
    [{ rule: AWARD_RULE.Count, count: 0, clearOnly: false }, "Antal: 0"],
    [{ rule: AWARD_RULE.Count, count: 6, clearOnly: true }, "Antal: 6, bara felfria"],
  ])("describes %j as %s", (setting, text) => {
    expect(describeAward(setting)).toBe(text);
  });
});

describe("settingFrom", () => {
  it("needs a whole number for a count", () => {
    for (const count of ["", "-1", "2,5", "abc", "1001", "99999999999"]) {
      expect(settingFrom({ rule: AWARD_RULE.Count, count, clearOnly: false })).toBeNull();
    }
    expect(settingFrom({ rule: AWARD_RULE.Count, count: "0", clearOnly: true })).toEqual({
      rule: AWARD_RULE.Count,
      count: 0,
      clearOnly: true,
    });
  });

  it("accepts the highest count the backend does", () => {
    expect(settingFrom({ rule: AWARD_RULE.Count, count: "1000", clearOnly: false })?.count).toBe(1000);
  });

  it("sends no count and no clear-only where they don't apply", () => {
    expect(settingFrom({ rule: AWARD_RULE.AllFinished, count: "7", clearOnly: true })).toEqual({
      rule: AWARD_RULE.AllFinished,
      count: null,
      clearOnly: false,
    });
    expect(settingFrom({ rule: null, count: "", clearOnly: true })).toEqual(UNSET_AWARD);
  });

  it("round-trips a saved setting through the form", () => {
    const saved = { rule: AWARD_RULE.Count, count: 12, clearOnly: true };

    expect(settingFrom(choiceFrom(saved))).toEqual(saved);
  });
});

describe("sameAward", () => {
  it("compares every part", () => {
    const top3 = { rule: AWARD_RULE.Top3, count: null, clearOnly: false };

    expect(sameAward(top3, { ...top3 })).toBe(true);
    expect(sameAward(top3, { ...top3, clearOnly: true })).toBe(false);
    expect(sameAward(top3, UNSET_AWARD)).toBe(false);
  });
});

describe("hasSpreadableChange", () => {
  const top3 = { rule: AWARD_RULE.Top3, count: null, clearOnly: false };
  const count = { rule: AWARD_RULE.Count, count: 5, clearOnly: false };
  const none = { prize: UNSET_AWARD, rosette: UNSET_AWARD };

  it("is true when a rule that can be copied is new for the class", () => {
    expect(hasSpreadableChange(none, { prize: top3, rosette: UNSET_AWARD })).toBe(true);
    expect(hasSpreadableChange(none, { prize: UNSET_AWARD, rosette: top3 })).toBe(true);
    expect(hasSpreadableChange({ prize: count, rosette: UNSET_AWARD }, { prize: top3, rosette: UNSET_AWARD })).toBe(true);
  });

  it("is false for declining and for a count, which belongs to one class", () => {
    expect(hasSpreadableChange(none, none)).toBe(false);
    expect(hasSpreadableChange(none, { prize: count, rosette: UNSET_AWARD })).toBe(false);
    expect(hasSpreadableChange({ prize: top3, rosette: top3 }, none)).toBe(false);
  });

  it("is false when the class already has the rule", () => {
    expect(hasSpreadableChange({ prize: top3, rosette: UNSET_AWARD }, { prize: top3, rosette: count })).toBe(false);
  });
});

describe("spreadQuestion", () => {
  it("names the level", () => {
    expect(spreadQuestion("Blåbär")).toContain("alla andra Blåbär-klasser");
  });
});
