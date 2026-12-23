import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import GuardedLink, { LEAVE_CLASS_QUESTION } from "./GuardedLink";
import { setHeldClass, setLockConfirmed } from "@/lib/classLock";
import { hasUnsavedChanges, LEAVE_PAGE_QUESTION, setUnsavedChanges } from "@/lib/unsavedChanges";
import { navigate } from "@/test/nextLink";

vi.mock("next/link", () => import("@/test/nextLink"));

// This device holds the lock of an open class.
function holdClass(classId = "class-1") {
  setHeldClass(classId);
  setLockConfirmed(classId, true);
}

describe("GuardedLink", () => {
  afterEach(() => {
    setUnsavedChanges(false);
    setHeldClass(null);
    navigate.mockReset();
    vi.restoreAllMocks();
  });

  async function clickLink(confirmLeavingClass = false) {
    render(
      <GuardedLink href="/secretary" confirmLeavingClass={confirmLeavingClass}>
        Välj klass
      </GuardedLink>,
    );
    await userEvent.setup().click(screen.getByRole("link", { name: "Välj klass" }));
  }

  it("navigates without asking when nothing is unsaved", async () => {
    const confirm = vi.spyOn(window, "confirm");

    await clickLink();

    expect(confirm).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/secretary");
  });

  it("stays on the page when the user does not want to lose unsaved input", async () => {
    setUnsavedChanges(true);
    vi.spyOn(window, "confirm").mockReturnValue(false);

    await clickLink();

    expect(navigate).not.toHaveBeenCalled();
    expect(hasUnsavedChanges()).toBe(true);
  });

  it("navigates when the user confirms losing unsaved input", async () => {
    setUnsavedChanges(true);
    vi.spyOn(window, "confirm").mockReturnValue(true);

    await clickLink();

    expect(navigate).toHaveBeenCalledWith("/secretary");
  });

  describe("with confirmLeavingClass", () => {
    it("asks before leaving a class this device has open", async () => {
      holdClass();
      const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);

      await clickLink(true);

      expect(confirm).toHaveBeenCalledExactlyOnceWith(LEAVE_CLASS_QUESTION);
      expect(navigate).toHaveBeenCalledWith("/secretary");
    });

    it("stays on the class when the question is declined", async () => {
      holdClass();
      vi.spyOn(window, "confirm").mockReturnValue(false);

      await clickLink(true);

      expect(navigate).not.toHaveBeenCalled();
    });

    it("asks only once when there is also an unsaved time", async () => {
      holdClass();
      setUnsavedChanges(true);
      const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);

      await clickLink(true);

      expect(confirm).toHaveBeenCalledExactlyOnceWith(LEAVE_PAGE_QUESTION);
      expect(navigate).toHaveBeenCalledWith("/secretary");
    });

    it("does not ask when no class is open", async () => {
      const confirm = vi.spyOn(window, "confirm");

      await clickLink(true);

      expect(confirm).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith("/secretary");
    });

    it("does not ask when this device is open on a class but does not hold its lock", async () => {
      setHeldClass("class-1"); // e.g. another device has the class
      const confirm = vi.spyOn(window, "confirm");

      await clickLink(true);

      expect(confirm).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith("/secretary");
    });

    it("does not ask about an open class unless asked to", async () => {
      holdClass();
      const confirm = vi.spyOn(window, "confirm");

      await clickLink();

      expect(confirm).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith("/secretary");
    });
  });
});
