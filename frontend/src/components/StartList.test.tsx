import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import StartList from "./StartList";
import { ApiError, apiFetch, NetworkError } from "@/lib/api";

function renderStartList() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <StartList classId="class-1" />
    </SWRConfig>,
  );
}

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

const classInfo = {
  type: 0,
  level: 0,
  customLevelName: "",
  sizeCategory: 0,
  judgeName: "Kim",
  status: 0,
  competitionId: "comp-1",
  competitionName: "Club Championship",
};

const entries = [
  { entryId: "e1", startNumber: 1, dogName: "Buster", dogBreed: "", handlerName: "Erik Eriksson" },
  { entryId: "e2", startNumber: 2, dogName: "Rex", dogBreed: "Border Collie", handlerName: "Anna Andersson" },
];

// Tracks `status` as mutable state (like the real backend would) so that SWR's
// background revalidation after mutate() sees the same value the mutation just set,
// instead of reverting it.
function mockApi({ status = 0, withEntries = true, generated = true } = {}) {
  let currentStatus = status;
  const ungeneratedEntries = entries.map((entry) => ({ ...entry, startNumber: null }));
  vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
    const method = options.method ?? "GET";
    const body = () => ({
      classInfo: { ...classInfo, status: currentStatus },
      entries: withEntries ? (generated ? entries : ungeneratedEntries) : [],
    });
    if (path === "/api/classes/class-1/start-list" && method === "GET") return body();
    if (path === "/api/classes/class-1/start-list/generate" && method === "POST") return body();
    if (path === "/api/classes/class-1/start-list/publish" && method === "POST") {
      currentStatus = 1;
      return body();
    }
    throw new Error(`Unexpected request: ${method} ${path}`);
  });
}

