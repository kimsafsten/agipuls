import { describe, expect, it } from "vitest";
import { formatSeconds, parseDecimal } from "./parseDecimal";

describe("formatSeconds", () => {
  it.each([
    [32.45, "32,45"],
    [32.5, "32,50"],
    [7, "7,00"],
  ])("formats %d as %j", (value, expected) => {
    expect(formatSeconds(value)).toBe(expected);
  });
});

describe("parseDecimal", () => {
  it.each([
    ["32", 32],
    ["32.5", 32.5],
    ["32,45", 32.45],
    [" 7 ", 7],
    ["0,01", 0.01],
  ])("parses %j as %d", (input, expected) => {
    expect(parseDecimal(input)).toBe(expected);
  });

  it.each(["", "abc", "0", "0,00", "-1", "1,234", "1,", ",5", "1 000", "1,2,3"])(
    "returns null for %j",
    (input) => {
      expect(parseDecimal(input)).toBeNull();
    },
  );
});
