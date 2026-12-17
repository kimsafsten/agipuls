import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LEAVE_PAGE_QUESTION, setUnsavedChanges } from "@/lib/unsavedChanges";
import { useBackButtonGuard } from "@/lib/useBackButtonGuard";

// jsdom runs history.back() asynchronously, so it is replaced and popstate is sent by hand.
function pressBack() {
  window.dispatchEvent(new PopStateEvent("popstate"));
}

describe("useBackButtonGuard", () => {
  let pushState: ReturnType<typeof vi.spyOn>;
  let back: ReturnType<typeof vi.spyOn>;
  let confirm: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    pushState = vi.spyOn(window.history, "pushState").mockImplementation(() => {});
    back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    setUnsavedChanges(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setUnsavedChanges(false);
  });

  it("does nothing while nothing has been unsaved", () => {
    setUnsavedChanges(false);
    renderHook(() => useBackButtonGuard(false));

    pressBack();

    expect(pushState).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
  });

  it("keeps the page and puts the guard back when leaving is declined", () => {
    renderHook(() => useBackButtonGuard(true));
    expect(pushState).toHaveBeenCalledTimes(1);

    pressBack();

    expect(confirm).toHaveBeenCalledWith(LEAVE_PAGE_QUESTION);
    expect(pushState).toHaveBeenCalledTimes(2);
    expect(back).not.toHaveBeenCalled();
  });

  it("asks again on every press of back while leaving is declined", () => {
    renderHook(() => useBackButtonGuard(true));

    pressBack();
    pressBack();

    expect(confirm).toHaveBeenCalledTimes(2);
    expect(pushState).toHaveBeenCalledTimes(3);
  });

  it("leaves with one more step back when leaving is confirmed", () => {
    confirm.mockReturnValue(true);
    renderHook(() => useBackButtonGuard(true));

    pressBack();

    expect(back).toHaveBeenCalledTimes(1);
    expect(pushState).toHaveBeenCalledTimes(1);
    // The guard is gone, so the extra step back is passed on without a question.
    pressBack();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("steps over the guard without asking once the log out button has confirmed leaving", () => {
    renderHook(() => useBackButtonGuard(true));
    setUnsavedChanges(false);

    pressBack();

    expect(confirm).not.toHaveBeenCalled();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("steps over the guard without asking once the input has been saved", () => {
    const { rerender } = renderHook(({ active }) => useBackButtonGuard(active), {
      initialProps: { active: true },
    });
    setUnsavedChanges(false);
    rerender({ active: false });

    // The entry is not removed on saving, so that a value being typed cannot make history jump.
    expect(back).not.toHaveBeenCalled();
    pressBack();

    expect(confirm).not.toHaveBeenCalled();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("does not push a second entry when the input flips back and forth", () => {
    const { rerender } = renderHook(({ active }) => useBackButtonGuard(active), {
      initialProps: { active: true },
    });

    rerender({ active: false });
    rerender({ active: true });

    expect(pushState).toHaveBeenCalledTimes(1);
    expect(back).not.toHaveBeenCalled();
  });

  it("marks the guard entry", () => {
    renderHook(() => useBackButtonGuard(true));

    expect(pushState).toHaveBeenCalledWith(expect.objectContaining({ agipulsBackGuard: true }), "", expect.any(String));
  });

  it("steps on to the page's own entry when it opens on a guard entry left behind", () => {
    window.history.replaceState({ agipulsBackGuard: true }, "");
    try {
      renderHook(() => useBackButtonGuard(false));

      expect(back).toHaveBeenCalledTimes(1);
    } finally {
      window.history.replaceState(null, "");
    }
  });

  it("does not step on when it opens on an ordinary entry", () => {
    renderHook(() => useBackButtonGuard(false));

    expect(back).not.toHaveBeenCalled();
  });

  it("steps on only once when the mount effect runs twice", () => {
    window.history.replaceState({ agipulsBackGuard: true }, "");
    try {
      renderHook(() => useBackButtonGuard(false), { reactStrictMode: true });

      expect(back).toHaveBeenCalledTimes(1);
    } finally {
      window.history.replaceState(null, "");
    }
  });

  it("pushes only one guard entry when strict mode runs the effect twice", () => {
    renderHook(() => useBackButtonGuard(true), { reactStrictMode: true });

    expect(pushState).toHaveBeenCalledTimes(1);
  });

  it("stops listening when the page is unmounted", () => {
    const { unmount } = renderHook(() => useBackButtonGuard(true));

    unmount();
    pressBack();

    expect(confirm).not.toHaveBeenCalled();
  });
});

// The tests above replace history.pushState and history.back. These use the real history of jsdom,
// whose traversals run asynchronously, to check that the entries end up where the hook intends.
describe("useBackButtonGuard with the real history", () => {
  const prev = { entry: "prev" };
  const page = { entry: "page" };

  function currentEntry() {
    return window.history.state?.entry;
  }

  // History is now [prev, page], standing on the page.
  beforeEach(() => {
    window.history.replaceState(prev, "");
    window.history.pushState(page, "");
    setUnsavedChanges(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setUnsavedChanges(false);
  });

  it("stays on the page, with the guard back on top, when leaving is declined", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderHook(() => useBackButtonGuard(true));
    const length = window.history.length;
    expect(window.history.state).toMatchObject({ entry: "page", agipulsBackGuard: true });

    window.history.back();

    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(window.history.state).toMatchObject({ entry: "page", agipulsBackGuard: true });
    expect(window.history.length).toBe(length);
  });

  it("leaves the page with a single press of back when leaving is confirmed", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderHook(() => useBackButtonGuard(true));

    window.history.back();

    await waitFor(() => expect(currentEntry()).toBe("prev"));
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("leaves the page with a single press of back, and no question, once the time is saved", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderHook(() => useBackButtonGuard(true));
    setUnsavedChanges(false);

    window.history.back();

    await waitFor(() => expect(currentEntry()).toBe("prev"));
    expect(confirm).not.toHaveBeenCalled();
  });

  it("steps on to the page's own entry when the page is opened on a guard entry left behind", async () => {
    window.history.pushState({ ...page, agipulsBackGuard: true }, "");
    expect(window.history.state).toMatchObject({ agipulsBackGuard: true });

    renderHook(() => useBackButtonGuard(false));

    await waitFor(() => expect(window.history.state).toEqual(page));
  });
});
