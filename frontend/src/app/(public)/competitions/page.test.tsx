import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import CompetitionsPage from "./page";
import { apiFetch } from "@/lib/api";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

function renderPage() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <CompetitionsPage />
    </SWRConfig>,
  );
}

describe("CompetitionsPage", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("lists the upcoming competitions and links each to its classes", async () => {
    vi.mocked(apiFetch).mockResolvedValue([
      { id: "comp-1", name: "Klubbmästerskap", location: "Uppsala", date: "2026-12-20", contactEmail: "" },
    ]);

    renderPage();

    expect(await screen.findByRole("link", { name: /Klubbmästerskap/ })).toHaveAttribute("href", "/competitions/comp-1");
    expect(apiFetch).toHaveBeenCalledWith("/api/public/competitions");
    expect(screen.getByRole("link", { name: "← Idag" })).toHaveAttribute("href", "/");
  });

  it("says when there are no competitions", async () => {
    vi.mocked(apiFetch).mockResolvedValue([]);

    renderPage();

    expect(await screen.findByText("Inga tävlingar än.")).toBeInTheDocument();
  });

  it("shows an error when loading fails", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("offline"));

    renderPage();

    expect(await screen.findByText("Kunde inte ladda tävlingar.")).toBeInTheDocument();
  });
});
