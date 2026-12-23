import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiFetch } from "@/lib/api";
import {
  acquireClassLock,
  RELEASED_KEY,
  releaseClassLock,
  releaseClassLockNow,
  hasHeldClass,
  releaseHeldClassLock,
  setHeldClass,
  setLockConfirmed,
} from "@/lib/classLock";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

const sent = () => vi.mocked(apiFetch).mock.calls.map(([, options]) => options?.method);

// Lets the queued requests start.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("classLock", () => {
  afterEach(() => {
    setHeldClass(null);
    localStorage.clear();
    vi.mocked(apiFetch).mockReset();
    vi.restoreAllMocks();
  });

  it("asks for the lock, saying whether to take it over", async () => {
    vi.mocked(apiFetch).mockResolvedValue(undefined);

    await acquireClassLock("class-1", true);

    expect(apiFetch).toHaveBeenCalledWith(
      "/api/classes/class-1/lock",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ takeOver: true }) }),
    );
  });

  it("holds a release back until the request before it has been answered", async () => {
    let answer = () => {};
    vi.mocked(apiFetch)
      .mockImplementationOnce(() => new Promise<void>((resolve) => (answer = resolve)))
      .mockResolvedValue(undefined);

    const acquired = acquireClassLock("class-1", false);
    releaseClassLock("class-1");
    await settle();
    expect(sent()).toEqual(["PUT"]);

    answer();
    await acquired;
    await settle();
    expect(sent()).toEqual(["PUT", "DELETE"]);
  });

  it("goes on after a request that failed", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);

    await expect(acquireClassLock("class-1", false)).rejects.toThrow("offline");
    await acquireClassLock("class-1", false);

    expect(sent()).toEqual(["PUT", "PUT"]);
  });

  // The page or the session is about to disappear, so it can't wait its turn.
  it("sends an urgent release at once, past a request that is still waiting", async () => {
    let answer = () => {};
    vi.mocked(apiFetch)
      .mockImplementationOnce(() => new Promise<void>((resolve) => (answer = resolve)))
      .mockResolvedValue(undefined);
    const acquired = acquireClassLock("class-1", false);
    await settle();

    releaseClassLockNow("class-1");

    expect(sent()).toEqual(["PUT", "DELETE"]);
    expect(apiFetch).toHaveBeenLastCalledWith("/api/classes/class-1/lock", {
      method: "DELETE",
      keepalive: true,
      signal: expect.any(AbortSignal),
    });
    answer();
    await acquired;
  });

  it("gives up on a release that gets no answer, so that it can't block the next claim", async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    vi.mocked(apiFetch)
      .mockImplementationOnce(
        (_, options) =>
          new Promise((_resolve, reject) => options!.signal!.addEventListener("abort", () => reject(new Error()))),
      )
      .mockResolvedValue(undefined);

    releaseClassLock("class-1");
    const acquired = acquireClassLock("class-2", false);
    await settle();
    expect(sent()).toEqual(["DELETE"]);
    expect(timeout).toHaveBeenCalledWith(10_000);

    controller.abort();
    await acquired;
    expect(sent()).toEqual(["DELETE", "PUT"]);
  });

  it("tells other tabs which class it released", async () => {
    vi.mocked(apiFetch).mockResolvedValue(undefined);

    releaseClassLockNow("class-1");

    expect(localStorage.getItem(RELEASED_KEY)).toMatch(/^class-1 \d+$/);
  });

  it("asks once more when the lock changed at the same moment", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new ApiError(409, "The lock changed.")).mockResolvedValue(undefined);

    await acquireClassLock("class-1", false);

    expect(sent()).toEqual(["PUT", "PUT"]);
  });

  it("asks only once more", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new ApiError(409, "The lock changed."));

    await expect(acquireClassLock("class-1", false)).rejects.toThrow("The lock changed.");

    expect(sent()).toEqual(["PUT", "PUT"]);
  });

  it("releases the class that is held, and nothing when none is", () => {
    vi.mocked(apiFetch).mockResolvedValue(undefined);

    releaseHeldClassLock();
    expect(apiFetch).not.toHaveBeenCalled();

    setHeldClass("class-1");
    releaseHeldClassLock();
    expect(sent()).toEqual(["DELETE"]);
  });

  describe("hasHeldClass", () => {
    it("is false until the lock has been confirmed for the open class", () => {
      expect(hasHeldClass()).toBe(false);

      setHeldClass("class-1");
      expect(hasHeldClass()).toBe(false);

      setLockConfirmed("class-1", true);
      expect(hasHeldClass()).toBe(true);

      setLockConfirmed("class-1", false);
      expect(hasHeldClass()).toBe(false);
    });

    it("ignores an answer for a class that is not the open one", () => {
      setHeldClass("class-2");

      setLockConfirmed("class-1", true);

      expect(hasHeldClass()).toBe(false);
    });

    it("starts over when another class is opened or the class is left", () => {
      setHeldClass("class-1");
      setLockConfirmed("class-1", true);

      setHeldClass("class-2");
      expect(hasHeldClass()).toBe(false);

      setLockConfirmed("class-2", true);
      setHeldClass(null);
      expect(hasHeldClass()).toBe(false);
    });
  });
});
