import { afterEach, describe, expect, it } from "vitest";
import { clearSession, getRole, getToken, setSession } from "./auth";

describe("auth", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("returns null for token and role when nothing is stored", () => {
    expect(getToken()).toBeNull();
    expect(getRole()).toBeNull();
  });

  it("stores and returns the token and role via setSession", () => {
    setSession("abc123", "Admin");

    expect(getToken()).toBe("abc123");
    expect(getRole()).toBe("Admin");
  });

  it("removes the token and role via clearSession", () => {
    setSession("abc123", "Admin");
    clearSession();

    expect(getToken()).toBeNull();
    expect(getRole()).toBeNull();
  });
});
