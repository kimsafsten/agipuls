export type EntryDto = {
  id: string;
  classId: string;
  classType: number;
  classLevel: number;
  classCustomLevelName: string;
  classSizeCategory: number;
  classStatus: number;
  dogId: string;
  dogName: string;
  dogBreed: string;
  dateOfBirth: string;
  handlerName: string;
  handlerEmail: string;
  startNumber: number | null;
  isStruck: boolean;
};

export function entryClass(entry: EntryDto) {
  return {
    id: entry.classId,
    type: entry.classType,
    level: entry.classLevel,
    customLevelName: entry.classCustomLevelName,
    sizeCategory: entry.classSizeCategory,
  };
}

function normalize(text: string): string {
  return text.normalize("NFC").toLowerCase();
}

// Every word of the query has to be found in the dog, the handler, the email or the class,
// whatever the letter case. Plain lower-casing, so that å, ä and ö stay different from a and o.
// Normalized first, so that an å written as a and a ring above matches the single character å.
// The class text is passed in, since it is built by a component.
export function filterEntries(
  entries: EntryDto[],
  query: string,
  classText: (entry: EntryDto) => string,
): EntryDto[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return entries;

  return entries.filter((entry) => {
    const text = normalize([entry.dogName, entry.handlerName, entry.handlerEmail, classText(entry)].join(" "));
    return words.every((word) => text.includes(word));
  });
}
