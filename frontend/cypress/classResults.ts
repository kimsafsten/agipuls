import type { ClassResultsDto, ResultDto } from "../src/lib/secretary";

// A started class with two dogs, shared by the specs that stub the backend.
export const emptyResult: ResultDto = {
  refusals: 0,
  courseFaults: 0,
  timeSeconds: null,
  isDisqualified: false,
  isCompleted: false,
  attendanceStatus: 0,
  rowVersion: "v1",
};

export function classResults(first: ResultDto, firstName = "Buster"): ClassResultsDto {
  return {
    classInfo: {
      type: 0,
      level: 0,
      customLevelName: "",
      sizeCategory: 2,
      judgeName: "",
      status: 2, // started
      courseLength: 120,
      referenceTime: 35.5,
      competitionId: "comp-1",
      competitionName: "Club Championship",
      refusalCounts: true,
      maxRefusalsBeforeDQ: 3,
      allowNoTimeResults: false,
      usesReferenceTime: true,
      referenceTimeConfirmed: true,
      referenceTimeDue: false,
    },
    entries: [
      {
        entryId: "e1",
        startNumber: 1,
        dogName: firstName,
        dogBreed: "",
        handlerName: "Erik Eriksson",
        result: first,
        score: null,
        isStruck: false,
      },
      {
        entryId: "e2",
        startNumber: 2,
        dogName: "Rex",
        dogBreed: "Border Collie",
        handlerName: "Anna Andersson",
        result: { ...emptyResult },
        score: null,
        isStruck: false,
      },
    ],
  };
}
