import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import GuardedLink from "./GuardedLink";
import { hasUnsavedChanges, setUnsavedChanges } from "@/lib/unsavedChanges";
import { navigate } from "@/test/nextLink";

vi.mock("next/link", () => import("@/test/nextLink"));

describe("GuardedLink", () => {
  afterEach(() => {
    setUnsavedChanges(false);
    navigate.mockReset();
    vi.restoreAllMocks();
  });

  async function clickLink() {
    render(<GuardedLink href="/secretary">Välj klass</GuardedLink>);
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
});
