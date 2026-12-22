import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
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

describe("CompetitionPage", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("links each class to its entries and shows the count and contact address", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([classWith({})]));

    renderPage();

    const link = await screen.findByRole("link", { name: /Blåbär A M/ });
    expect(link).toHaveAttribute("href", "/competitions/comp-1/classes/class-1");
    expect(link).toHaveTextContent("3 anmälda");
    expect(screen.getByRole("link", { name: "info@klubben.se" })).toHaveAttribute("href", "mailto:info@klubben.se");
  });

  it("writes the count of a single entry in the singular", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([classWith({ entryCount: 1 })]));

    renderPage();

    const link = await screen.findByRole("link", { name: /Blåbär A M/ });
    expect(link).toHaveTextContent("1 anmäld ·");
    expect(link).not.toHaveTextContent("1 anmälda");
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

  it("tells a visitor that a draft class has no start order yet, without calling it a draft", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([classWith({ status: 0 })]));

    renderPage();

    expect(await screen.findByText(/Startordning ej publicerad/)).toBeInTheDocument();
    expect(screen.queryByText(/Utkast/)).not.toBeInTheDocument();
  });

  it("links to the results only for a class that has started", async () => {
    vi.mocked(apiFetch).mockResolvedValue(
      competitionWith([
        classWith({ id: "class-1", status: 1 }),
        classWith({ id: "class-2", sizeCategory: 3, status: 2 }),
      ]),
    );

    renderPage();

    const results = await screen.findAllByRole("link", { name: /^Resultat/ });
    expect(results).toHaveLength(1);
    expect(results[0]).toHaveAttribute("href", "/competitions/comp-1/results/class-2");
  });

  it("marks the results link of a finished class with a lock, and no other", async () => {
    vi.mocked(apiFetch).mockResolvedValue(
      competitionWith([
        classWith({ id: "class-1", status: 2 }),
        classWith({ id: "class-2", sizeCategory: 3, status: 3 }),
      ]),
    );

    renderPage();

    const [running, finished] = await screen.findAllByRole("link", { name: /^Resultat/ });
    expect(running.querySelector("svg")).toBeNull();
    expect(finished.querySelector("svg")).not.toBeNull();
    expect(screen.getByText(/Avslutad/)).toBeInTheDocument();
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
