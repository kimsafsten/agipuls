import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch, ApiError, CLASS_LOCKED_EVENT } from "@/lib/api";
import { clearSession, getRole, getToken, setSession } from "@/lib/auth";
import { getDeviceId } from "@/lib/device";

describe("apiFetch", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("attaches an Authorization header when a token is stored", async () => {
    setSession("abc123", "Admin");

    await apiFetch("/api/competitions");

    const [, options] = vi.mocked(fetch).mock.calls[0];
    const headers = new Headers(options?.headers);
    expect(headers.get("Authorization")).toBe("Bearer abc123");
  });

  it("omits the Authorization header when no token is stored", async () => {
    clearSession();

    await apiFetch("/api/competitions");

    const [, options] = vi.mocked(fetch).mock.calls[0];
    const headers = new Headers(options?.headers);
    expect(headers.has("Authorization")).toBe(false);
  });

  it("calls the configured API base URL with the given path", async () => {
    await apiFetch("/api/competitions");

    const [url] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("http://localhost:5134/api/competitions");
  });

  it("throws an ApiError with the response status when the request fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Name is required.", { status: 400 })),
    );

    await expect(apiFetch("/api/competitions")).rejects.toMatchObject(
      new ApiError(400, "Name is required."),
    );
  });

  it("says which device is asking when a token is sent", async () => {
    setSession("abc123", "Secretary");

    await apiFetch("/api/competitions");

    const [, options] = vi.mocked(fetch).mock.calls[0];
    expect(new Headers(options?.headers).get("X-Device-Id")).toBe(getDeviceId());
  });

  it("sends no device id for a visitor", async () => {
    await apiFetch("/api/competitions");

    const [, options] = vi.mocked(fetch).mock.calls[0];
    expect(new Headers(options?.headers).has("X-Device-Id")).toBe(false);
  });

  it.each([
    ["a refused change", "/api/classes/class-1/finish", 1],
    ["the lock call itself", "/api/classes/class-1/lock", 0],
  ])("announces a 423 from %s %s time(s)", async (_, path, times) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ holderName: "bo" }), { status: 423 })),
    );
    const listener = vi.fn();
    window.addEventListener(CLASS_LOCKED_EVENT, listener);

    await expect(apiFetch(path, { method: "POST" })).rejects.toMatchObject({ status: 423 });

    window.removeEventListener(CLASS_LOCKED_EVENT, listener);
    expect(listener).toHaveBeenCalledTimes(times);
  });

  describe("on a 401", () => {
    const assign = vi.fn();

    beforeEach(() => {
      assign.mockReset();
      vi.stubGlobal("location", { assign });
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response(null, { status: 401 })),
      );
    });

    it("ends the session and goes to the login page when a token was sent", async () => {
      setSession("expired", "Admin");

      await expect(apiFetch("/api/competitions")).rejects.toMatchObject({ status: 401 });

      expect(getToken()).toBeNull();
      expect(getRole()).toBeNull();
      expect(assign).toHaveBeenCalledWith("/login");
    });

    it("stays on the page when the login itself is rejected", async () => {
      setSession("expired", "Admin");

      await expect(apiFetch("/api/auth/login", { method: "POST" })).rejects.toMatchObject({
        status: 401,
      });

      expect(getToken()).toBe("expired");
      expect(assign).not.toHaveBeenCalled();
    });

    it("does not redirect a visitor who sent no token", async () => {
      await expect(apiFetch("/api/competitions")).rejects.toMatchObject({ status: 401 });

      expect(assign).not.toHaveBeenCalled();
    });
  });
});
