import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import CompetitionPage from "./page";
import { apiFetch } from "@/lib/api";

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
      <CompetitionPage />
    </SWRConfig>,
  );
}

function competitionWith(classes: object[]) {
  return {
    competition: {
      id: "comp-1",
      name: "Klubbmästerskap",
      location: "Uppsala",
      date: "2026-12-20",
      contactEmail: "info@klubben.se",
    },
    classes,
  };
}

function classWith(overrides: object) {
  return {
    id: "class-1",
    type: 0,
    level: 0,
    customLevelName: "",
    sizeCategory: 2,
    judgeName: "",
    status: 0,
    entryCount: 3,
    ...overrides,
  };
}

// The status numbers the server sends.
const DRAFT = 0;
const START_LIST_PUBLISHED = 1;
const STARTED = 2;
const FINISHED = 3;

describe("CompetitionPage", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("shows the count and the contact address", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([classWith({})]));

    renderPage();

    expect(await screen.findByText("3 anmälda")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "info@klubben.se" })).toHaveAttribute("href", "mailto:info@klubben.se");
  });

  it("writes the count of a single entry in the singular", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([classWith({ entryCount: 1 })]));

    renderPage();

    expect(await screen.findByText("1 anmäld")).toBeInTheDocument();
    expect(screen.queryByText(/1 anmälda/)).not.toBeInTheDocument();
  });

  it("is headed Klasser, since each class has both a start list and results", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([]));

    renderPage();

    expect(await screen.findByRole("heading", { name: "Klasser" })).toBeInTheDocument();
  });

  it("links back to the list of all competitions", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([]));

    renderPage();

    expect(await screen.findByRole("link", { name: "← Alla tävlingar" })).toHaveAttribute("href", "/competitions");
  });

  it("has one block per size, in size order, whatever order the classes come in", async () => {
    vi.mocked(apiFetch).mockResolvedValue(
      competitionWith([
        classWith({ id: "c-l", sizeCategory: 3 }),
        classWith({ id: "c-xs", sizeCategory: 0 }),
        classWith({ id: "c-m", sizeCategory: 2 }),
        classWith({ id: "c-m2", sizeCategory: 2, type: 1 }),
      ]),
    );

    renderPage();

    const headings = await screen.findAllByRole("heading", { level: 3 });
    expect(headings.map((h) => h.textContent)).toEqual(["XS · Extra small", "M · Medium", "L · Large"]);
  });

  it("lists the classes of a size under its heading, written level then type", async () => {
    vi.mocked(apiFetch).mockResolvedValue(
      competitionWith([
        classWith({ id: "a-m", sizeCategory: 2 }),
        classWith({ id: "b-m", sizeCategory: 2, type: 1, level: 1 }),
        classWith({ id: "a-l", sizeCategory: 3 }),
      ]),
    );

    renderPage();

    const medium = within(await screen.findByRole("region", { name: "M · Medium" }));
    expect(medium.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      expect.stringContaining("Blåbär A"),
      expect.stringContaining("Hoppklass B"),
    ]);
    expect(within(screen.getByRole("region", { name: "L · Large" })).getAllByRole("listitem")).toHaveLength(1);
  });

  it("still shows a class whose size it does not know, in a last block", async () => {
    vi.mocked(apiFetch).mockResolvedValue(
      competitionWith([classWith({ id: "c-new", sizeCategory: 9 }), classWith({ id: "c-xs", sizeCategory: 0 })]),
    );

    renderPage();

    const headings = await screen.findAllByRole("heading", { level: 3 });
    expect(headings.map((h) => h.textContent)).toEqual(["XS · Extra small", "Okänd storlek"]);
    expect(within(screen.getByRole("region", { name: "Okänd storlek" })).getAllByRole("listitem")).toHaveLength(1);
  });

  it("names an Annat class by the name the admin gave it", async () => {
    vi.mocked(apiFetch).mockResolvedValue(
      competitionWith([classWith({ level: 4, customLevelName: "Veteran" })]),
    );

    renderPage();

    expect(await screen.findByText("Veteran A")).toBeInTheDocument();
  });

  it("has only an Anmälda button for a class whose start order is not published", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([classWith({ status: DRAFT })]));

    renderPage();

    const link = await screen.findByRole("link", { name: "Anmälda för Blåbär A M" });
    expect(link).toHaveAttribute("href", "/competitions/comp-1/classes/class-1");
    expect(screen.getAllByRole("link", { name: /för Blåbär A M/ })).toHaveLength(1);
    expect(screen.queryByText(/Utkast/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Startordning ej publicerad/)).not.toBeInTheDocument();
  });

  it("has a Startlista button, and no status, once the start list is published", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([classWith({ status: START_LIST_PUBLISHED })]));

    renderPage();

    const link = await screen.findByRole("link", { name: "Startlista för Blåbär A M" });
    expect(link).toHaveAttribute("href", "/competitions/comp-1/classes/class-1");
    expect(screen.queryByRole("link", { name: /^Anmälda/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Resultat/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/publicerad/)).not.toBeInTheDocument();
  });

  it.each([
    [STARTED, "Pågår"],
    [FINISHED, "Avslutad"],
  ])("has a Startlista and a Resultat button, and says the status, for status %i", async (status, text) => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([classWith({ status })]));

    renderPage();

    expect(await screen.findByRole("link", { name: "Startlista för Blåbär A M" })).toHaveAttribute(
      "href",
      "/competitions/comp-1/classes/class-1",
    );
    expect(screen.getByRole("link", { name: "Resultat för Blåbär A M" })).toHaveAttribute(
      "href",
      "/competitions/comp-1/results/class-1",
    );
    expect(screen.getByText(`3 anmälda · ${text}`)).toBeInTheDocument();
  });

  it("gives only the classes that have started a Resultat button", async () => {
    vi.mocked(apiFetch).mockResolvedValue(
      competitionWith([
        classWith({ id: "class-1", status: START_LIST_PUBLISHED }),
        classWith({ id: "class-2", sizeCategory: 3, status: STARTED }),
      ]),
    );

    renderPage();

    const results = await screen.findAllByRole("link", { name: /^Resultat/ });
    expect(results).toHaveLength(1);
    expect(results[0]).toHaveAttribute("href", "/competitions/comp-1/results/class-2");
  });

  // The results page leaves out a class without entries, so its row has no Resultat button and no status.
  it.each([
    [STARTED, "Pågår"],
    [FINISHED, "Avslutad"],
  ])("still lists a class with no entries and status %i, without Resultat and without %s", async (status, text) => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([classWith({ status, entryCount: 0 })]));

    renderPage();

    expect(await screen.findByRole("link", { name: "Startlista för Blåbär A M" })).toBeInTheDocument();
    expect(screen.getByText("0 anmälda")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Resultat/ })).not.toBeInTheDocument();
    expect(screen.queryByText(new RegExp(text))).not.toBeInTheDocument();
    expect(screen.queryByText("S = startlista · R = resultat")).not.toBeInTheDocument();
  });

  it("lists every class while nobody has entered yet, so that it shows what is on offer", async () => {
    vi.mocked(apiFetch).mockResolvedValue(
      competitionWith([
        classWith({ id: "a", sizeCategory: 0, entryCount: 0 }),
        classWith({ id: "b", sizeCategory: 2, entryCount: 0 }),
      ]),
    );

    renderPage();

    const headings = await screen.findAllByRole("heading", { level: 3 });
    expect(headings.map((h) => h.textContent)).toEqual(["XS · Extra small", "M · Medium"]);
    expect(screen.getAllByText("0 anmälda")).toHaveLength(2);
  });

  it("writes S and R as the visible short forms where a row has both buttons, and the full words elsewhere", async () => {
    vi.mocked(apiFetch).mockResolvedValue(
      competitionWith([
        classWith({ id: "class-1", status: STARTED }),
        classWith({ id: "class-2", sizeCategory: 3, status: START_LIST_PUBLISHED }),
      ]),
    );

    renderPage();

    const both = await screen.findByRole("link", { name: "Resultat för Blåbär A M" });
    const bothRow = within(both.closest("li")!);
    expect(bothRow.getByText("S")).toBeInTheDocument();
    expect(bothRow.getByText("R")).toBeInTheDocument();

    const single = within(screen.getByRole("link", { name: "Startlista för Blåbär A L" }).closest("li")!);
    expect(single.queryByText("S")).not.toBeInTheDocument();
    expect(single.getByText("Startlista")).toBeInTheDocument();
  });

  it("explains S and R only when some class has results", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([classWith({ status: START_LIST_PUBLISHED })]));
    const { unmount } = renderPage();
    await screen.findByRole("link", { name: /^Startlista/ });
    expect(screen.queryByText("S = startlista · R = resultat")).not.toBeInTheDocument();
    unmount();

    vi.mocked(apiFetch).mockResolvedValue(competitionWith([classWith({ status: FINISHED })]));
    renderPage();
    expect(await screen.findByText("S = startlista · R = resultat")).toBeInTheDocument();
  });

  it("marks the results button of a finished class with a lock, and no other", async () => {
    vi.mocked(apiFetch).mockResolvedValue(
      competitionWith([
        classWith({ id: "class-1", status: STARTED }),
        classWith({ id: "class-2", sizeCategory: 3, status: FINISHED }),
      ]),
    );

    renderPage();

    const running = await screen.findByRole("link", { name: "Resultat för Blåbär A M" });
    const finished = screen.getByRole("link", { name: "Resultat för Blåbär A L" });
    expect(running.querySelector("svg")).toBeNull();
    expect(finished.querySelector("svg")).not.toBeNull();
    // The status text says it as well: the lock and the colour only back it up.
    expect(within(finished.closest("li")!).getByText(/Avslutad/)).toBeInTheDocument();
  });

  it("says when there are no classes", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([]));

    renderPage();

    expect(await screen.findByText("Inga klasser är skapade än.")).toBeInTheDocument();
  });

  it("shows an error when loading fails", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("offline"));

    renderPage();

    expect(await screen.findByText("Kunde inte ladda tävlingen.")).toBeInTheDocument();
  });
});
