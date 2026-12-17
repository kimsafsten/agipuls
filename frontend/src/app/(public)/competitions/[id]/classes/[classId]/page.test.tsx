import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import ClassStartListPage from "./page";
import { ApiError, apiFetch } from "@/lib/api";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "wrong-competition", classId: "class-1" }),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

function renderPage() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <ClassStartListPage />
    </SWRConfig>,
  );
}

function startList({ published = true, entries = true } = {}) {
  return {
    classInfo: {
      type: 0,
      level: 0,
      customLevelName: "",
      sizeCategory: 2,
      judgeName: "Kim Säfsten",
      status: published ? 1 : 0,
      competitionId: "comp-1",
      competitionName: "Klubbmästerskap",
    },
    startListPublished: published,
    entries: entries
      ? [
          { entryId: "e1", startNumber: published ? 2 : null, dogName: "Rex", dogBreed: "Border Collie", handlerName: "Anna Andersson" },
          { entryId: "e2", startNumber: published ? 1 : null, dogName: "Buster", dogBreed: "", handlerName: "Erik Eriksson" },
        ]
      : [],
  };
}

describe("ClassStartListPage", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("shows a struck entry crossed out, still on the list", async () => {
    const data = startList();
    data.entries[1] = { ...data.entries[1], isStruck: true } as (typeof data.entries)[number];
    vi.mocked(apiFetch).mockResolvedValue(data);

    renderPage();

    expect((await screen.findByText("Buster")).closest("s")).not.toBeNull();
    expect(screen.getByText("Rex").closest("s")).toBeNull();
  });

  it("shows the start numbers of a published start list in the order given", async () => {
    vi.mocked(apiFetch).mockResolvedValue(startList());

    renderPage();

    expect(await screen.findByRole("heading", { name: "Startlista" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Nr" })).toBeInTheDocument();
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("2Rex");
    expect(rows[1]).toHaveTextContent("1Buster");
    expect(screen.getByRole("link", { name: "← Alla klasser" })).toHaveAttribute("href", "/competitions/comp-1");
  });

  it("lists the entries without numbers until the start order is published", async () => {
    vi.mocked(apiFetch).mockResolvedValue(startList({ published: false }));

    renderPage();

    expect(await screen.findByRole("heading", { name: "Anmälda" })).toBeInTheDocument();
    expect(screen.getByText(/Startordningen är inte publicerad än/)).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Nr" })).not.toBeInTheDocument();
    expect(screen.getByText("Rex")).toBeInTheDocument();
  });

  it("says when nobody is entered", async () => {
    vi.mocked(apiFetch).mockResolvedValue(startList({ published: false, entries: false }));

    renderPage();

    expect(await screen.findByText("Inga anmälda än.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("says when the class does not exist", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new ApiError(404, "Not found"));

    renderPage();

    expect(await screen.findByText("Klassen finns inte.")).toBeInTheDocument();
  });

  it("shows an error when loading fails", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("offline"));

    renderPage();

    expect(await screen.findByText("Kunde inte ladda anmälda.")).toBeInTheDocument();
  });
});
