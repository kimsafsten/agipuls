import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import CompetitionResultsPage from "./page";
import { apiFetch } from "@/lib/api";
import { RESULTS_POLL_INTERVAL_MS } from "@/lib/publicResults";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "comp-1" }),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

function renderPage() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <CompetitionResultsPage />
    </SWRConfig>,
  );
}

function competitionWith(classes: object[]) {
  return {
    competition: {
      id: "comp-1",
      name: "Klubbmästerskap",
      location: "Uppsala",
      date: "2026-09-12",
      contactEmail: "info@klubben.se",
    },
    classes,
  };
}

describe("CompetitionResultsPage", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("links each class to its results and shows the contact address", async () => {
    vi.mocked(apiFetch).mockResolvedValue(
      competitionWith([
        { id: "class-1", type: 0, level: 0, customLevelName: "", sizeCategory: 2, judgeName: "", status: 2 },
      ]),
    );

    renderPage();

    expect(await screen.findByRole("link", { name: /Blåbär/ })).toHaveAttribute(
      "href",
      "/competitions/comp-1/results/class-1",
    );
    expect(screen.getByRole("link", { name: "info@klubben.se" })).toHaveAttribute("href", "mailto:info@klubben.se");
  });

  it("links back to the list of all results", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([]));

    renderPage();

    expect(await screen.findByRole("link", { name: "← Alla resultat" })).toHaveAttribute("href", "/results");
  });

  it("explains why there are no classes yet", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([]));

    renderPage();

    expect(await screen.findByText(/Inga resultat än/)).toBeInTheDocument();
  });

  it("picks up a class that starts after the page was opened", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.mocked(apiFetch)
        .mockResolvedValueOnce(competitionWith([]))
        .mockResolvedValue(
          competitionWith([
            { id: "class-1", type: 0, level: 0, customLevelName: "", sizeCategory: 2, judgeName: "", status: 2 },
          ]),
        );

      renderPage();
      await screen.findByText(/Inga resultat än/);

      await act(() => vi.advanceTimersByTimeAsync(RESULTS_POLL_INTERVAL_MS));

      expect(await screen.findByRole("link", { name: /Blåbär/ })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows an error when loading fails", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("offline"));

    renderPage();

    expect(await screen.findByText("Kunde inte ladda tävlingen.")).toBeInTheDocument();
  });
});
