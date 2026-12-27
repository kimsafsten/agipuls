import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { apiFetch, ApiError, CLASS_LOCKED_EVENT, isSignedOut, NetworkError, REQUEST_TIMEOUT_MS } from "@/lib/api";
import { clearSession, getRole, getToken, setSession } from "@/lib/auth";
import { setOnline, useOnline } from "@/lib/connection";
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

  describe("without an answer from the server", () => {
    afterEach(() => {
      vi.useRealTimers();
      setOnline(true);
    });

    it("throws a NetworkError, not an ApiError, when the request cannot be sent", async () => {
      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

      const error = await apiFetch("/api/competitions").catch((e: unknown) => e);

      expect(error).toBeInstanceOf(NetworkError);
      expect(error).not.toBeInstanceOf(ApiError);
    });

    it("gives up on a request that gets no answer within the time limit", async () => {
      vi.useFakeTimers();
      vi.stubGlobal(
        "fetch",
        vi.fn(
          (_url: string, init?: RequestInit) =>
            new Promise((_, reject) => {
              init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
            }),
        ),
      );

      const result = apiFetch("/api/competitions").catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);

      expect(await result).toBeInstanceOf(NetworkError);
    });

    it("gives up when the connection dies while the answer is being read", async () => {
      const dying = new Response("{}", { status: 200 });
      vi.spyOn(dying, "json").mockRejectedValue(new TypeError("terminated"));
      vi.stubGlobal("fetch", vi.fn(async () => dying));

      await expect(apiFetch("/api/competitions")).rejects.toBeInstanceOf(NetworkError);
    });

    it("gives up on an answer whose body never arrives within the time limit", async () => {
      vi.useFakeTimers();
      vi.stubGlobal(
        "fetch",
        vi.fn(async (_url: string, init?: RequestInit) => {
          const response = new Response("{}", { status: 200 });
          vi.spyOn(response, "json").mockImplementation(
            () =>
              new Promise((_, reject) => {
                init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
              }),
          );
          return response;
        }),
      );

      const result = apiFetch("/api/competitions").catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);

      expect(await result).toBeInstanceOf(NetworkError);
    });

    it("does not call an answer that is not JSON a lost connection", async () => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>", { status: 200 })));

      const error = await apiFetch("/api/competitions").catch((e: unknown) => e);

      expect(error).toBeInstanceOf(SyntaxError);
      expect(error).not.toBeInstanceOf(NetworkError);
    });

    it("waits as long as the request is given", async () => {
      vi.useFakeTimers();
      vi.stubGlobal(
        "fetch",
        vi.fn(
          (_url: string, init?: RequestInit) =>
            new Promise((_, reject) => {
              init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
            }),
        ),
      );

      const result = apiFetch("/api/auth/login", { timeoutMs: 60_000 }).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS * 2);
      const settled = vi.fn();
      void result.then(settled);
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(60_000);
      expect(await result).toBeInstanceOf(NetworkError);
    });

    it("passes on an abort the caller asked for, without calling it a lost connection", async () => {
      const { result } = renderHook(() => useOnline());
      vi.stubGlobal(
        "fetch",
        vi.fn(
          (_url: string, init?: RequestInit) =>
            new Promise((_, reject) => {
              init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
            }),
        ),
      );
      const caller = new AbortController();

      const request = apiFetch("/api/competitions", { signal: caller.signal }).catch((e: unknown) => e);
      caller.abort(new DOMException("cancelled", "AbortError"));

      const error = await request;
      expect(error).not.toBeInstanceOf(NetworkError);
      expect(result.current).toBe(true);
    });

    it("counts a time limit set by the caller as a request that got no answer", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(
          (_url: string, init?: RequestInit) =>
            new Promise((_, reject) => {
              init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
            }),
        ),
      );

      const error = await apiFetch("/api/competitions", { signal: AbortSignal.timeout(10) }).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(NetworkError);
    });

    it("notes that the connection is gone, and that it is back once a request gets an answer", async () => {
      const { result } = renderHook(() => useOnline());
      vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")));

      await expect(apiFetch("/api/competitions")).rejects.toBeInstanceOf(NetworkError);
      await waitFor(() => expect(result.current).toBe(false));

      // Even an error from the server shows that it can be reached.
      vi.stubGlobal("fetch", vi.fn(async () => new Response("No", { status: 500 })));
      await expect(apiFetch("/api/competitions")).rejects.toBeInstanceOf(ApiError);
      await waitFor(() => expect(result.current).toBe(true));
    });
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

describe("isSignedOut", () => {
  it("is true for a 401 only", () => {
    expect(isSignedOut(new ApiError(401, ""))).toBe(true);
    expect(isSignedOut(new ApiError(403, ""))).toBe(false);
    expect(isSignedOut(new ApiError(409, ""))).toBe(false);
  });

  it("is false for a request that got no answer and for other errors", () => {
    expect(isSignedOut(new NetworkError())).toBe(false);
    expect(isSignedOut(new Error("boom"))).toBe(false);
    expect(isSignedOut(undefined)).toBe(false);
  });
});
