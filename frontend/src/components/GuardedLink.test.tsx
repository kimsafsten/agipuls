import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import GuardedLink, { LEAVE_CLASS_QUESTION } from "./GuardedLink";
import { setHeldClass } from "@/lib/classLock";
import { LEAVE_PAGE_QUESTION } from "@/lib/unsavedChanges";
import { hasUnsavedChanges, setUnsavedChanges } from "@/lib/unsavedChanges";
import { navigate } from "@/test/nextLink";

vi.mock("next/link", () => import("@/test/nextLink"));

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
      setHeldClass("class-1");
      const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);

      await clickLink(true);

      expect(confirm).toHaveBeenCalledExactlyOnceWith(LEAVE_CLASS_QUESTION);
      expect(navigate).toHaveBeenCalledWith("/secretary");
    });

    it("stays on the class when the question is declined", async () => {
      setHeldClass("class-1");
      vi.spyOn(window, "confirm").mockReturnValue(false);

      await clickLink(true);

      expect(navigate).not.toHaveBeenCalled();
    });

    it("asks only once when there is also an unsaved time", async () => {
      setHeldClass("class-1");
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
  });

  it("does not ask about an open class unless asked to", async () => {
    setHeldClass("class-1");
    const confirm = vi.spyOn(window, "confirm");

    await clickLink();

    expect(confirm).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/secretary");
  });
});
