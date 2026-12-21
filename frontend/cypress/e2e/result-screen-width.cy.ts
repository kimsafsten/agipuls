import { classResults, emptyResult } from "../classResults";

// Long enough that "Sparat: <name> · …" is wider than a phone if nothing holds it back.
const LONG_NAME = "Fjällräven Snövits Lilla Stjärnskott";

describe("the result screen on a phone", () => {
  it("is no wider than the screen after saving a dog with a long name", () => {
    const saved = { ...emptyResult, timeSeconds: 31.5, isCompleted: true, rowVersion: "v2" };
    let first = emptyResult;

    // Registered first, so that the more specific routes below take precedence.
    cy.intercept("**/api/**", { statusCode: 404, body: "not stubbed" });
    cy.intercept("GET", "**/api/classes/class-1/results", (req) => req.reply(classResults(first, LONG_NAME)));
    cy.intercept("PUT", "**/api/classes/class-1/lock", { statusCode: 204 });
    cy.intercept("PUT", "**/api/entries/e1/result/time", (req) => {
      first = saved;
      req.reply(saved);
    });

    cy.viewport(375, 812);
    cy.visit("/secretary/class-1", {
      onBeforeLoad(win) {
        win.localStorage.setItem("agipuls.token", "test-token");
        win.localStorage.setItem("agipuls.role", "Secretary");
      },
    });

    cy.contains("label", "Tid (sekunder)").find("input").type("31,5");
    cy.contains("button", "Spara tid").click();
    cy.get('[data-testid="saved-confirmation"]').should("contain", `Sparat: ${LONG_NAME}`);
    cy.contains("button", "Nästa").should("be.enabled");

    cy.document().should((doc) => {
      expect(doc.documentElement.scrollWidth).to.be.at.most(doc.documentElement.clientWidth);
    });
  });
});
