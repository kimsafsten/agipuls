import { defineConfig } from "cypress";

// End-to-end tests run against the frontend on port 3000. competition-day.cy.ts, session-ended.cy.ts
// and security-headers.cy.ts also need the backend and its database; the other specs answer every API
// request themselves with cy.intercept.
export default defineConfig({
  // Cypress otherwise removes the whole Content-Security-Policy. With this, the tests run under the
  // site's policy, except script-src, default-src and frame-ancestors, which Cypress always drops here.
  experimentalCspAllowList: true,
  e2e: {
    baseUrl: "http://localhost:3000",
    specPattern: "cypress/e2e/**/*.cy.ts",
    supportFile: false,
    video: false,
  },
});
