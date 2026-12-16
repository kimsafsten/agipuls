import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LogoutButton from "./LogoutButton";
import { getRole, getToken, setSession } from "@/lib/auth";
import { setHeldClass } from "@/lib/classLock";
import { hasUnsavedChanges, setUnsavedChanges } from "@/lib/unsavedChanges";

describe("LogoutButton", () => {
  afterEach(() => {
    localStorage.clear();
    setUnsavedChanges(false);
    setHeldClass(null);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function stubNavigation() {
    const assign = vi.fn();
    vi.stubGlobal("location", { assign });
    return assign;
  }

  async function clickLogout() {
    await userEvent.setup().click(screen.getByRole("button", { name: "Logga ut" }));
  }

  it("is not shown when there is no session", () => {
    render(<LogoutButton />);

    expect(screen.queryByRole("button", { name: "Logga ut" })).not.toBeInTheDocument();
  });

  it.each(["Admin", "Secretary"])("clears the session and goes to /login for %s", async (role) => {
    setSession("abc123", role);
    const assign = stubNavigation();
    const confirm = vi.spyOn(window, "confirm");
    render(<LogoutButton />);

    await clickLogout();

    expect(getToken()).toBeNull();
    expect(getRole()).toBeNull();
    expect(assign).toHaveBeenCalledWith("/login");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("releases the class lock while the session can still be used", async () => {
    setSession("abc123", "Secretary");
    setHeldClass("class-1");
    stubNavigation();
    const fetch = vi.fn<typeof window.fetch>(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetch);
    render(<LogoutButton />);

    await clickLogout();

    const [url, options] = fetch.mock.calls[0];
    expect(url).toContain("/api/classes/class-1/lock");
    expect(options?.method).toBe("DELETE");
    expect(new Headers(options?.headers).get("Authorization")).toBe("Bearer abc123");
  });

  it("stays signed in when the user does not want to lose unsaved input", async () => {
    setSession("abc123", "Secretary");
    setUnsavedChanges(true);
    const assign = stubNavigation();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<LogoutButton />);

    await clickLogout();

    expect(getToken()).toBe("abc123");
    expect(assign).not.toHaveBeenCalled();
    expect(hasUnsavedChanges()).toBe(true);
  });

  it("logs out when the user confirms losing unsaved input", async () => {
    setSession("abc123", "Secretary");
    setUnsavedChanges(true);
    const assign = stubNavigation();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<LogoutButton />);

    await clickLogout();

    expect(getToken()).toBeNull();
    expect(assign).toHaveBeenCalledWith("/login");
    // Cleared so that the beforeunload warning does not ask again.
    expect(hasUnsavedChanges()).toBe(false);
  });
});
