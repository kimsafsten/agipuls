import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import CorrectResultsPage from "./page";
import { apiFetch } from "@/lib/api";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "comp-1", classId: "class-1" }),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

vi.mock("@/components/ResultEntry", () => ({
  __esModule: true,
  default: ({ classId, isCorrection }: { classId: string; isCorrection?: boolean }) => (
    <div>
      stub-result-entry {classId} {isCorrection ? "correcting" : "scoring"}
    </div>
  ),
}));

function mockClass(status: number) {
  vi.mocked(apiFetch).mockResolvedValue({
    classInfo: {
      type: 0,
      level: 0,
      customLevelName: "",
      sizeCategory: 2,
      judgeName: "Kim",
      status,
      competitionName: "Club Championship",
    },
    entries: [],
  });
}

function renderPage() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <CorrectResultsPage />
    </SWRConfig>,
  );
}

describe("CorrectResultsPage", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("opens the result entry for correction for a finished class", async () => {
    mockClass(3);

    renderPage();

    expect(await screen.findByText("stub-result-entry class-1 correcting")).toBeInTheDocument();
    expect(screen.getByText(/club championship · blåbär a m · domare: kim/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /tillbaka till tävlingen/i })).toHaveAttribute(
      "href",
      "/admin/competitions/comp-1",
    );
  });

  it("does not offer correction for a class that is not finished", async () => {
    mockClass(2);

    renderPage();

    expect(await screen.findByText("Bara avslutade klasser kan rättas.")).toBeInTheDocument();
    expect(screen.queryByText(/stub-result-entry/)).not.toBeInTheDocument();
  });

  it("shows an error when the class could not be loaded", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("boom"));

    renderPage();

    expect(await screen.findByText("Kunde inte ladda klassen.")).toBeInTheDocument();
  });
});
