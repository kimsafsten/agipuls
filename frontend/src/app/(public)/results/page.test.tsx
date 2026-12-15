import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import ResultsPage from "./page";
import { apiFetch } from "@/lib/api";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

function renderPage() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <ResultsPage />
    </SWRConfig>,
  );
}

describe("ResultsPage", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("lists the competitions with results and links each to its results", async () => {
    vi.mocked(apiFetch).mockResolvedValue([
      { id: "comp-2", name: "Höstträningen", location: "Göteborg", date: "2026-09-12", contactEmail: "" },
    ]);

    renderPage();

    expect(await screen.findByRole("link", { name: /Höstträningen/ })).toHaveAttribute(
      "href",
      "/competitions/comp-2/results",
    );
    expect(apiFetch).toHaveBeenCalledWith("/api/public/results");
    expect(screen.getByRole("link", { name: "← Idag" })).toHaveAttribute("href", "/");
  });

  it("says when there are no results", async () => {
    vi.mocked(apiFetch).mockResolvedValue([]);

    renderPage();

    expect(await screen.findByText("Inga resultat än.")).toBeInTheDocument();
  });

  it("shows an error when loading fails", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("offline"));

    renderPage();

    expect(await screen.findByText("Kunde inte ladda resultat.")).toBeInTheDocument();
  });
});
