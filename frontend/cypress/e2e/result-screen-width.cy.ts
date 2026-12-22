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

describe("the result screen on a tablet held upright", () => {
  it("is no wider than the screen and has a large time field", () => {
    cy.intercept("**/api/**", { statusCode: 404, body: "not stubbed" });
    cy.intercept("GET", "**/api/classes/class-1/results", (req) => req.reply(classResults(emptyResult, LONG_NAME)));
    // The class page takes the lock before it shows the panel.
    cy.intercept("PUT", "**/api/classes/class-1/lock", { statusCode: 204 });
    cy.intercept("DELETE", "**/api/classes/class-1/lock", { statusCode: 204 });

    cy.viewport(768, 1024);
    cy.visit("/secretary/class-1", {
      onBeforeLoad(win) {
        win.localStorage.setItem("agipuls.token", "test-token");
        win.localStorage.setItem("agipuls.role", "Secretary");
      },
    });

    // The time is typed for every dog, so the field must be easy to hit.
    cy.contains("label", "Tid (sekunder)")
      .find("input")
      .invoke("outerHeight")
      .should("be.at.least", 64);
    cy.contains("kvar att köra").should("be.visible");

    // The panel is wide enough here for the counters on the left and the time on the right.
    cy.contains("label", "Tid (sekunder)")
      .find("input")
      .then(($time) => {
        cy.get('[role="group"][aria-label="5-fel"]').should(($counter) => {
          expect($counter[0].getBoundingClientRect().right).to.be.at.most($time[0].getBoundingClientRect().left);
        });
      });

    cy.document().should((doc) => {
      expect(doc.documentElement.scrollWidth).to.be.at.most(doc.documentElement.clientWidth);
    });
  });
});
