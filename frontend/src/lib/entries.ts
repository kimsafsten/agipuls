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

// Every word of the query has to be found in the dog, the handler, the email or the class,
// whatever the letter case. Plain lower-casing, so that å, ä and ö stay different from a and o.
// The class text is passed in, since it is built by a component.
export function filterEntries(
  entries: EntryDto[],
  query: string,
  classText: (entry: EntryDto) => string,
): EntryDto[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return entries;

  return entries.filter((entry) => {
    const text = [entry.dogName, entry.handlerName, entry.handlerEmail, classText(entry)].join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
