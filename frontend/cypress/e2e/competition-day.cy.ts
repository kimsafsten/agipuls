// Runs against a real backend and database: no request is intercepted. The tests follow one
// competition day and build on each other, so they only work when the whole file runs in order.
//
// fixtures/entries.xlsx has one row per dog, all in "Blåbär A":
//   row 2  Rex     Large  Anna Andersson
//   row 3  Buster  Large  Erik Eriksson
//   row 4  Molly   Large  Sara Svensson
//   row 5  Fido    Jätte  Olle Olsson     (unknown size, so the import skips it)

// Seed:OrganizerEmail and Seed:SecretaryUsername in appsettings.Development.json.
const ORGANIZER_EMAIL = "admin@example.com";
const SECRETARY_USERNAME = "sekreterare";

// The same "today" as the backend, so the competition counts as running today.
const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm" }).format(new Date());

// Unique per run, so that the test can run again against the same database.
const competitionName = `E2E-tävling ${Date.now()}`;

function field(label: string) {
  return cy.contains("label", label).find("input, select");
}

// The password is read from the environment variable CYPRESS_<passwordKey>.
function logIn(identifier: string, passwordKey: string, homePath: string) {
  cy.visit("/login");
  // The page is prerendered: clicking before React is attached submits the form natively.
  cy.get("form").should(($form) => {
    expect(Object.keys($form[0]).some((key) => key.startsWith("__reactProps"))).to.equal(true);
  });
  field("E-post eller användarnamn").type(identifier);
  cy.env([passwordKey]).then((env) => {
    field("Lösenord").type(env[passwordKey], { log: false });
  });
  cy.contains("button", "Logga in").click();
  cy.location("pathname").should("eq", homePath);
}

function logInAsOrganizer() {
  logIn(ORGANIZER_EMAIL, "organizerPassword", "/admin");
}

function logInAsSecretary() {
  logIn(SECRETARY_USERNAME, "secretaryPassword", "/secretary");
}

// A dog's row in the secretary's running order.
function dogRow(dog: string) {
  return cy.contains("li button", `${dog} ·`);
}

// Picks the dog explicitly: the class opens on the first dog left to score, and the screen stays on a
// dog after it is saved.
function selectDog(dog: string) {
  dogRow(dog).click();
  cy.contains("h2", dog).should("be.visible");
}

function saveTime(seconds: string) {
  field("Tid (sekunder)").type(seconds);
  cy.contains("button", "Spara tid").click();
}

