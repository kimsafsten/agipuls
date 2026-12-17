import { ApiError } from "@/lib/api";
import type { AwardSettingDto } from "@/lib/awards";

// The types mirror the records in PublicController.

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
  // False once every class is finished or the competition is over: then nothing more can show up.
  resultsMayChange: boolean;
};

export type PublicEntryClassDto = PublicClassDto & { entryCount: number };

export type PublicCompetitionEntryClassesDto = {
  competition: PublicCompetitionDto;
  classes: PublicEntryClassDto[];
};

export type PublicStartListEntryDto = {
  entryId: string;
  startNumber: number | null; // null until the start list is published
  dogName: string;
  dogBreed: string;
  handlerName: string;
  isStruck: boolean;
};

export type PublicStartListDto = {
  classInfo: {
    type: number;
    level: number;
    customLevelName: string;
    sizeCategory: number;
    judgeName: string;
    status: number;
    competitionId: string;
    competitionName: string;
  };
  startListPublished: boolean;
  entries: PublicStartListEntryDto[];
};

// A 404 will not fix itself, so SWR should not keep asking. Other errors are retried.
export const publicSwrOptions = {
  shouldRetryOnError: (error: unknown) => !(error instanceof ApiError && error.status === 404),
};

// How often the public pages ask for fresh data while results can still change.
export const RESULTS_POLL_INTERVAL_MS = 15_000;

export const SCORE_STATE = { Ranked: 0, Disqualified: 1 } as const;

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
  // Only true once the class is finished.
  hasPrize: boolean;
  hasRosette: boolean;
};

// A dog that has not run yet: only what a spectator needs to recognise it.
export type PublicUpNextEntryDto = {
  entryId: string;
  startNumber: number | null;
  dogName: string;
  handlerName: string;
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
    // True while the class is running; false once it is finished, or if it was left running on an old competition.
    resultsMayChange: boolean;
    prize: AwardSettingDto;
    rosette: AwardSettingDto;
  };
  entries: PublicResultEntryDto[];
  // Only while the class is running: the next dogs in running order, and the last dog with a
  // finished run (one of the entries). Empty/null otherwise.
  upNext: PublicUpNextEntryDto[];
  latestEntryId: string | null;
};
