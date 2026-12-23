import { describe, expect, it } from "vitest";
import { isChosen } from "@/components/ClassPrintPicker";
import { CLASS_STATUS } from "@/lib/classEnums";
import type { CompetitionStartListDto } from "@/lib/startList";

const listWithStatus = (status: number) =>
  ({ classId: "class-1", classInfo: { status }, entries: [] }) as unknown as CompetitionStartListDto;

describe("isChosen", () => {
  it.each([
    ["published", CLASS_STATUS.StartListPublished],
    ["started", CLASS_STATUS.Started],
  ])("chooses a %s class that is not mentioned in the choice", (_, status) => {
    expect(isChosen(listWithStatus(status), {})).toBe(true);
  });

  it("does not choose a finished class that is not mentioned in the choice", () => {
    expect(isChosen(listWithStatus(CLASS_STATUS.Finished), {})).toBe(false);
  });

  it("lets a choice that was made win over the default, both ways", () => {
    expect(isChosen(listWithStatus(CLASS_STATUS.Finished), { "class-1": true })).toBe(true);
    expect(isChosen(listWithStatus(CLASS_STATUS.Started), { "class-1": false })).toBe(false);
  });

  it("only looks at the choice for its own class", () => {
    expect(isChosen(listWithStatus(CLASS_STATUS.Finished), { "class-2": true })).toBe(false);
  });
});
