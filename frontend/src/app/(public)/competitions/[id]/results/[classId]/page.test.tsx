import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import ClassResultsPage from "./page";
import { ApiError, apiFetch } from "@/lib/api";
import { AWARD_RULE, UNSET_AWARD, type AwardSettingDto } from "@/lib/awards";
import { RESULTS_POLL_INTERVAL_MS, type PublicUpNextEntryDto } from "@/lib/publicResults";

const params = vi.hoisted(() => ({ classId: "class-1" }));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "wrong-competition", classId: params.classId }),
}));

// The switcher fetches the competition's classes itself, and has its own tests. Here it only has to be in place.
vi.mock("@/components/ClassSwitcher", () => ({
  default: ({ competitionId, currentClassId }: { competitionId: string; currentClassId: string }) => (
    <div data-testid="class-switcher">{`${competitionId}/${currentClassId}`}</div>
  ),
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

const nextUp: PublicUpNextEntryDto[] = [
  { entryId: "n1", startNumber: 3, dogName: "Molly", handlerName: "Sara Svensson" },
  { entryId: "n2", startNumber: 4, dogName: "Fido", handlerName: "Olof Olsson" },
  { entryId: "n3", startNumber: 5, dogName: "Luna", handlerName: "Lena Larsson" },
];

function results({
  status = 3,
  timeTaken = true,
  resultsMayChange,
  upNext = [],
  latestEntryId = null,
  prize = UNSET_AWARD,
  rosette = UNSET_AWARD,
}: {
  status?: number;
  timeTaken?: boolean;
  resultsMayChange?: boolean;
  upNext?: PublicUpNextEntryDto[];
  latestEntryId?: string | null;
  prize?: AwardSettingDto;
  rosette?: AwardSettingDto;
} = {}) {
  return {
    upNext,
    latestEntryId,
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
      prize,
      rosette,
    },
    entries: [
      {
        entryId: "e1", startNumber: 2, dogName: "Rex", dogBreed: "Border Collie", handlerName: "Anna Andersson",
        state: 0, placement: 1, timeSeconds: timeTaken ? 36.75 : null, courseFaultPoints: 5, timeFaults: timeTaken ? 1.25 : 0,
        totalFaults: timeTaken ? 6.25 : 5, hasPrize: false, hasRosette: false,
      },
      {
        entryId: "e2", startNumber: 1, dogName: "Buster", dogBreed: "", handlerName: "Erik Eriksson", state: 1, ...noScore,
        hasPrize: false, hasRosette: false,
      },
    ],
  };
}

describe("ClassResultsPage", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
    params.classId = "class-1";
  });

  it("shows placement, time and faults for a ranked run", async () => {
    vi.mocked(apiFetch).mockResolvedValue(results());

    renderPage();

    const row = await screen.findByRole("row", { name: /Rex/ });
    expect(row).toHaveTextContent("36,75 s");
    expect(row).toHaveTextContent("6,25");
    expect(row).toHaveTextContent("Banfel 5,00 · Tidsfel 1,25");
  });

  it("says that the results of a finished class are final", async () => {
    vi.mocked(apiFetch).mockResolvedValue(results({ status: 3 }));

    renderPage();

    expect(await screen.findByText("Klassen är avslutad. Resultaten är slutgiltiga.")).toBeInTheDocument();
    expect(screen.queryByText(/Klassen pågår/)).not.toBeInTheDocument();
  });

  it("does not call the results final while the class is running", async () => {
    vi.mocked(apiFetch).mockResolvedValue(results({ status: 2 }));

    renderPage();

    await screen.findByText(/Klassen pågår/);
    expect(screen.queryByText(/slutgiltiga/)).not.toBeInTheDocument();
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

  describe("up next and latest result", () => {
    it("lists who is up next with start number, dog and handler", async () => {
      vi.mocked(apiFetch).mockResolvedValue(results({ status: 2, upNext: nextUp }));

      renderPage();

      const items = within(await screen.findByRole("list", { name: "Näst på tur" })).getAllByRole("listitem");
      expect(items).toHaveLength(3);
      expect(items[0]).toHaveTextContent("3");
      expect(items[0]).toHaveTextContent("Molly");
      expect(items[0]).toHaveTextContent("Sara Svensson");
      expect(items[2]).toHaveTextContent("Luna");
      expect(screen.getByRole("heading", { name: "Näst på tur" })).toBeInTheDocument();
    });

    it("marks the latest result in the results table instead of showing it twice", async () => {
      vi.mocked(apiFetch).mockResolvedValue(results({ status: 2, latestEntryId: "e1" }));

      renderPage();

      const table = await screen.findByRole("table");
      expect(screen.getAllByRole("table")).toHaveLength(1);
      expect(screen.getAllByText("Rex")).toHaveLength(1);
      expect(within(table).getByRole("row", { name: /Rex/ })).toHaveTextContent("Senaste");
      expect(within(table).getByRole("row", { name: /Rex/ })).toHaveTextContent("36,75 s");
      expect(within(table).getByRole("row", { name: /Buster/ })).not.toHaveTextContent("Senaste");
      expect(screen.queryByRole("heading", { name: "Senaste resultat" })).not.toBeInTheDocument();
    });

    it("marks a disqualified latest result and keeps it labelled as disqualified", async () => {
      vi.mocked(apiFetch).mockResolvedValue(results({ status: 2, latestEntryId: "e2" }));

      renderPage();

      const row = await screen.findByRole("row", { name: /Buster/ });
      expect(row).toHaveTextContent("Senaste");
      expect(row).toHaveTextContent("Diskvalificerad");
    });

    it("shows no extra block or heading when there is nothing to show", async () => {
      vi.mocked(apiFetch).mockResolvedValue(results({ status: 2 }));

      renderPage();

      await screen.findByRole("table");
      expect(screen.queryByRole("heading", { name: "Näst på tur" })).not.toBeInTheDocument();
      expect(screen.queryByText("Senaste")).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Resultat" })).not.toBeInTheDocument();
    });

    it("goes from the heading and the running notice to the class switcher, then up next, then the table", async () => {
      vi.mocked(apiFetch).mockResolvedValue(results({ status: 2, upNext: nextUp }));

      renderPage();

      const table = await screen.findByRole("table");
      const switcher = screen.getByTestId("class-switcher");
      const title = screen.getByRole("heading", { level: 1 });
      const upNext = screen.getByRole("list", { name: "Näst på tur" });
      const heading = screen.getByRole("heading", { name: "Resultat" });

      const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      const notice = screen.getByText("Klassen pågår. Placeringarna kan ändras.");
      expect(before(title, notice)).toBe(true);
      expect(before(notice, switcher)).toBe(true);
      expect(before(switcher, upNext)).toBe(true);
      expect(before(upNext, heading)).toBe(true);
      expect(before(heading, table)).toBe(true);
    });

    it("shows the up-next dogs even before the first result is in", async () => {
      const noResults = { ...results({ status: 2, upNext: nextUp }), entries: [] };
      vi.mocked(apiFetch).mockResolvedValue(noResults);

      renderPage();

      expect(await screen.findByText("Molly")).toBeInTheDocument();
      expect(screen.getByText("Inga resultat att visa.")).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Resultat" })).not.toBeInTheDocument();
    });

    it("shows a dash for a dog without a start number", async () => {
      const upNext = [{ ...nextUp[0], startNumber: null }];
      vi.mocked(apiFetch).mockResolvedValue(results({ status: 2, upNext }));

      renderPage();

      expect(await screen.findByRole("listitem")).toHaveTextContent("–");
    });
  });

  describe("row tones", () => {
    it("marks the runs that are over while the class is running, and a disqualified run", async () => {
      vi.mocked(apiFetch).mockResolvedValue(results({ status: 2 }));

      renderPage();

      expect(await screen.findByRole("row", { name: /Rex/ })).toHaveAttribute("data-tone", "finished");
      expect(screen.getByRole("row", { name: /Buster/ })).toHaveAttribute("data-tone", "disqualified");
    });

    it("keeps the latest run apart from the finished ones, with a label", async () => {
      vi.mocked(apiFetch).mockResolvedValue(results({ status: 2, latestEntryId: "e1" }));

      renderPage();

      const row = await screen.findByRole("row", { name: /Rex/ });
      expect(row).toHaveAttribute("data-tone", "latest");
      expect(within(row).getByText("Senaste")).toBeInTheDocument();
    });

    it("leaves a finished class plain apart from the disqualified run", async () => {
      vi.mocked(apiFetch).mockResolvedValue(results({ status: 3 }));

      renderPage();

      expect(await screen.findByRole("row", { name: /Rex/ })).toHaveAttribute("data-tone", "plain");
      expect(screen.getByRole("row", { name: /Buster/ })).toHaveAttribute("data-tone", "disqualified");
    });
  });

  describe("prizes and rosettes", () => {
    const top3: AwardSettingDto = { rule: AWARD_RULE.Top3, count: null, clearOnly: false };
    const allFinished: AwardSettingDto = { rule: AWARD_RULE.AllFinished, count: null, clearOnly: false };

    function withAwards(awards: { hasPrize: boolean; hasRosette: boolean }, options = {}) {
      const data = results({ status: 3, prize: top3, rosette: allFinished, ...options });
      data.entries[0] = { ...data.entries[0], ...awards };
      return data;
    }

    it("marks a dog that gets a prize and a rosette with a label for each", async () => {
      vi.mocked(apiFetch).mockResolvedValue(withAwards({ hasPrize: true, hasRosette: true }));

      renderPage();

      const row = await screen.findByRole("row", { name: /Rex/ });
      expect(within(row).getByText("Pris")).toBeInTheDocument();
      expect(within(row).getByText("Rosett")).toBeInTheDocument();
    });

    it("marks only the award the dog gets", async () => {
      vi.mocked(apiFetch).mockResolvedValue(withAwards({ hasPrize: false, hasRosette: true }));

      renderPage();

      const row = await screen.findByRole("row", { name: /Rex/ });
      expect(within(row).getByText("Rosett")).toBeInTheDocument();
      expect(within(row).queryByText("Pris")).not.toBeInTheDocument();
    });

    it("marks no dog that gets nothing", async () => {
      vi.mocked(apiFetch).mockResolvedValue(withAwards({ hasPrize: true, hasRosette: true }));

      renderPage();

      const row = await screen.findByRole("row", { name: /Buster/ });
      expect(within(row).queryByText("Pris")).not.toBeInTheDocument();
      expect(within(row).queryByText("Rosett")).not.toBeInTheDocument();
    });

    it("says who gets what once the class is finished", async () => {
      vi.mocked(apiFetch).mockResolvedValue(withAwards({ hasPrize: false, hasRosette: false }));

      renderPage();

      expect(await screen.findByText("Pris: Topp 3")).toBeInTheDocument();
      expect(screen.getByText("Rosett: Alla i mål")).toBeInTheDocument();
    });

    it("leaves the rules out while the class is running, since nothing is given yet", async () => {
      vi.mocked(apiFetch).mockResolvedValue(results({ status: 2, prize: top3, rosette: allFinished }));

      renderPage();

      await screen.findByRole("table");
      expect(screen.queryByText(/Pris:/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Rosett:/)).not.toBeInTheDocument();
    });

    it("shows only the rule that is set", async () => {
      vi.mocked(apiFetch).mockResolvedValue(results({ status: 3, prize: top3 }));

      renderPage();

      expect(await screen.findByText("Pris: Topp 3")).toBeInTheDocument();
      expect(screen.queryByText(/Rosett:/)).not.toBeInTheDocument();
    });

    it("shows no rule line when the class gives no awards", async () => {
      vi.mocked(apiFetch).mockResolvedValue(results({ status: 3 }));

      renderPage();

      await screen.findByRole("table");
      expect(screen.queryByText(/Pris:/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Rosett:/)).not.toBeInTheDocument();
    });
  });

  describe("switching class", () => {
    function otherClass() {
      const other = results({ status: 3 });
      return { ...other, classInfo: { ...other.classInfo, judgeName: "Sven Svensson" }, entries: [other.entries[0]] };
    }

    // The second class never arrives, so what the page shows while waiting can be looked at.
    async function switchToClassThatIsLoading() {
      vi.mocked(apiFetch).mockResolvedValueOnce(results({ status: 3 })).mockReturnValue(new Promise(() => {}));
      const view = renderPage();
      await screen.findByRole("table");
      params.classId = "class-2";
      view.rerender(
        <SWRConfig value={{ provider: () => new Map() }}>
          <ClassResultsPage />
        </SWRConfig>,
      );
      return view;
    }

    it("keeps showing the previous class, dimmed and marked busy, until the new one has arrived", async () => {
      await switchToClassThatIsLoading();

      expect(screen.getByText("Rex")).toBeInTheDocument();
      expect(screen.queryByText("Laddar…")).not.toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("Laddar klassen…");
      expect(screen.getByTestId("class-switcher").closest("[aria-busy]")).toHaveAttribute("aria-busy", "true");
    });

    it("shows the new class, no longer busy, once it has arrived", async () => {
      vi.mocked(apiFetch).mockResolvedValueOnce(results({ status: 3 })).mockResolvedValue(otherClass());
      const view = renderPage();
      await screen.findByText("Kim Säfsten", { exact: false });
      params.classId = "class-2";
      view.rerender(
        <SWRConfig value={{ provider: () => new Map() }}>
          <ClassResultsPage />
        </SWRConfig>,
      );

      expect(await screen.findByText("Sven Svensson", { exact: false })).toBeInTheDocument();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(screen.getByTestId("class-switcher")).toHaveTextContent("comp-1/class-2");
      expect(screen.queryByText("Buster")).not.toBeInTheDocument();
    });

    it("shows the error, not the previous class, when the new class cannot be fetched", async () => {
      vi.mocked(apiFetch).mockResolvedValueOnce(results({ status: 3 })).mockRejectedValue(new ApiError(404, "not found"));
      const view = renderPage();
      await screen.findByRole("table");
      params.classId = "class-2";
      view.rerender(
        <SWRConfig value={{ provider: () => new Map() }}>
          <ClassResultsPage />
        </SWRConfig>,
      );

      expect(await screen.findByText("Det finns inga resultat för den här klassen än.")).toBeInTheDocument();
      expect(screen.queryByText("Rex")).not.toBeInTheDocument();
    });
  });

  describe("class switcher", () => {
    it("is given the competition the class belongs to and the class being shown", async () => {
      vi.mocked(apiFetch).mockResolvedValue(results());

      renderPage();

      expect(await screen.findByTestId("class-switcher")).toHaveTextContent("comp-1/class-1");
    });
  });

  describe("polling", () => {
    beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
    afterEach(() => vi.useRealTimers());

    it("moves the up-next list along at the next poll, and drops it when the class finishes", async () => {
      vi.mocked(apiFetch)
        .mockResolvedValueOnce(results({ status: 2, upNext: nextUp }))
        .mockResolvedValueOnce(results({ status: 2, upNext: nextUp.slice(1), latestEntryId: "e1" }))
        .mockResolvedValue(results({ status: 3 }));

      renderPage();
      expect(await screen.findByText("Molly")).toBeInTheDocument();

      await act(() => vi.advanceTimersByTimeAsync(RESULTS_POLL_INTERVAL_MS));
      await waitFor(() => expect(screen.queryByText("Molly")).not.toBeInTheDocument());
      expect(screen.getByText("Fido")).toBeInTheDocument();
      expect(screen.getByRole("row", { name: /Rex/ })).toHaveTextContent("Senaste");

      await act(() => vi.advanceTimersByTimeAsync(RESULTS_POLL_INTERVAL_MS));
      await waitFor(() => expect(screen.queryByText("Fido")).not.toBeInTheDocument());
      expect(screen.queryByText("Senaste")).not.toBeInTheDocument();
    });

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

    renderPage({ fallback: { "/api/public/classes/class-1/results": { ...results(), forClassId: "class-1" } } });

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
