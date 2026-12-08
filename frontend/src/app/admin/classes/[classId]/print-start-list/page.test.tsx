import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import PrintStartListPage from "./page";
import { apiFetch } from "@/lib/api";

function renderPage() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <PrintStartListPage />
    </SWRConfig>,
  );
}

vi.mock("next/navigation", () => ({
  useParams: () => ({ classId: "class-1" }),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

const startList = {
  classInfo: {
    type: 0,
    level: 0,
    customLevelName: "",
    sizeCategory: 2,
    judgeName: "Kim Säfsten",
    status: 1,
    competitionId: "comp-1",
    competitionName: "Club Championship",
  },
  entries: [
    { entryId: "e1", startNumber: 1, dogName: "Buster", dogBreed: "", handlerName: "Erik Eriksson" },
    { entryId: "e2", startNumber: 2, dogName: "Rex", dogBreed: "Border Collie", handlerName: "Anna Andersson" },
  ],
};

describe("PrintStartListPage", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("shows a loading message while fetching", () => {
    vi.mocked(apiFetch).mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(screen.getByText(/laddar/i)).toBeInTheDocument();
  });

  it("shows an error message when the fetch fails", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("boom"));

    renderPage();

    expect(await screen.findByText(/kunde inte ladda startlistan/i)).toBeInTheDocument();
  });

  it("shows the competition, class and judge, and the entries in order", async () => {
    vi.mocked(apiFetch).mockResolvedValue(startList);

    renderPage();

    expect(await screen.findByText("Club Championship")).toBeInTheDocument();
    expect(screen.getByText(/a · blåbär · m/i)).toBeInTheDocument();
    expect(screen.getByText(/kim säfsten/i)).toBeInTheDocument();
    expect(screen.getByText("Buster")).toBeInTheDocument();
    expect(screen.getByText("Rex")).toBeInTheDocument();
    expect(screen.getByText("Border Collie")).toBeInTheDocument();
  });

  it("shows a message when the class has no entries", async () => {
    vi.mocked(apiFetch).mockResolvedValue({ ...startList, entries: [] });

    renderPage();

    expect(await screen.findByText(/inga anmälningar/i)).toBeInTheDocument();
  });

  it("links back to the competition the class belongs to", async () => {
    vi.mocked(apiFetch).mockResolvedValue(startList);

    renderPage();

    expect(await screen.findByRole("link", { name: /tillbaka till tävlingen/i })).toHaveAttribute(
      "href",
      "/admin/competitions/comp-1",
    );
  });
});
