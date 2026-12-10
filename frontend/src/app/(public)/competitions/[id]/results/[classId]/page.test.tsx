import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import ClassResultsPage from "./page";
import { ApiError, apiFetch } from "@/lib/api";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "comp-1", classId: "class-1" }),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

function renderPage() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <ClassResultsPage />
    </SWRConfig>,
  );
}

const noScore = { placement: null, timeSeconds: null, courseFaultPoints: null, timeFaults: null, totalFaults: null };

function results({ status = 3, timeTaken = true } = {}) {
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
    },
    entries: [
      {
        entryId: "e1", startNumber: 2, dogName: "Rex", dogBreed: "Border Collie", handlerName: "Anna Andersson",
        state: 0, placement: 1, timeSeconds: timeTaken ? 36.75 : null, courseFaultPoints: 5, timeFaults: timeTaken ? 1.25 : 0,
        totalFaults: timeTaken ? 6.25 : 5,
      },
      { entryId: "e2", startNumber: 1, dogName: "Buster", dogBreed: "", handlerName: "Erik Eriksson", state: 1, ...noScore },
      { entryId: "e3", startNumber: 3, dogName: "Bella", dogBreed: "", handlerName: "Bo Berg", state: 2, ...noScore },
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

  it("labels disqualified and unfinished runs", async () => {
    vi.mocked(apiFetch).mockResolvedValue(results());

    renderPage();

    expect(await screen.findByRole("row", { name: /Buster/ })).toHaveTextContent("Diskvalificerad");
    expect(screen.getByRole("row", { name: /Bella/ })).toHaveTextContent("Ej klar");
  });

  it("leaves out the time column when the class takes no time", async () => {
    vi.mocked(apiFetch).mockResolvedValue(results({ timeTaken: false }));

    renderPage();

    await screen.findByRole("table");
    expect(screen.queryByRole("columnheader", { name: "Tid" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Referenstid/)).not.toBeInTheDocument();
  });

  it("warns that placements can change while the class is running", async () => {
    vi.mocked(apiFetch).mockResolvedValue(results({ status: 2 }));

    renderPage();

    expect(await screen.findByText("Klassen pågår. Placeringarna kan ändras.")).toBeInTheDocument();
  });

  it("explains that a class without results has none yet", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new ApiError(404, "Not Found"));

    renderPage();

    expect(await screen.findByText("Det finns inga resultat för den här klassen än.")).toBeInTheDocument();
  });
});
