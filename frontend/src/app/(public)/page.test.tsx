import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import Home from "./page";
import { apiFetch } from "@/lib/api";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

function renderPage() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <Home />
    </SWRConfig>,
  );
}

const competition = (id: string, name: string, date: string) => ({
  id,
  name,
  location: "Uppsala",
  date,
  contactEmail: "",
});

const today = competition("comp-1", "Klubbmästerskap", "2026-12-15");

// The page asks for two lists. "/competitions" is today and later, the soonest first, so it
// includes today's competitions too, just like the real endpoint.
function mockApi({
  todays = [] as unknown[],
  later = [] as unknown[],
  todayFails = false,
  laterFails = false,
}) {
  vi.mocked(apiFetch).mockImplementation(async (url: string) => {
    if (url === "/api/public/competitions/today") {
      if (todayFails) throw new Error("offline");
      return todays;
    }
    if (url === "/api/public/competitions") {
      if (laterFails) throw new Error("offline");
      return later;
    }
    throw new Error(`unexpected request to ${url}`);
  });
}

const upcomingNames = () =>
  within(screen.getByRole("list", { name: "Kommande tävlingar" }))
    .queryAllByRole("link")
    .map((link) => link.textContent);

describe("Home", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("shows the logo above the heading", async () => {
    mockApi({});
    await renderPage();

    expect(screen.getByRole("img", { name: "AgiPuls" })).toBeInTheDocument();
  });

  it("asks for the competitions that run today and for the ones that follow", async () => {
    mockApi({ todays: [today], later: [today] });

    renderPage();

    await screen.findByRole("heading", { name: "Klubbmästerskap" });
    expect(apiFetch).toHaveBeenCalledWith("/api/public/competitions/today");
    expect(apiFetch).toHaveBeenCalledWith("/api/public/competitions");
  });

  it("links a competition of the day to its page, with a button to its results", async () => {
    mockApi({ todays: [today], later: [today] });

    renderPage();

    expect(await screen.findByRole("link", { name: "Klubbmästerskap" })).toHaveAttribute("href", "/competitions/comp-1");
    expect(screen.getByRole("link", { name: /^Resultat/ })).toHaveAttribute("href", "/competitions/comp-1/results");
    expect(screen.queryByRole("link", { name: /Startlistor/ })).not.toBeInTheDocument();
  });

  it("names the competition in each results button, so several of the day can be told apart", async () => {
    const second = { ...today, id: "comp-2", name: "Kvällsträningen" };
    mockApi({ todays: [today, second], later: [today, second] });

    renderPage();

    expect(await screen.findByRole("link", { name: "Resultat för Kvällsträningen" })).toHaveAttribute(
      "href",
      "/competitions/comp-2/results",
    );
    expect(screen.getByRole("link", { name: "Resultat för Klubbmästerskap" })).toBeInTheDocument();
  });

  it("says when nothing runs today, and shows the upcoming competitions instead", async () => {
    mockApi({ later: [competition("comp-2", "Nyårscupen", "2026-12-28")] });

    renderPage();

    expect(await screen.findByText("Inga tävlingar idag.")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /Nyårscupen/ })).toHaveAttribute("href", "/competitions/comp-2");
    expect(screen.queryByRole("link", { name: /^Resultat/ })).not.toBeInTheDocument();
  });

  it("shows the upcoming competitions below today's, without listing a competition twice", async () => {
    mockApi({ todays: [today], later: [today, competition("comp-2", "Nyårscupen", "2026-12-28")] });

    renderPage();

    expect(await screen.findByRole("heading", { name: "Kommande tävlingar" })).toBeInTheDocument();
    await screen.findByRole("link", { name: /Nyårscupen/ });
    expect(screen.getAllByRole("link", { name: /Klubbmästerskap/ })).toHaveLength(2); // name + results button
    expect(upcomingNames()).toEqual([expect.stringContaining("Nyårscupen")]);
  });

  it("shows only the three next competitions, the soonest first", async () => {
    mockApi({
      later: [
        competition("c1", "Första", "2026-12-20"),
        competition("c2", "Andra", "2026-12-21"),
        competition("c3", "Tredje", "2026-12-22"),
        competition("c4", "Fjärde", "2026-12-23"),
        competition("c5", "Femte", "2026-12-24"),
      ],
    });

    renderPage();

    await screen.findByRole("link", { name: /Första/ });
    expect(upcomingNames()).toEqual([
      expect.stringContaining("Första"),
      expect.stringContaining("Andra"),
      expect.stringContaining("Tredje"),
    ]);
  });

  it("does not list a competition of the day as upcoming while today's list is still loading", async () => {
    let finishToday: (competitions: unknown[]) => void = () => {};
    const todayRequest = new Promise<unknown[]>((resolve) => {
      finishToday = resolve;
    });
    vi.mocked(apiFetch).mockImplementation(async (url: string) =>
      url === "/api/public/competitions/today"
        ? todayRequest
        : [today, competition("comp-2", "Nyårscupen", "2026-12-28")],
    );

    renderPage();

    // Let the list of later competitions arrive first.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.queryByRole("link", { name: /Klubbmästerskap/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Nyårscupen/ })).not.toBeInTheDocument();

    await act(async () => finishToday([today]));

    await screen.findByRole("link", { name: /Nyårscupen/ });
    expect(upcomingNames()).toEqual([expect.stringContaining("Nyårscupen")]);
  });

  it("says when there is nothing coming up", async () => {
    mockApi({ todays: [today], later: [today] });

    renderPage();

    expect(await screen.findByText("Inga kommande tävlingar.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Alla tävlingar" })).toHaveAttribute("href", "/competitions");
    expect(screen.getByRole("link", { name: "Alla resultat" })).toHaveAttribute("href", "/results");
  });

  it("shows an error when loading today fails, and still shows what is coming up", async () => {
    mockApi({ todayFails: true, later: [competition("comp-2", "Nyårscupen", "2026-12-28")] });

    renderPage();

    expect(await screen.findByText("Kunde inte ladda dagens tävlingar.")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /Nyårscupen/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Alla tävlingar" })).toBeInTheDocument();
  });

  it("shows an error when loading the upcoming competitions fails, and still shows today's", async () => {
    mockApi({ todays: [today], laterFails: true });

    renderPage();

    expect(await screen.findByText("Kunde inte ladda kommande tävlingar.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Klubbmästerskap" })).toBeInTheDocument();
  });
});
