import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import ClassResultsPage from "./page";
import { ApiError, apiFetch } from "@/lib/api";
import { RESULTS_POLL_INTERVAL_MS } from "@/lib/publicResults";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "wrong-competition", classId: "class-1" }),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

function renderPage(config = {}) {
  return render(
    <SWRConfig value={{ provider: () => new Map(), ...config }}>
      <ClassResultsPage />
    </SWRConfig>,
  );
}

const noScore = { placement: null, timeSeconds: null, courseFaultPoints: null, timeFaults: null, totalFaults: null };

function results({ status = 3, timeTaken = true, resultsMayChange }: { status?: number; timeTaken?: boolean; resultsMayChange?: boolean } = {}) {
  return {
    classInfo: {
      type: 0,
      level: 0,
      customLevelName: "",
      sizeCategory: 2,
      judgeName: "Kim Säfsten",
      status,
      courseLength: 120,
      referenceTime: 35.5,
      competitionId: "comp-1",
      competitionName: "Klubbmästerskap",
      timeTaken,
      resultsMayChange: resultsMayChange ?? status === 2,
    },
    entries: [
      {
        entryId: "e1", startNumber: 2, dogName: "Rex", dogBreed: "Border Collie", handlerName: "Anna Andersson",
        state: 0, placement: 1, timeSeconds: timeTaken ? 36.75 : null, courseFaultPoints: 5, timeFaults: timeTaken ? 1.25 : 0,
        totalFaults: timeTaken ? 6.25 : 5,
      },
      { entryId: "e2", startNumber: 1, dogName: "Buster", dogBreed: "", handlerName: "Erik Eriksson", state: 1, ...noScore },
    ],
  };
}

describe("ClassResultsPage", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("shows placement, time and faults for a ranked run", async () => {
    vi.mocked(apiFetch).mockResolvedValue(results());

    renderPage();

    const row = await screen.findByRole("row", { name: /Rex/ });
    expect(row).toHaveTextContent("36,75 s");
    expect(row).toHaveTextContent("6,25");
    expect(row).toHaveTextContent("Banfel 5,00 · Tidsfel 1,25");
  });

  it("labels disqualified runs", async () => {
    vi.mocked(apiFetch).mockResolvedValue(results());

    renderPage();

    expect(await screen.findByRole("row", { name: /Buster/ })).toHaveTextContent("Diskvalificerad");
  });

  it("leaves out the time column when the class takes no time", async () => {
    vi.mocked(apiFetch).mockResolvedValue(results({ timeTaken: false }));

    renderPage();

    await screen.findByRole("table");
    expect(screen.queryByRole("columnheader", { name: "Tid" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Referenstid/)).not.toBeInTheDocument();
    expect(screen.getByText("Bana 120 m")).toBeInTheDocument();
  });

  it("warns that placements can change while the class is running", async () => {
    vi.mocked(apiFetch).mockResolvedValue(results({ status: 2 }));

    renderPage();

    expect(await screen.findByText("Klassen pågår. Placeringarna kan ändras.")).toBeInTheDocument();
  });

  describe("polling", () => {
    beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
    afterEach(() => vi.useRealTimers());

    it("fetches new results every 15 seconds while the class is running", async () => {
      const updated = results({ status: 2 });
      updated.entries[0].dogName = "Newcomer";
      vi.mocked(apiFetch).mockResolvedValueOnce(results({ status: 2 })).mockResolvedValue(updated);

      renderPage();
      await screen.findByRole("row", { name: /Rex/ });

      await act(() => vi.advanceTimersByTimeAsync(RESULTS_POLL_INTERVAL_MS));

      expect(await screen.findByRole("row", { name: /Newcomer/ })).toBeInTheDocument();
      expect(apiFetch).toHaveBeenCalledTimes(2);
    });

    it("does not poll a class that is finished", async () => {
      vi.mocked(apiFetch).mockResolvedValue(results({ status: 3 }));

      renderPage();
      await screen.findByRole("table");

      await act(() => vi.advanceTimersByTimeAsync(RESULTS_POLL_INTERVAL_MS * 3));

      expect(apiFetch).toHaveBeenCalledTimes(1);
    });

    it("does not poll a class left running on an old competition", async () => {
      vi.mocked(apiFetch).mockResolvedValue(results({ status: 2, resultsMayChange: false }));

      renderPage();
      await screen.findByRole("table");

      await act(() => vi.advanceTimersByTimeAsync(RESULTS_POLL_INTERVAL_MS * 3));

      expect(apiFetch).toHaveBeenCalledTimes(1);
    });

    it("keeps the old results and polls on after a failed refresh", async () => {
      vi.mocked(apiFetch)
        .mockResolvedValueOnce(results({ status: 2 }))
        .mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValue(results({ status: 3 }));

      renderPage();
      await screen.findByRole("row", { name: /Rex/ });

      await act(() => vi.advanceTimersByTimeAsync(RESULTS_POLL_INTERVAL_MS));
      expect(await screen.findByText(/Kunde inte uppdatera/)).toBeInTheDocument();
      expect(screen.getByRole("row", { name: /Rex/ })).toBeInTheDocument();

      await act(() => vi.advanceTimersByTimeAsync(RESULTS_POLL_INTERVAL_MS));
      await waitFor(() => expect(screen.queryByText(/Kunde inte uppdatera/)).not.toBeInTheDocument());
      expect(screen.queryByText(/Klassen pågår/)).not.toBeInTheDocument();
    });

    it("stops polling and drops the running notice once the class finishes", async () => {
      vi.mocked(apiFetch).mockResolvedValueOnce(results({ status: 2 })).mockResolvedValue(results({ status: 3 }));

      renderPage();
      await screen.findByText("Klassen pågår. Placeringarna kan ändras.");

      await act(() => vi.advanceTimersByTimeAsync(RESULTS_POLL_INTERVAL_MS));
      await waitFor(() => expect(screen.queryByText(/Klassen pågår/)).not.toBeInTheDocument());

      await act(() => vi.advanceTimersByTimeAsync(RESULTS_POLL_INTERVAL_MS * 3));
      expect(apiFetch).toHaveBeenCalledTimes(2);
    });
  });

  it("links back to the competition the class belongs to", async () => {
    vi.mocked(apiFetch).mockResolvedValue(results());

    renderPage();

    expect(await screen.findByRole("link", { name: /Alla klasser/ })).toHaveAttribute(
      "href",
      "/competitions/comp-1/results",
    );
  });

  it("says so when shown results could not be updated", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("offline"));

    renderPage({ fallback: { "/api/public/classes/class-1/results": results() } });

    expect(await screen.findByRole("status")).toHaveTextContent("Resultaten kan vara inaktuella");
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("keeps showing the error while it retries", async () => {
    vi.mocked(apiFetch)
      .mockRejectedValueOnce(new Error("offline"))
      .mockReturnValue(new Promise(() => {}));

    renderPage({ errorRetryInterval: 1 });

    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Kunde inte ladda resultaten.")).toBeInTheDocument();
  });

  it("does not keep asking for a class that has no results", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new ApiError(404, "Not Found"));

    renderPage({ errorRetryInterval: 1 });

    await screen.findByText("Det finns inga resultat för den här klassen än.");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });

  it("explains that a class without results has none yet", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new ApiError(404, "Not Found"));

    renderPage();

    expect(await screen.findByText("Det finns inga resultat för den här klassen än.")).toBeInTheDocument();
  });
});
