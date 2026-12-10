// Mirrors the records in PublicController.

export type PublicCompetitionDto = {
  id: string;
  name: string;
  location: string;
  date: string;
  contactEmail: string;
};

export type PublicClassDto = {
  id: string;
  type: number;
  level: number;
  customLevelName: string;
  sizeCategory: number;
  judgeName: string;
  status: number;
};

export type PublicCompetitionDetailsDto = {
  competition: PublicCompetitionDto;
  classes: PublicClassDto[];
};

export const SCORE_STATE = { Ranked: 0, Disqualified: 1, Unscored: 2 } as const;

export type PublicResultEntryDto = {
  entryId: string;
  startNumber: number | null;
  dogName: string;
  dogBreed: string;
  handlerName: string;
  state: number;
  placement: number | null; // time, faults and placement are only set for ranked runs
  timeSeconds: number | null;
  courseFaultPoints: number | null;
  timeFaults: number | null;
  totalFaults: number | null;
};

export type PublicClassResultsDto = {
  classInfo: {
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
    timeTaken: boolean; // false for rule sets such as Clear round
  };
  entries: PublicResultEntryDto[];
};
