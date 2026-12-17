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
