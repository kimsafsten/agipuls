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
  isCompleted: boolean; // the run is finished and may be ranked
  attendanceStatus: number; // 0 = Present, 1 = NotArrived
  rowVersion: string;
};

// Calculated by the backend from the class's rule set on every read.
export type ScoreDto = {
  courseFaultPoints: number;
  timeFaults: number;
  totalFaults: number;
  placement: number | null; // only set for ranked (completed, not disqualified) entries
  state: number;
};

export type ResultEntryDto = {
  entryId: string;
  startNumber: number | null;
  dogName: string;
  dogBreed: string;
  handlerName: string;
  result: ResultDto | null; // null until the class has been started
  score: ScoreDto | null;
  isStruck: boolean;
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
  usesReferenceTime: boolean;
  referenceTimeConfirmed: boolean;
  referenceTimeDue: boolean;
};

export type ClassResultsDto = { classInfo: ResultClassInfoDto; entries: ResultEntryDto[] };
