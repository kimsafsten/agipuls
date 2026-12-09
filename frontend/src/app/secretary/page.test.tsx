import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import SecretaryHome from "./page";
import { apiFetch } from "@/lib/api";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

const competition = {
  id: "comp-1",
  name: "Club Championship",
  location: "Malmö",
  date: "2027-05-01",
  contactEmail: "a@b.com",
};

const blabarAxs = {
  id: "class-1",
  competitionId: "comp-1",
  type: 0,
  level: 0,
  customLevelName: "",
  sizeCategory: 0,
  ruleSetId: "rs-1",
  judgeName: "",
  courseLength: null,
  referenceTime: null,
  status: 1,
};

// Each test gets its own SWR cache so a never-resolving fetch from one test
// can't be deduped into (and hang) a later test that reuses the same key.
function renderSecretaryHome() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <SecretaryHome />
    </SWRConfig>,
  );
}

describe("SecretaryHome", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("shows a loading message while fetching competitions", () => {
    vi.mocked(apiFetch).mockReturnValue(new Promise(() => {}));

    renderSecretaryHome();

    expect(screen.getByText(/laddar/i)).toBeInTheDocument();
  });

  it("shows an error message when competitions fail to load", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("boom"));

    renderSecretaryHome();

    expect(await screen.findByText(/kunde inte ladda tävlingar/i)).toBeInTheDocument();
  });

  it("shows an empty state when there are no competitions", async () => {
    vi.mocked(apiFetch).mockResolvedValue([]);

    renderSecretaryHome();

    expect(await screen.findByText(/inga tävlingar än/i)).toBeInTheDocument();
  });

  it("lists competitions without showing any classes until one is picked", async () => {
    vi.mocked(apiFetch).mockResolvedValue([competition]);

    renderSecretaryHome();

    expect(await screen.findByRole("button", { name: /club championship/i })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /välj klass/i })).not.toBeInTheDocument();
  });

  it("loads the picked competition's classes and links each to its scoring page", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string) =>
      path === "/api/secretary/competitions" ? [competition] : [blabarAxs],
    );
    const user = userEvent.setup();
    renderSecretaryHome();

    const button = await screen.findByRole("button", { name: /club championship/i });
    await user.click(button);

    const link = await screen.findByRole("link", { name: /blåbär a xs/i });
    expect(link).toHaveAttribute("href", "/secretary/class-1");
    expect(link).toHaveTextContent(/startlista publicerad/i);
    expect(apiFetch).toHaveBeenCalledWith("/api/secretary/competitions/comp-1/classes");
    expect(button).toHaveAttribute("aria-pressed", "true");
  });

  it("shows an empty state when the picked competition has no classes", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string) =>
      path === "/api/secretary/competitions" ? [competition] : [],
    );
    const user = userEvent.setup();
    renderSecretaryHome();

    await user.click(await screen.findByRole("button", { name: /club championship/i }));

    expect(await screen.findByText(/inga klasser i den här tävlingen/i)).toBeInTheDocument();
  });

  it("shows an error message when the classes fail to load", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path === "/api/secretary/competitions") return [competition];
      throw new Error("boom");
    });
    const user = userEvent.setup();
    renderSecretaryHome();

    await user.click(await screen.findByRole("button", { name: /club championship/i }));

    expect(await screen.findByText(/kunde inte ladda klasser/i)).toBeInTheDocument();
  });
});