describe("StartList", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("shows a loading message while fetching", () => {
    vi.mocked(apiFetch).mockReturnValue(new Promise(() => {}));

    renderStartList();

    expect(screen.getByText(/laddar/i)).toBeInTheDocument();
  });

  it("shows an error message when the fetch fails", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("boom"));

    renderStartList();

    expect(await screen.findByText(/kunde inte ladda startlistan/i)).toBeInTheDocument();
  });

  it("shows a message when the class has no entries", async () => {
    mockApi({ withEntries: false });

    renderStartList();

    expect(await screen.findByText(/inga anmälningar/i)).toBeInTheDocument();
  });

  it("renders the entries ordered by start number", async () => {
    mockApi();

    renderStartList();

    expect(await screen.findByText(/buster/i)).toBeInTheDocument();
    expect(screen.getByText(/rex/i)).toBeInTheDocument();
    expect(screen.getByText(/border collie/i)).toBeInTheDocument();
  });

  it("shows a struck entry crossed out, still on the list", async () => {
    vi.mocked(apiFetch).mockResolvedValue({
      classInfo,
      entries: [entries[0], { ...entries[1], isStruck: true }],
    });

    renderStartList();

    expect((await screen.findByText("Rex")).closest("s")).not.toBeNull();
    expect(screen.getByText(/Buster/).closest("s")).toBeNull();
  });

  it("lets the start list be published when only a struck entry lacks a start number", async () => {
    vi.mocked(apiFetch).mockResolvedValue({
      classInfo,
      entries: [entries[0], { ...entries[1], startNumber: null, isStruck: true }],
    });

    renderStartList();

    expect(await screen.findByRole("button", { name: "Publicera startlista" })).toBeEnabled();
  });

  it("generates the start list and refreshes it", async () => {
    mockApi();
    const user = userEvent.setup();
    renderStartList();

    await screen.findByText(/buster/i);
    await user.click(screen.getByRole("button", { name: "Lotta startordning" }));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith("/api/classes/class-1/start-list/generate", { method: "POST" }),
    );
  });

  it("publishes the start list and refreshes it", async () => {
    mockApi();
    const user = userEvent.setup();
    renderStartList();

    await screen.findByText(/buster/i);
    await user.click(screen.getByRole("button", { name: "Publicera startlista" }));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith("/api/classes/class-1/start-list/publish", { method: "POST" }),
    );
    expect(await screen.findByText(/ändra löpordningen/i)).toBeInTheDocument();
  });

  it("explains why publishing failed when the class changed", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
      if (options.method === "POST") throw new ApiError(409, "The class changed. Try again.");
      return { classInfo, entries };
    });
    const user = userEvent.setup();
    renderStartList();

    await screen.findByText(/buster/i);
    await user.click(screen.getByRole("button", { name: "Publicera startlista" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Startlistan ändrades under publiceringen.");
  });

  it("disables publish until the start order has been generated", async () => {
    mockApi({ generated: false });

    renderStartList();

    expect(await screen.findByRole("button", { name: "Publicera startlista" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Lotta startordning" })).toBeEnabled();
  });

  it("disables both buttons while a publish request is in flight", async () => {
    let resolvePublish: (value: unknown) => void = () => {};
    vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
      const method = options.method ?? "GET";
      if (path === "/api/classes/class-1/start-list" && method === "GET") {
        return { classInfo, entries };
      }
      if (path === "/api/classes/class-1/start-list/publish" && method === "POST") {
        return new Promise((resolve) => {
          resolvePublish = resolve;
        });
      }
      throw new Error(`Unexpected request: ${method} ${path}`);
    });
    const user = userEvent.setup();
    renderStartList();

    await screen.findByText(/buster/i);
    await user.click(screen.getByRole("button", { name: "Publicera startlista" }));

    expect(screen.getByRole("button", { name: "Lotta startordning" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Publicera startlista" })).toBeDisabled();

    resolvePublish({ classInfo: { ...classInfo, status: 1 }, entries });
    expect(await screen.findByText(/ändra löpordningen/i)).toBeInTheDocument();
  });

  it("disables generate and publish once the class is no longer a draft", async () => {
    mockApi({ status: 1 });

    renderStartList();

    expect(await screen.findByRole("button", { name: "Lotta startordning" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Publicera startlista" })).toBeDisabled();
  });
});

describe("StartList running order", () => {
  const MOVE_PATH = "/api/classes/class-1/start-list/move";

  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  // Serves the start list, and answers a move like the backend: Rex is moved first.
  function mockMove({ status = 1, moveError }: { status?: number; moveError?: Error } = {}) {
    let order = entries;
    vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
      if (path === "/api/classes/class-1/start-list") return { classInfo: { ...classInfo, status }, entries: order };
      if (path === MOVE_PATH) {
        if (moveError) throw moveError;
        order = [entries[1], entries[0]];
        return { entryIds: order.map((e) => e.entryId) };
      }
      throw new Error(`Unexpected request: ${options.method ?? "GET"} ${path}`);
    });
  }

  function dogsInOrder() {
    return within(screen.getByRole("list")).getAllByRole("listitem").map((item) => item.textContent ?? "");
  }

  it("moves an entry up with the button and keeps its start number", async () => {
    mockMove();
    const user = userEvent.setup();
    renderStartList();

    await user.click(await screen.findByRole("button", { name: "Flytta Rex uppåt" }));

    await waitFor(() => expect(dogsInOrder()[0]).toMatch(/rex/i));
    expect(apiFetch).toHaveBeenCalledWith(MOVE_PATH, {
      method: "POST",
      body: JSON.stringify({ entryId: "e2", newPosition: 1 }),
    });
    expect(dogsInOrder()[0]).toMatch(/^.*2.*Rex/);
    expect(dogsInOrder()[1]).toMatch(/1.*Buster/);
  });

  it("moves an entry down with the button", async () => {
    mockMove();
    const user = userEvent.setup();
    renderStartList();

    await user.click(await screen.findByRole("button", { name: "Flytta Buster nedåt" }));

    expect(apiFetch).toHaveBeenCalledWith(MOVE_PATH, {
      method: "POST",
      body: JSON.stringify({ entryId: "e1", newPosition: 2 }),
    });
  });

  it("cannot move the first entry up or the last one down", async () => {
    mockMove();
    renderStartList();

    expect(await screen.findByRole("button", { name: "Flytta Buster uppåt" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Flytta Rex nedåt" })).toBeDisabled();
  });

  it("offers a drag handle for every entry", async () => {
    mockMove();
    renderStartList();

    expect(await screen.findByRole("button", { name: "Dra för att flytta Buster" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dra för att flytta Rex" })).toBeInTheDocument();
  });

  it("puts the old order back and says so when the move fails", async () => {
    mockMove({ moveError: new Error("boom") });
    const user = userEvent.setup();
    renderStartList();

    await user.click(await screen.findByRole("button", { name: "Flytta Rex uppåt" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Kunde inte flytta");
    expect(dogsInOrder()[0]).toMatch(/buster/i);
  });

  it("says the new order is not confirmed when the move gets no answer", async () => {
    mockMove({ moveError: new NetworkError() });
    const user = userEvent.setup();
    renderStartList();

    await user.click(await screen.findByRole("button", { name: "Flytta Rex uppåt" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/ingen anslutning.*inte bekräftad/i);
    expect(dogsInOrder()[0]).toMatch(/buster/i);
  });

  it("explains that the class changed when the server answers 409", async () => {
    mockMove({ moveError: new ApiError(409, "conflict") });
    const user = userEvent.setup();
    renderStartList();

    await user.click(await screen.findByRole("button", { name: "Flytta Rex uppåt" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Klassen har ändrats eller så har hunden redan gått");
    expect(dogsInOrder()[0]).toMatch(/buster/i);
  });

  it.each([
    [0, "a draft"],
    [2, "a started class"],
    [3, "a finished class"],
  ])("offers no way to move entries in status %i (%s)", async (status) => {
    mockMove({ status });
    renderStartList();

    await screen.findByText(/buster/i);
    expect(screen.queryByRole("button", { name: /flytta|dra för att/i })).not.toBeInTheDocument();
  });
});
