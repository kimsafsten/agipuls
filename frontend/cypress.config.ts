import { defineConfig } from "cypress";

// End-to-end tests run against the frontend on port 3000. competition-day.cy.ts also needs the
// backend and its database; back-button.cy.ts answers every API request itself with cy.intercept.
export default defineConfig({
  e2e: {
    baseUrl: "http://localhost:3000",
    specPattern: "cypress/e2e/**/*.cy.ts",
    supportFile: false,
    video: false,
  },
});
