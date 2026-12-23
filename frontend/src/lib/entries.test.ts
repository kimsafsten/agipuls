import { describe, expect, it } from "vitest";
import { EntryDto, filterEntries } from "./entries";

function entry(id: string, overrides: Partial<EntryDto>): EntryDto {
  return {
    id,
    classId: "c1",
    classType: 0,
    classLevel: 0,
    classCustomLevelName: "",
    classSizeCategory: 2,
    classStatus: 0,
    dogId: `dog-${id}`,
    dogName: "",
    dogBreed: "",
    dateOfBirth: "2022-06-05",
    handlerName: "",
    handlerEmail: "",
    startNumber: null,
    isStruck: false,
    ...overrides,
  };
}

const rex = entry("e1", { dogName: "Rex", handlerName: "Anna Andersson", handlerEmail: "anna@example.com" });
const bjorn = entry("e2", { dogName: "Björn", handlerName: "Erik Eriksson", handlerEmail: "erik@example.com" });
const anonymized = entry("e3", { dogName: "Saga", handlerName: "", handlerEmail: "" });
const all = [rex, bjorn, anonymized];

const classText = (e: EntryDto) => (e.id === "e2" ? "Hopp 2 L" : "Agility 1 M");

const ids = (list: EntryDto[]) => list.map((e) => e.id);

describe("filterEntries", () => {
  it("returns every entry for an empty or blank query", () => {
    expect(ids(filterEntries(all, "", classText))).toEqual(["e1", "e2", "e3"]);
    expect(ids(filterEntries(all, "   ", classText))).toEqual(["e1", "e2", "e3"]);
  });

  it("ignores the letter case", () => {
    expect(ids(filterEntries(all, "REX", classText))).toEqual(["e1"]);
  });

  it("matches the dog, the handler, the email and the class", () => {
    expect(ids(filterEntries(all, "rex", classText))).toEqual(["e1"]);
    expect(ids(filterEntries(all, "eriksson", classText))).toEqual(["e2"]);
    expect(ids(filterEntries(all, "erik@", classText))).toEqual(["e2"]);
    expect(ids(filterEntries(all, "hopp", classText))).toEqual(["e2"]);
  });

  it("needs every word to match, in any of the fields", () => {
    expect(ids(filterEntries(all, "anna agility", classText))).toEqual(["e1"]);
    expect(ids(filterEntries(all, "anna hopp", classText))).toEqual([]);
  });

  it("does not treat å, ä and ö as a and o", () => {
    expect(ids(filterEntries(all, "björn", classText))).toEqual(["e2"]);
    expect(ids(filterEntries(all, "bjorn", classText))).toEqual([]);
  });

  it("matches an ö written as o and a diaeresis against the single character, in either direction", () => {
    const decomposed = entry("e4", { dogName: "Bjo\u0308rn" });
    expect(ids(filterEntries([decomposed], "bj\u00f6rn", classText))).toEqual(["e4"]);
    expect(ids(filterEntries([bjorn], "bjo\u0308rn", classText))).toEqual(["e2"]);
    expect(ids(filterEntries([decomposed], "bjorn", classText))).toEqual([]);
  });

  it("finds an entry whose handler is anonymized by its dog", () => {
    expect(ids(filterEntries(all, "saga", classText))).toEqual(["e3"]);
  });

  it("returns nothing when no entry matches", () => {
    expect(filterEntries(all, "finns inte", classText)).toEqual([]);
  });
});
