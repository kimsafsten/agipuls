import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/api";
import {
  acquireClassLock,
  releaseClassLock,
  releaseClassLockNow,
  releaseHeldClassLock,
  setHeldClass,
} from "@/lib/classLock";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

const sent = () => vi.mocked(apiFetch).mock.calls.map(([, options]) => options?.method);

// Lets the queued requests start.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("classLock", () => {
  afterEach(() => {
    setHeldClass(null);
    vi.mocked(apiFetch).mockReset();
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
    expect(apiFetch).toHaveBeenLastCalledWith("/api/classes/class-1/lock", { method: "DELETE", keepalive: true });
    answer();
    await acquired;
  });

  it("releases the class that is held, and nothing when none is", () => {
    vi.mocked(apiFetch).mockResolvedValue(undefined);

    releaseHeldClassLock();
    expect(apiFetch).not.toHaveBeenCalled();

    setHeldClass("class-1");
    releaseHeldClassLock();
    expect(sent()).toEqual(["DELETE"]);
  });
});
