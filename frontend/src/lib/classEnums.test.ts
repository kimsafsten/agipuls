import { describe, expect, it } from "vitest";
import { classGroupLabel } from "./classEnums";

describe("classGroupLabel", () => {
  it("writes level and then type, e.g. 'Blåbär A'", () => {
    expect(classGroupLabel(0, 0, "")).toBe("Blåbär A");
    expect(classGroupLabel(1, 1, "")).toBe("Hoppklass B");
  });

  it("uses the custom level name for the Annat level", () => {
    expect(classGroupLabel(2, 4, "Veteran")).toBe("Veteran C");
  });
});
