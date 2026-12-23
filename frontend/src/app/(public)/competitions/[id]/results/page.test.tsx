import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

function competitionWith(classes: object[], resultsMayChange = true) {
  return {
    competition: {
      id: "comp-1",
      name: "Klubbmästerskap",
      location: "Uppsala",
      date: "2026-09-12",
      contactEmail: "info@klubben.se",
    },
    classes,
    resultsMayChange,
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

  it("marks a finished class with a lock next to its status, and a running one without", async () => {
    vi.mocked(apiFetch).mockResolvedValue(
      competitionWith([
        { id: "class-1", type: 0, level: 0, customLevelName: "", sizeCategory: 2, judgeName: "", status: 2 },
        { id: "class-2", type: 0, level: 0, customLevelName: "", sizeCategory: 3, judgeName: "", status: 3 },
      ]),
    );

    renderPage();

    const running = await screen.findByRole("link", { name: /Pågår/ });
    const finished = screen.getByRole("link", { name: /Avslutad/ });
    expect(running.querySelector("svg")).toBeNull();
    expect(finished.querySelector("svg")).not.toBeNull();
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

  // A class that has started but has no entries is left out too (#173), so "started" alone is not the whole rule.
  it("says that a class needs entries as well as a start to show up", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([]));

    renderPage();

    expect(
      await screen.findByText("Inga resultat än. En klass visas här när den har startat och har anmälda."),
    ).toBeInTheDocument();
  });

  describe("polling", () => {
    beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
    afterEach(() => vi.useRealTimers());

    const startedClass = {
      id: "class-1", type: 0, level: 0, customLevelName: "", sizeCategory: 2, judgeName: "", status: 2,
    };

    it("picks up a class that starts after the page was opened", async () => {
      vi.mocked(apiFetch).mockResolvedValueOnce(competitionWith([])).mockResolvedValue(competitionWith([startedClass]));

      renderPage();
      await screen.findByText(/Inga resultat än/);

      await act(() => vi.advanceTimersByTimeAsync(RESULTS_POLL_INTERVAL_MS));

      expect(await screen.findByRole("link", { name: /Blåbär/ })).toBeInTheDocument();
    });

    it("stops polling once the server says the results can no longer change", async () => {
      vi.mocked(apiFetch)
        .mockResolvedValueOnce(competitionWith([startedClass]))
        .mockResolvedValue(competitionWith([{ ...startedClass, status: 3 }], false));

      renderPage();
      await screen.findByText("Pågår");

      await act(() => vi.advanceTimersByTimeAsync(RESULTS_POLL_INTERVAL_MS));
      await screen.findByText("Avslutad");

      await act(() => vi.advanceTimersByTimeAsync(RESULTS_POLL_INTERVAL_MS * 3));
      expect(apiFetch).toHaveBeenCalledTimes(2);
    });

    it("does not poll a competition that is already over", async () => {
      vi.mocked(apiFetch).mockResolvedValue(competitionWith([{ ...startedClass, status: 3 }], false));

      renderPage();
      await screen.findByText("Avslutad");

      await act(() => vi.advanceTimersByTimeAsync(RESULTS_POLL_INTERVAL_MS * 3));

      expect(apiFetch).toHaveBeenCalledTimes(1);
    });
  });

  it("shows an error when loading fails", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("offline"));

    renderPage();

    expect(await screen.findByText("Kunde inte ladda tävlingen.")).toBeInTheDocument();
  });
});
