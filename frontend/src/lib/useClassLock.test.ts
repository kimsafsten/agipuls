import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { ApiError, apiFetch, CLASS_LOCKED_EVENT } from "@/lib/api";
import { hasHeldClass, RELEASED_KEY } from "@/lib/classLock";
import { HEARTBEAT_MS, RECLAIM_DELAY_MS, useClassLock } from "@/lib/useClassLock";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

const takenBy = (holderName: string) => new ApiError(423, JSON.stringify({ holderName }));

// What was sent, e.g. "PUT false" (not taking over) or "DELETE".
const sent = () =>
  vi.mocked(apiFetch).mock.calls.map(([, options]) =>
    options?.method === "PUT" ? `PUT ${JSON.parse(options.body as string).takeOver}` : options?.method,
  );

const passTime = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function renderLock({ enabled = true, strict = false } = {}) {
  const view = renderHook(({ on }) => useClassLock("class-1", on), {
    initialProps: { on: enabled },
    wrapper: strict ? StrictMode : undefined,
  });
  await passTime(0);
  return view;
}

describe("useClassLock", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(apiFetch).mockResolvedValue(undefined);
  });

  afterEach(async () => {
    vi.mocked(apiFetch).mockReset().mockResolvedValue(undefined);
    await vi.runOnlyPendingTimersAsync();
    vi.useRealTimers();
  });

  it("takes the lock and renews it at every heartbeat", async () => {
    const { result } = await renderLock();

    expect(result.current.state).toEqual({ status: "held" });
    await passTime(HEARTBEAT_MS * 2);

    expect(sent()).toEqual(["PUT false", "PUT false", "PUT false"]);
  });

  it("does nothing for a class that needs no lock", async () => {
    await renderLock({ enabled: false });
    await passTime(HEARTBEAT_MS);

    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("releases the lock when it is no longer needed", async () => {
    const view = await renderLock();

    view.rerender({ on: false });
    await passTime(HEARTBEAT_MS);

    expect(sent()).toEqual(["PUT false", "DELETE"]);
  });

  it("releases the lock when the page is left, within the app or by closing it", async () => {
    const view = await renderLock();

    act(() => void window.dispatchEvent(new Event("pagehide")));
    view.unmount();
    await passTime(HEARTBEAT_MS);

    expect(sent()).toEqual(["PUT false", "DELETE", "DELETE"]);
  });

  // React runs the effect twice in development; the release must not land after the second claim.
  it("ends up holding the lock under StrictMode", async () => {
    const { result } = await renderLock({ strict: true });

    expect(result.current.state).toEqual({ status: "held" });
    expect(sent()).toEqual(["PUT false", "DELETE", "PUT false"]);
  });

  describe("hasHeldClass", () => {
    it("is true only while this device holds the lock", async () => {
      let answer = () => {};
      vi.mocked(apiFetch).mockReturnValueOnce(new Promise<void>((resolve) => (answer = resolve)));
      const view = await renderLock();
      expect(hasHeldClass()).toBe(false); // not answered yet

      answer();
      await passTime(0);
      expect(hasHeldClass()).toBe(true);

      view.unmount();
      expect(hasHeldClass()).toBe(false);
    });

    it("is false while another device has the class", async () => {
      vi.mocked(apiFetch).mockRejectedValueOnce(takenBy("bo"));
      await renderLock();

      expect(hasHeldClass()).toBe(false);
    });

    it("turns false when the class is taken from this device, and true again when taken back", async () => {
      const { result } = await renderLock();
      expect(hasHeldClass()).toBe(true);
      vi.mocked(apiFetch).mockRejectedValueOnce(takenBy("bo"));
      await passTime(HEARTBEAT_MS);
      expect(hasHeldClass()).toBe(false);

      await act(async () => void (await result.current.takeOver()));

      expect(hasHeldClass()).toBe(true);
    });
  });

  it("keeps asking for a class that was busy, and gets in once it is free", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(takenBy("bo"));
    const { result } = await renderLock();

    expect(result.current.state).toEqual({ status: "taken", holderName: "bo", tookOver: false });
    await passTime(HEARTBEAT_MS);

    expect(result.current.state).toEqual({ status: "held" });
  });

  it("stops asking once the class has been taken from it", async () => {
    const { result } = await renderLock();
    vi.mocked(apiFetch).mockRejectedValueOnce(takenBy("bo"));

    await passTime(HEARTBEAT_MS);
    expect(result.current.state).toEqual({ status: "taken", holderName: "bo", tookOver: true });
    await passTime(HEARTBEAT_MS * 5);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await passTime(0);

    expect(sent()).toEqual(["PUT false", "PUT false"]);
  });

  it("takes the class over when asked to, and then holds it as before", async () => {
    const { result } = await renderLock();
    vi.mocked(apiFetch).mockRejectedValueOnce(takenBy("bo"));
    await passTime(HEARTBEAT_MS);

    await act(async () => expect(await result.current.takeOver()).toBe(true));
    await passTime(HEARTBEAT_MS);

    expect(result.current.state).toEqual({ status: "held" });
    expect(sent()).toEqual(["PUT false", "PUT false", "PUT true", "PUT false"]);
  });

  it("checks at once when a change is refused", async () => {
    const { result } = await renderLock();
    vi.mocked(apiFetch).mockRejectedValueOnce(takenBy("bo"));

    act(() => void window.dispatchEvent(new Event(CLASS_LOCKED_EVENT)));
    await passTime(0);

    expect(result.current.state).toMatchObject({ status: "taken", tookOver: true });
  });

  // A device that has slept may have lost its turn to renew.
  it("renews as soon as the page is shown again", async () => {
    await renderLock();

    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await passTime(0);

    expect(sent()).toEqual(["PUT false", "PUT false"]);
  });

  // Tabs share the device id, so closing one releases the lock the others hold.
  it("claims the lock again when another tab releases it", async () => {
    await renderLock();
    const release = (classId: string) =>
      act(() => void window.dispatchEvent(new StorageEvent("storage", { key: RELEASED_KEY, newValue: `${classId} 1` })));

    release("class-2");
    await passTime(RECLAIM_DELAY_MS);
    expect(sent()).toEqual(["PUT false"]);

    release("class-1");
    await passTime(RECLAIM_DELAY_MS);
    expect(sent()).toEqual(["PUT false", "PUT false"]);
  });

  it("reports a failure to get the lock, and tries again", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { result } = await renderLock();

    expect(result.current.state).toEqual({ status: "error" });
    await passTime(HEARTBEAT_MS);

    expect(result.current.state).toEqual({ status: "held" });
  });

  it("keeps the class through a heartbeat that fails", async () => {
    const { result } = await renderLock();
    vi.mocked(apiFetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await passTime(HEARTBEAT_MS);

    expect(result.current.state).toEqual({ status: "held" });
  });
});
