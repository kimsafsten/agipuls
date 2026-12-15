import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import Home from "./page";
import { apiFetch } from "@/lib/api";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

function renderPage() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <Home />
    </SWRConfig>,
  );
}

const today = { id: "comp-1", name: "Klubbmästerskap", location: "Uppsala", date: "2026-12-15", contactEmail: "" };

describe("Home", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("asks for the competitions that run today", async () => {
    vi.mocked(apiFetch).mockResolvedValue([today]);

    renderPage();

    await screen.findByRole("heading", { name: "Klubbmästerskap" });
    expect(apiFetch).toHaveBeenCalledWith("/api/public/competitions/today");
  });

  it("links each competition of the day to its start lists and its results", async () => {
    vi.mocked(apiFetch).mockResolvedValue([today]);

    renderPage();

    expect(await screen.findByRole("link", { name: /Startlistor/ })).toHaveAttribute("href", "/competitions/comp-1");
    expect(screen.getByRole("link", { name: /^Resultat/ })).toHaveAttribute("href", "/competitions/comp-1/results");
  });

  it("names the competition in each button, so several of the day can be told apart", async () => {
    vi.mocked(apiFetch).mockResolvedValue([today, { ...today, id: "comp-2", name: "Kvällsträningen" }]);

    renderPage();

    expect(await screen.findByRole("link", { name: "Startlistor för Kvällsträningen" })).toHaveAttribute(
      "href",
      "/competitions/comp-2",
    );
    expect(screen.getByRole("link", { name: "Resultat för Klubbmästerskap" })).toBeInTheDocument();
  });

  it("says when nothing runs today, and still links to the full lists", async () => {
    vi.mocked(apiFetch).mockResolvedValue([]);

    renderPage();

    expect(await screen.findByText("Inga tävlingar idag.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Alla tävlingar" })).toHaveAttribute("href", "/competitions");
    expect(screen.getByRole("link", { name: "Alla resultat" })).toHaveAttribute("href", "/results");
  });

  it("shows an error when loading fails", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("offline"));

    renderPage();

    expect(await screen.findByText("Kunde inte ladda dagens tävlingar.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Alla tävlingar" })).toBeInTheDocument();
  });
});
