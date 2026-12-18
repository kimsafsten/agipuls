import { defineConfig } from "cypress";

// End-to-end tests run against `npm run dev` (port 3000). The backend is not needed: every request to
// the API is answered by cy.intercept in the spec.
export default defineConfig({
  e2e: {
    baseUrl: "http://localhost:3000",
    specPattern: "cypress/e2e/**/*.cy.ts",
    supportFile: false,
    video: false,
  },
});
