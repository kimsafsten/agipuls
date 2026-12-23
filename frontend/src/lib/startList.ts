import type { AwardSettingDto } from "@/lib/awards";

export type ClassInfoDto = {
  type: number;
  level: number;
  customLevelName: string;
  sizeCategory: number;
  judgeName: string;
  status: number;
  competitionId: string;
  competitionName: string;
  competitionDate: string;
  courseLength: number | null;
  referenceTime: number | null;
  referenceTimeConfirmed: boolean;
  prize: AwardSettingDto;
  rosette: AwardSettingDto;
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
