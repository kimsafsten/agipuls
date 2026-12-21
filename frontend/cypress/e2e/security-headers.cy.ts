// The pages get their headers from next.config.ts and the API sets its own, so both are asked.
// cy.request shows the headers as the server sends them.
const API_URL = "http://localhost:5134";

describe("security headers", () => {
  it("are sent with the pages", () => {
    cy.request("/login").then(({ headers }) => {
      expect(headers["content-security-policy"])
        .to.contain("default-src 'self'")
        // Cypress drops script-src when it loads a page, so only this notices if the line breaks.
        .and.contain("script-src 'self' 'unsafe-inline';")
        .and.contain("frame-ancestors 'none'")
        .and.contain(`connect-src 'self' ${API_URL}`)
        // Only the development server may use eval.
        .and.not.contain("unsafe-eval");
      expect(headers["strict-transport-security"]).to.eq("max-age=31536000");
      expect(headers["x-content-type-options"]).to.eq("nosniff");
      expect(headers["referrer-policy"]).to.eq("strict-origin-when-cross-origin");
      expect(headers).not.to.have.property("x-powered-by");
    });
  });

  it("tell the browser not to guess content types in the API", () => {
    cy.request(`${API_URL}/api/public/competitions/today`)
      .its("headers")
      .should("have.property", "x-content-type-options", "nosniff");
  });
});
