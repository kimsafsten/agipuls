import { afterEach, describe, expect, it, vi } from "vitest";
import { formatDate, formatDateShort } from "@/lib/formatDate";

describe("formatDate", () => {
  it("writes the weekday, day, month and year out in Swedish", () => {
    expect(formatDate("2026-12-24")).toBe("torsdag 24 december 2026");
    expect(formatDate("2027-05-01")).toBe("lördag 1 maj 2027");
  });

  it("handles the turn of the year and a leap day", () => {
    expect(formatDate("2026-12-31")).toBe("torsdag 31 december 2026");
    expect(formatDate("2028-02-29")).toBe("tisdag 29 februari 2028");
  });

  describe("in another time zone", () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it("keeps the same day", () => {
      // A zone far behind UTC would show the day before if the date were read as local time.
      vi.stubEnv("TZ", "Pacific/Honolulu");
      expect(formatDate("2026-12-24")).toBe("torsdag 24 december 2026");
      expect(formatDateShort("2026-12-24")).toBe("Tors 24 dec -26");
    });
  });

  it("returns a value that is not a date as it is", () => {
    expect(formatDate("")).toBe("");
    expect(formatDate("snart")).toBe("snart");
    expect(formatDate("2026-13-45")).toBe("2026-13-45");
  });
});

describe("formatDateShort", () => {
  it("abbreviates the weekday and month and shortens the year", () => {
    expect(formatDateShort("2026-12-28")).toBe("Mån 28 dec -26");
    expect(formatDateShort("2027-05-01")).toBe("Lör 1 maj -27");
  });

  it("covers every weekday", () => {
    // 2026-12-21 is a Monday.
    const days = ["21", "22", "23", "24", "25", "26", "27"].map((d) => formatDateShort(`2026-12-${d}`).split(" ")[0]);
    expect(days).toEqual(["Mån", "Tis", "Ons", "Tors", "Fre", "Lör", "Sön"]);
  });

  it("keeps a leading zero in the year", () => {
    expect(formatDateShort("2105-03-04")).toBe("Ons 4 mar -05");
  });

  it("returns a value that is not a date as it is", () => {
    expect(formatDateShort("")).toBe("");
    expect(formatDateShort("2026-13-45")).toBe("2026-13-45");
  });
});
