export type ClassInfoDto = {
  type: number;
  level: number;
  customLevelName: string;
  sizeCategory: number;
  judgeName: string;
  status: number;
  competitionId: string;
  competitionName: string;
};

export type StartListEntryDto = {
  entryId: string;
  startNumber: number | null;
  dogName: string;
  dogBreed: string;
  handlerName: string;
  isStruck: boolean;
};

export type StartListDto = {
  classInfo: ClassInfoDto;
  entries: StartListEntryDto[];
};

export type CompetitionStartListDto = StartListDto & { classId: string };
