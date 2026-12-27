// Runs against a real backend and database, like competition-day.cy.ts, but only through the API: no
// page is opened. It checks that a secretary's token stops working once the account's sessions have
// been ended. The unit tests cover AccountSession, but only this notices if OnTokenValidated in
// Program.cs stops calling it. Every test makes its own secretary, so the tests do not depend on each
// other or on competition-day.cy.ts.

import { ORGANIZER_EMAIL } from "../seedAccounts";

const API_URL = "http://localhost:5134";

function bearer(token: string) {
  return { Authorization: `Bearer ${token}` };
}

function logIn(identifier: string, password: string) {
  return cy
    .request("POST", `${API_URL}/api/auth/login`, { identifier, password })
    .then((response) => response.body.token as string);
}

// The password is read from the environment variable CYPRESS_organizerPassword.
function logInAsOrganizer() {
  return cy.env(["organizerPassword"]).then((env) => logIn(ORGANIZER_EMAIL, env.organizerPassword));
}

// Every account a test creates, so that afterEach can delete it even when the test fails halfway.
const createdSecretaryIds: string[] = [];

// A new account with a random name and password, so that the test can run again against the same database.
function createSecretary(organizerToken: string) {
  const username = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  const password = crypto.randomUUID();
  return cy
    .request({
      method: "POST",
      url: `${API_URL}/api/secretaries`,
      headers: bearer(organizerToken),
      body: { username, password },
    })
    .then((response) => {
      const id = response.body.id as string;
      createdSecretaryIds.push(id);
      return { id, username, password };
    });
}

function signInNewSecretary() {
  return logInAsOrganizer().then((organizerToken) =>
    createSecretary(organizerToken).then((secretary) =>
      logIn(secretary.username, secretary.password).then((secretaryToken) => ({
        organizerToken,
        secretary,
        secretaryToken,
      })),
    ),
  );
}

// Any endpoint that only a secretary may call. 401 means the token was turned away.
function secretaryStatus(token: string) {
  return cy
    .request({
      url: `${API_URL}/api/secretary/competitions`,
      headers: bearer(token),
      failOnStatusCode: false,
    })
    .its("status");
}

function deleteSecretary(organizerToken: string, id: string, failOnStatusCode = true) {
  return cy.request({
    method: "DELETE",
    url: `${API_URL}/api/secretaries/${id}`,
    headers: bearer(organizerToken),
    failOnStatusCode,
  });
}

describe("a secretary's session", () => {
  // Cypress stops a test at its first failed command, so the clean-up cannot be the last line of the
  // test. An account that the test already deleted answers 404, which is fine here.
  afterEach(() => {
    const ids = createdSecretaryIds.splice(0);
    if (ids.length > 0) {
      logInAsOrganizer().then((organizerToken) => {
        ids.forEach((id) => deleteSecretary(organizerToken, id, false));
      });
    }
  });

  it("ends when the organizer resets the password", () => {
    signInNewSecretary().then(({ organizerToken, secretary, secretaryToken }) => {
      secretaryStatus(secretaryToken).should("eq", 200);

      const newPassword = crypto.randomUUID();
      cy.request({
        method: "PUT",
        url: `${API_URL}/api/secretaries/${secretary.id}/password`,
        headers: bearer(organizerToken),
        body: { password: newPassword },
      })
        .its("status")
        .should("eq", 204);

      secretaryStatus(secretaryToken).should("eq", 401);

      // The account still works: it is the old token that is turned away.
      logIn(secretary.username, newPassword).then((newToken) => {
        secretaryStatus(newToken).should("eq", 200);
      });
    });
  });

  it("ends when the organizer deletes the account", () => {
    signInNewSecretary().then(({ organizerToken, secretary, secretaryToken }) => {
      secretaryStatus(secretaryToken).should("eq", 200);

      deleteSecretary(organizerToken, secretary.id).its("status").should("eq", 204);

      secretaryStatus(secretaryToken).should("eq", 401);
    });
  });

  it("goes on when the organizer only renames the account", () => {
    signInNewSecretary().then(({ organizerToken, secretary, secretaryToken }) => {
      cy.request({
        method: "PUT",
        url: `${API_URL}/api/secretaries/${secretary.id}`,
        headers: bearer(organizerToken),
        body: { username: `${secretary.username}-b` },
      })
        .its("status")
        .should("eq", 200);

      secretaryStatus(secretaryToken).should("eq", 200);
    });
  });
});

export {};
