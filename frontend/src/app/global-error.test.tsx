import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import GlobalError from "./global-error";

// It renders its own <html>, which can't go inside the div that Testing Library renders into, so
// the markup is read as a string.
describe("GlobalError", () => {
  const html = renderToStaticMarkup(<GlobalError />);

  it("is a whole page in Swedish", () => {
    expect(html).toMatch(/^<html lang="sv">/);
    expect(html).toContain("Något gick fel");
  });

  it("offers a button to try again and a plain link to the start page", () => {
    expect(html).toContain("Försök igen");
    expect(html).toMatch(/<a href="\/"[^>]*>Till startsidan<\/a>/);
  });
});
