import type { ClassResultsDto, ResultDto } from "../../src/lib/secretary";

const QUESTION = "Det finns en tid som inte är sparad. Lämna sidan ändå?";

const emptyResult: ResultDto = {
  refusals: 0,
  courseFaults: 0,
  timeSeconds: null,
  isDisqualified: false,
  isCompleted: false,
  attendanceStatus: 0,
  rowVersion: "v1",
};

function classResults(first: ResultDto): ClassResultsDto {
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
        dogName: "Buster",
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

// Stands in for the backend. The class is served with the first dog's time once it has been saved.
function stubApi() {
  let first = emptyResult;

  // Registered first, so that the more specific routes below take precedence.
  cy.intercept("**/api/**", { statusCode: 404, body: "not stubbed" });
  cy.intercept("GET", "**/api/secretary/competitions", [
    { id: "comp-1", name: "Club Championship", location: "Uppsala", date: "2027-05-01", contactEmail: "" },
  ]);
  cy.intercept("GET", "**/api/secretary/competitions/comp-1/classes", [
    { ...classResults(first).classInfo, id: "class-1", ruleSetId: "rules-1" },
  ]);
  cy.intercept("GET", "**/api/classes/class-1/results", (req) => req.reply(classResults(first)));
  cy.intercept("PUT", "**/api/classes/class-1/lock", { statusCode: 204 });
  cy.intercept("DELETE", "**/api/classes/class-1/lock", { statusCode: 204 });
  cy.intercept("PUT", "**/api/entries/e1/result/time", (req) => {
    first = { ...emptyResult, timeSeconds: req.body.timeSeconds, isCompleted: true, rowVersion: "v2" };
    req.reply(first);
  }).as("saveTime");
}

// Signs in as a secretary and goes to the class the way a user does, so that the history has a page
// to go back to: the list of classes, then the class.
function openClass() {
  cy.visit("/secretary", {
    onBeforeLoad(win) {
      win.localStorage.setItem("agipuls.token", "test-token");
      win.localStorage.setItem("agipuls.role", "Secretary");
    },
  });
  cy.contains("button", "Club Championship").click();
  cy.get('a[href="/secretary/class-1"]').click();
  cy.location("pathname").should("eq", "/secretary/class-1");
}

function timeInput() {
  return cy.contains("label", "Tid (sekunder)").find("input");
}

// Answers every question the page asks, and keeps the questions.
function answerQuestions(answer: boolean) {
  const asked: string[] = [];
  cy.on("window:confirm", (message) => {
    asked.push(message);
    return answer;
  });
  return asked;
}

describe("the back button on the result screen", () => {
  beforeEach(() => {
    stubApi();
  });

  it("asks before leaving with a typed time, and keeps the time when declined", () => {
    const asked = answerQuestions(false);
    openClass();
    timeInput().type("31,5");

    cy.go("back");
    cy.wrap(asked).should("deep.equal", [QUESTION]);
    cy.location("pathname").should("eq", "/secretary/class-1");
    timeInput().should("have.value", "31,5");

    // Still guarded: it asks again on the next press.
    cy.go("back");
    cy.wrap(asked).should("have.length", 2);
    cy.location("pathname").should("eq", "/secretary/class-1");
    timeInput().should("have.value", "31,5");
  });

  it("leaves with a single press of back when confirmed", () => {
    const asked = answerQuestions(true);
    openClass();
    timeInput().type("31,5");

    cy.go("back");

    cy.location("pathname").should("eq", "/secretary");
    cy.wrap(asked).should("deep.equal", [QUESTION]);
  });

  it("does not ask once the time is saved, and one press leaves", () => {
    const asked = answerQuestions(false);
    openClass();
    timeInput().type("31,5");
    cy.contains("button", "Spara tid").click();
    cy.wait("@saveTime");
    cy.contains("31,50 s").should("exist"); // the saved time is shown, so nothing is unsaved

    cy.go("back");

    cy.location("pathname").should("eq", "/secretary");
    cy.wrap(asked).should("have.length", 0);
  });

  it("does not ask when nothing has been typed", () => {
    const asked = answerQuestions(false);
    openClass();
    cy.contains("Buster").should("exist");

    cy.go("back");

    cy.location("pathname").should("eq", "/secretary");
    cy.wrap(asked).should("have.length", 0);
  });

  it("does not show the page twice when coming back after leaving through a link", () => {
    answerQuestions(true);
    openClass();
    timeInput().type("31,5");
    cy.contains("a", "Välj klass").click();
    cy.location("pathname").should("eq", "/secretary");

    // Back lands on the entry the guard left behind, which steps on to the page's own entry.
    cy.go("back");
    cy.location("pathname").should("eq", "/secretary/class-1");
    cy.window().its("history.state").should("not.have.property", "agipulsBackGuard");

    cy.go("back");
    cy.location("pathname").should("eq", "/secretary");
  });
});