describe("a competition day", () => {
  it("lets the organizer create a competition with a class", () => {
    logInAsOrganizer();

    cy.contains("a", "Ny tävling").click();
    field("Namn").type(competitionName);
    field("Plats").type("Uppsala");
    field("Datum").type(today);
    field("Kontakt-e-post").type("tavling@example.com");
    cy.contains("button", "Skapa").click();
    // The new competition opens at once, so there is no list to go through.
    // Not "new": that is the page the form is on.
    cy.location("pathname").should("match", /^\/admin\/competitions\/(?!new$)[^/]+$/);
    cy.contains("h1", competitionName).should("be.visible");
    cy.contains("Tävlingen har inga klasser än.").should("be.visible");

    cy.contains("button", "+ Ny klass").click();
    field("Typ").select("A");
    field("Nivå").select("Blåbär");
    field("Domare").type("Dana Domare");
    cy.contains("button", "Skapa klass").click();
    cy.contains("li", "Blåbär A").should("be.visible");

    // Reloaded, so that what is checked next comes from the database.
    cy.reload();
    cy.contains("li", "Blåbär A").within(() => {
      cy.contains("Domare: Dana Domare · Officiella regler").should("be.visible");
      // A new class gets all five sizes.
      // Until a start order is drawn the row says "Deltagare".
      cy.get('button:contains("Deltagare")').should("have.length", 5);
    });
  });

  it("lets the organizer import entries from a spreadsheet", () => {
    logInAsOrganizer();
    cy.contains("a", competitionName).click();
    cy.contains("a", "Hantera anmälningar").click();
    cy.contains("Inga anmälningar än.").should("be.visible");

    // The file input is visually hidden behind its label, so Cypress has to be told to use it.
    cy.contains("label", "Importera från Excel")
      .find('input[type="file"]')
      .selectFile("cypress/fixtures/entries.xlsx", { force: true });

    cy.contains("3 anmälningar importerades.").should("be.visible");
    cy.contains('Rad 5: Okänd storlek: "Jätte"').should("be.visible");

    // Reloaded, so that what is checked next comes from the database.
    cy.reload();
    for (const [dog, handler] of [
      ["Rex", "Anna Andersson"],
      ["Buster", "Erik Eriksson"],
      ["Molly", "Sara Svensson"],
    ]) {
      cy.contains("li", dog).should("contain", `Blåbär A L · ${handler}`);
    }
    cy.contains("Fido").should("not.exist");
  });

  it("lets the organizer draw and publish the start list, which the public then sees", () => {
    logInAsOrganizer();
    cy.contains("a", competitionName).click();
    // Anchored, since "XL · Deltagare" contains the same text.
    cy.contains("button", /^L · .*Deltagare/).click();

    // The draw asks for confirmation first, which Cypress answers with OK.
    cy.contains("button", "Lotta startordning").click();
    cy.contains("button", "Publicera startlista").click();
    // Only shown once the list is published, so the save is done before the page is left.
    cy.contains("Startnumren ändras inte.").should("be.visible");

    // Signed out, the way a visitor finds the list.
    cy.clearLocalStorage();
    cy.visit("/competitions");
    cy.contains("a", competitionName).click();
    cy.contains("a", "Blåbär A L").click();

    cy.contains("h2", "Startlista").should("be.visible");
    // The order is drawn at random, but the numbers and the dogs are known.
    cy.get("tbody tr td").should(($cells) => {
      expect($cells.toArray().map((cell) => cell.textContent)).to.deep.equal(["1", "2", "3"]);
    });
    for (const dog of ["Rex", "Buster", "Molly"]) {
      cy.contains("tbody tr", dog).should("be.visible");
    }
  });

  // One test, since the class is locked to the browser that opened it.
  it("lets the secretary start the class, record the runs and finish it", () => {
    logInAsSecretary();
    cy.contains("button", competitionName).click();
    cy.contains("a", "Blåbär A L").click();

    field("Banlängd").type("120");
    field("Referenstid").type("40");
    cy.contains("button", "Starta klassen").click();
    cy.contains("button", "Ja, starta klassen").click();

    // Rex: a clear run.
    selectDog("Rex");
    saveTime("35,50");
    dogRow("Rex").should("contain", "35,50 s");

    // Buster: one course fault.
    selectDog("Buster");
    cy.get('button[aria-label="Öka 5-fel"]').click();
    dogRow("Buster").should("contain", "5-fel 1");
    saveTime("36,20");
    dogRow("Buster").should("contain", "36,20 s");

    // Molly: disqualified.
    selectDog("Molly");
    cy.contains("button", /^Disk$/).click();
    dogRow("Molly").should("contain", "Diskvalificerad");

    dogRow("Rex").should("contain", "Plats 1 · 0,00 fel");
    dogRow("Buster").should("contain", "Plats 2 · 5,00 fel");

    cy.contains("button", "Avsluta klassen").click();
    cy.contains("button", "Ja, avsluta klassen").click();
    cy.contains("Resultaten är låsta.").should("be.visible");
  });

  it("shows the public the final results", () => {
    cy.visit("/results");
    cy.contains("a", competitionName).click();
    cy.contains("a", "Blåbär A L").click();

    cy.contains("Klassen är avslutad. Resultaten är slutgiltiga.").should("be.visible");
    cy.get("tbody tr").should("have.length", 3);
    const expected = [
      ["1", "Rex", "35,50 s", "0,00"],
      ["2", "Buster", "36,20 s", "5,00"],
      ["–", "Molly", "Diskvalificerad"],
    ];
    expected.forEach(([placement, ...texts], index) => {
      cy.get("tbody tr")
        .eq(index)
        .within(() => {
          cy.get("td").first().should("have.text", placement);
          for (const text of texts) {
            cy.contains(text).should("be.visible");
          }
        });
    });
  });
});

export {};
