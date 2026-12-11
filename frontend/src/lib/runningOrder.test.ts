import { describe, expect, it } from "vitest";
import { firstAllowedPosition } from "./runningOrder";

describe("firstAllowedPosition", () => {
  it("allows the first position when nobody has run", () => {
    expect(firstAllowedPosition([false, false, false], 2)).toBe(1);
  });

  it("puts an entry after the last one that has run", () => {
    // [done, done, open, open]: the entry at index 3 goes no further up than position 3.
    expect(firstAllowedPosition([true, true, false, false], 3)).toBe(3);
  });

  it("lets an entry that was skipped take the place of the last one that has run", () => {
    // [open, done, done, open]: the first entry goes after the two that have run, i.e. to
    // position 3 (the list becomes [done, done, first, last]), and the last entry to position 4.
    expect(firstAllowedPosition([false, true, true, false], 0)).toBe(3);
    expect(firstAllowedPosition([false, true, true, false], 3)).toBe(4);
  });
});
