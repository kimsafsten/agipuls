import { describe, expect, it } from "vitest";
import { EMAIL_PATTERN } from "./inputLimits";

// The same addresses as the backend's test of InputLimits.IsEmailAddress (CompetitionsControllerTests), so the two
// rules do not drift apart. The browser's own check of type="email" is stricter than this for letters like å.
describe("EMAIL_PATTERN", () => {
  it.each([
    "admin@example.com",
    "a@b.se",
    "åsa@exempel.se",
    "anna@räksmörgås.se",
    "a.b+c@sub.example.co.uk",
  ])("accepts %s", (address) => {
    expect(EMAIL_PATTERN.test(address)).toBe(true);
  });

  it.each([
    "no-at-sign",
    "a@localhost",
    "Name <a@b.se>",
    " a@b.se",
    "a@b.se ",
    "a@b.se, c@d.se",
    "x@b.se?subject=hi",
    "x?bcc=evil%40x.se@b.se",
    "a@b.se.",
    '"a b"@x.se',
    "a@b..se",
  ])("refuses %s", (address) => {
    expect(EMAIL_PATTERN.test(address)).toBe(false);
  });
});
