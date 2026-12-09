export type ClassDto = {
  id: string;
  competitionId: string;
  type: number;
  level: number;
  customLevelName: string;
  sizeCategory: number;
  ruleSetId: string;
  judgeName: string;
  courseLength: number | null;
  referenceTime: number | null;
  status: number;
};

export type ResultDto = {
  refusals: number;
  courseFaults: number;
  timeSeconds: number | null;
  isDisqualified: boolean;
  attendanceStatus: number; // 0 = Present, 1 = NotArrived
  rowVersion: string;
};

export type ResultEntryDto = {
  entryId: string;
  startNumber: number | null;
  dogName: string;
  dogBreed: string;
  handlerName: string;
  result: ResultDto | null; // null until the class has been started
};

export type ResultClassInfoDto = {
  type: number;
  level: number;
  customLevelName: string;
  sizeCategory: number;
  judgeName: string;
  status: number;
  courseLength: number | null;
  referenceTime: number | null;
  competitionId: string;
  competitionName: string;
  refusalCounts: boolean;
  maxRefusalsBeforeDQ: number | null;
  allowNoTimeResults: boolean;
};

export type ClassResultsDto = { classInfo: ResultClassInfoDto; entries: ResultEntryDto[] };
