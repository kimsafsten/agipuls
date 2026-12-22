import { describe, expect, it } from "vitest";
import { countLabel } from "./countLabel";

describe("countLabel", () => {
  it.each([
    [0, "0 anmälda"],
    [1, "1 anmäld"],
    [2, "2 anmälda"],
  ])("writes %i as %s", (count, expected) => {
    expect(countLabel(count, "anmäld", "anmälda")).toBe(expected);
  });
});
