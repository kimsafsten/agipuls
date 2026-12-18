import { afterEach, describe, expect, it } from "vitest";
import { getDeviceId } from "@/lib/device";

describe("getDeviceId", () => {
  afterEach(() => {
    localStorage.clear();
  });

  // 32 hex digits is one of the forms the backend reads as a GUID.
  it("makes up an id once and keeps it", () => {
    const first = getDeviceId();

    expect(first).toMatch(/^[0-9a-f]{32}$/);
    expect(getDeviceId()).toBe(first);
  });

  it("differs between browsers", () => {
    const first = getDeviceId();
    localStorage.clear();

    expect(getDeviceId()).not.toBe(first);
  });
});
