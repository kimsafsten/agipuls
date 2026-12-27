import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import NavMenu from "./NavMenu";
import { LEAVE_CLASS_QUESTION } from "./GuardedLink";
import { setSession } from "@/lib/auth";
import { setHeldClass, setLockConfirmed } from "@/lib/classLock";
import { setUnsavedChanges } from "@/lib/unsavedChanges";
import { navigate } from "@/test/nextLink";

let pathname = "/";
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
}));

vi.mock("next/link", () => import("@/test/nextLink"));

// This device holds the lock of an open class.
function holdClass() {
  setHeldClass("class-1");
  setLockConfirmed("class-1", true);
}

describe("NavMenu", () => {
  afterEach(() => {
    pathname = "/";
    localStorage.clear();
    setUnsavedChanges(false);
    setHeldClass(null);
    navigate.mockReset();
    vi.restoreAllMocks();
  });

  function links() {
    return screen.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")]);
  }

  function currentLinks() {
    return screen
      .getAllByRole("link")
      .filter((link) => link.hasAttribute("aria-current"))
      .map((link) => [link.textContent, link.getAttribute("aria-current")]);
  }

  it("offers the competitions, the results and log in when signed out", () => {
    render(<NavMenu />);

    expect(screen.getByRole("navigation", { name: "Huvudmeny" })).toBeInTheDocument();
    expect(links()).toEqual([
      ["Tävlingar", "/competitions"],
      ["Resultat", "/results"],
      ["Logga in", "/login"],
    ]);
    expect(screen.queryByRole("button", { name: "Logga ut" })).not.toBeInTheDocument();
  });

  it("offers the admin pages, the public view and log out to an Admin", () => {
    setSession("abc123", "Admin");

    render(<NavMenu />);

    expect(links()).toEqual([
      ["Tävlingar", "/admin"],
      ["Sekreterarkonton", "/admin/settings"],
      ["Guide", "/guide"],
      ["Publik vy", "/"],
    ]);
    expect(screen.getByRole("button", { name: "Logga ut" })).toBeInTheDocument();
  });

  it("offers choosing a competition, the public view and log out to a Secretary", () => {
    setSession("abc123", "Secretary");

    render(<NavMenu />);

    expect(links()).toEqual([
      ["Välj tävling", "/secretary"],
      ["Guide", "/guide"],
      ["Publik vy", "/"],
    ]);
    expect(screen.getByRole("button", { name: "Logga ut" })).toBeInTheDocument();
  });

  it("is left out of the server render, where the session is not known", () => {
    expect(renderToString(<NavMenu />)).toBe("");
  });

  it.each([
    [null, "/competitions", "Tävlingar", "page"],
    [null, "/competitions/c1", "Tävlingar", "true"],
    [null, "/competitions/c1/classes/k1", "Tävlingar", "true"],
    [null, "/results", "Resultat", "page"],
    [null, "/competitions/c1/results", "Resultat", "true"],
    [null, "/competitions/c1/results/k1", "Resultat", "true"],
    [null, "/login", "Logga in", "page"],
    ["Admin", "/admin", "Tävlingar", "page"],
    ["Admin", "/admin/competitions/c1/entries", "Tävlingar", "true"],
    ["Admin", "/admin/settings", "Sekreterarkonton", "page"],
    ["Admin", "/guide", "Guide", "page"],
    ["Admin", "/competitions/c1/results", "Publik vy", "true"],
    ["Admin", "/results", "Publik vy", "true"],
    ["Secretary", "/secretary", "Välj tävling", "page"],
    ["Secretary", "/secretary/class-1", "Välj tävling", "true"],
    ["Secretary", "/guide", "Guide", "page"],
  ])("marks one link for %s on %s", (role, path, label, current) => {
    if (role) setSession("abc123", role);
    pathname = path;

    render(<NavMenu />);

    expect(currentLinks()).toEqual([[label, current]]);
  });

  it("asks before a menu link leaves a page with unsaved input", async () => {
    setSession("abc123", "Secretary");
    setUnsavedChanges(true);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<NavMenu />);

    await userEvent.setup().click(screen.getByRole("link", { name: "Publik vy" }));

    expect(confirm).toHaveBeenCalledOnce();
  });

  it.each(["Admin", "Secretary"])("asks before \"Publik vy\" leaves an open class for %s", async (role) => {
    setSession("abc123", role);
    holdClass();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<NavMenu />);

    await userEvent.setup().click(screen.getByRole("link", { name: "Publik vy" }));

    expect(confirm).toHaveBeenCalledExactlyOnceWith(LEAVE_CLASS_QUESTION);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("goes to the public view when leaving the open class is confirmed", async () => {
    setSession("abc123", "Secretary");
    holdClass();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<NavMenu />);

    await userEvent.setup().click(screen.getByRole("link", { name: "Publik vy" }));

    expect(navigate).toHaveBeenCalledWith("/");
  });

  it.each(["Admin", "Secretary"])("opens the guide in a new tab for %s, so that an open class is not left", (role) => {
    setSession("abc123", role);
    holdClass();
    render(<NavMenu />);

    const guide = screen.getByRole("link", { name: "Guide" });

    expect(guide).toHaveAttribute("target", "_blank");
    expect(guide).toHaveAttribute("rel", "noopener");
    expect(screen.getByRole("link", { name: "Publik vy" })).not.toHaveAttribute("target");
  });

  it("does not ask before \"Välj tävling\", the deliberate way back from a class", async () => {
    setSession("abc123", "Secretary");
    holdClass();
    const confirm = vi.spyOn(window, "confirm");
    render(<NavMenu />);

    await userEvent.setup().click(screen.getByRole("link", { name: "Välj tävling" }));

    expect(confirm).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/secretary");
  });
});
