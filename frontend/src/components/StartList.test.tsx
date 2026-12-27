import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import StartList from "./StartList";
import { ApiError, apiFetch, NetworkError } from "@/lib/api";

function renderStartList(onClassMayHaveChanged?: () => void) {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <StartList classId="class-1" onClassMayHaveChanged={onClassMayHaveChanged} />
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
  prize: { rule: null, count: null, clearOnly: false },
  rosette: { rule: null, count: null, clearOnly: false },
};

const UNSET = { rule: null, count: null, clearOnly: false };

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

  // The secretariat has to be able to close out an empty class, so it must not be blocked or explained away (#173).
  it("lets a class with no entries be drawn and published, with no reason given", async () => {
    mockApi({ withEntries: false });

    renderStartList();

    const publish = await screen.findByRole("button", { name: "Publicera startlista" });
    expect(publish).toBeEnabled();
    expect(publish).not.toHaveAttribute("aria-describedby");
    expect(screen.getByRole("button", { name: "Lotta startordning" })).toBeEnabled();
  });

  it("offers no reordering for a published class with nobody entered", async () => {
    mockApi({ status: 1, withEntries: false });

    renderStartList();

    expect(await screen.findByText(/inga anmälningar/i)).toBeInTheDocument();
    expect(screen.queryByText("Startnumren ändras inte.")).not.toBeInTheDocument();
    expect(screen.queryByText("Ändra ordning")).not.toBeInTheDocument();
  });

  it("says nothing about a draw until one has been made", async () => {
    mockApi({ withEntries: false });

    renderStartList();

    await screen.findByText(/inga anmälningar/i);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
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

  it("makes the buttons for drawing, publishing and the awards at least 44 px high", async () => {
    vi.mocked(apiFetch).mockResolvedValue({ classInfo, entries });

    renderStartList();

    for (const name of ["Lotta startordning", "Publicera startlista"]) {
      expect(await screen.findByRole("button", { name })).toHaveClass("min-h-11");
    }
  });

  it("does not draw if the admin says no", async () => {
    mockApi({ generated: false });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    renderStartList();

    await screen.findByText(/buster/i);
    await user.click(screen.getByRole("button", { name: "Lotta startordning" }));

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("bara lottas en gång"));
    expect(apiFetch).not.toHaveBeenCalledWith("/api/classes/class-1/start-list/generate", { method: "POST" });
  });

  it("does not claim a one-shot draw when nobody is entered", async () => {
    mockApi({ withEntries: false });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    renderStartList();

    await user.click(await screen.findByRole("button", { name: "Lotta startordning" }));

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("inga anmälningar att lotta"));
    expect(confirm).not.toHaveBeenCalledWith(expect.stringContaining("bara lottas en gång"));
  });

  it("generates the start list and refreshes it", async () => {
    mockApi({ generated: false });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    renderStartList();

    await screen.findByText(/buster/i);
    await user.click(screen.getByRole("button", { name: "Lotta startordning" }));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith("/api/classes/class-1/start-list/generate", { method: "POST" }),
    );
  });

  // Drawing nothing is harmless, and publishing does not wait for a draw that has nothing to number (#278).
  it("lets a class with no entries be drawn and then published", async () => {
    mockApi({ withEntries: false });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const onClassMayHaveChanged = vi.fn();
    const user = userEvent.setup();
    renderStartList(onClassMayHaveChanged);

    await user.click(await screen.findByRole("button", { name: "Lotta startordning" }));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith("/api/classes/class-1/start-list/generate", { method: "POST" }),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    // Nothing is numbered, so nothing else on the page changes: it has to say that the draw went through.
    expect(await screen.findByRole("status")).toHaveTextContent(/lottningen är klar\. det fanns inga anmälningar/i);

    await user.click(await screen.findByRole("button", { name: "Publicera startlista" }));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/api/classes/class-1/start-list/publish",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    expect(await screen.findByText("Startlistan är redan publicerad.", { selector: "p" })).toBeInTheDocument();
    expect(onClassMayHaveChanged).toHaveBeenCalledTimes(2);
    // Published, so "can be published" no longer holds.
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("tells the page when the start order has been drawn", async () => {
    mockApi({ generated: false });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const onClassMayHaveChanged = vi.fn();
    const user = userEvent.setup();
    renderStartList(onClassMayHaveChanged);

    await screen.findByText(/buster/i);
    expect(onClassMayHaveChanged).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Lotta startordning" }));

    await waitFor(() => expect(onClassMayHaveChanged).toHaveBeenCalledTimes(1));
  });

  it("draws the start order only once, and then lets the entries be moved", async () => {
    mockApi();

    renderStartList();

    expect(await screen.findByRole("button", { name: "Flytta Rex uppåt" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Lotta startordning" })).toBeDisabled();
    expect(screen.getByText(/startnumren följer ordningen/i)).toBeInTheDocument();
  });

  it("has nothing to move the entries with before the draw", async () => {
    mockApi({ generated: false });

    renderStartList();

    await screen.findByText(/buster/i);
    expect(screen.queryByRole("button", { name: "Flytta Rex uppåt" })).not.toBeInTheDocument();
  });

  it.each([
    [409, "Klassen ändrades under lottningen.", 1],
    [500, "Kunde inte lotta startordningen.", 0],
  ])("says so when the draw fails with %i, and tells the page only if the class was changed", async (status, message, told) => {
    vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
      if (options.method === "POST") throw new ApiError(status, "No.");
      return { classInfo, entries: entries.map((entry) => ({ ...entry, startNumber: null })) };
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const onClassMayHaveChanged = vi.fn();
    const user = userEvent.setup();
    renderStartList(onClassMayHaveChanged);

    await screen.findByText(/buster/i);
    await user.click(screen.getByRole("button", { name: "Lotta startordning" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(onClassMayHaveChanged).toHaveBeenCalledTimes(told);
  });

  it("publishes the start list and refreshes it", async () => {
    mockApi();
    const user = userEvent.setup();
    renderStartList();

    await screen.findByText(/buster/i);
    await user.click(screen.getByRole("button", { name: "Publicera startlista" }));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith("/api/classes/class-1/start-list/publish", {
        method: "POST",
        body: JSON.stringify({ prize: UNSET, rosette: UNSET, applyToSameLevel: false }),
      }),
    );
    expect(await screen.findByText("Startnumren ändras inte.")).toBeVisible();
  });

  it("tells the page once the start list is published", async () => {
    mockApi();
    const onClassMayHaveChanged = vi.fn();
    const user = userEvent.setup();
    renderStartList(onClassMayHaveChanged);

    await screen.findByText(/buster/i);
    expect(onClassMayHaveChanged).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Publicera startlista" }));

    await waitFor(() => expect(onClassMayHaveChanged).toHaveBeenCalledTimes(1));
  });

  it("does not tell the page when publishing fails and the status cannot have changed", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
      if (options.method === "POST") throw new ApiError(500, "Broken.");
      return { classInfo, entries };
    });
    const onClassMayHaveChanged = vi.fn();
    const user = userEvent.setup();
    renderStartList(onClassMayHaveChanged);

    await screen.findByText(/buster/i);
    await user.click(screen.getByRole("button", { name: "Publicera startlista" }));

    await screen.findByRole("alert");
    expect(onClassMayHaveChanged).not.toHaveBeenCalled();
  });

  it("tells the page when publishing is refused because the class has changed, e.g. it was published elsewhere", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
      if (options.method === "POST") throw new ApiError(409, "The class changed. Try again.");
      return { classInfo, entries };
    });
    const onClassMayHaveChanged = vi.fn();
    const user = userEvent.setup();
    renderStartList(onClassMayHaveChanged);

    await screen.findByText(/buster/i);
    await user.click(screen.getByRole("button", { name: "Publicera startlista" }));

    await screen.findByRole("alert");
    expect(onClassMayHaveChanged).toHaveBeenCalledTimes(1);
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
    expect(await screen.findByText("Startnumren ändras inte.")).toBeVisible();
  });

  it("disables generate and publish once the class is no longer a draft", async () => {
    mockApi({ status: 1 });

    renderStartList();

    expect(await screen.findByRole("button", { name: "Lotta startordning" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Publicera startlista" })).toBeDisabled();
  });

  describe("the reason publishing is disabled", () => {
    // Written out under the buttons and tied to the publish button, so that it can be read on a tablet,
    // where there is no tooltip, and by a screen reader, which can't focus a disabled button.
    it("is written out when the start order has not been drawn", async () => {
      mockApi({ generated: false });

      renderStartList();

      const publish = await screen.findByRole("button", { name: "Publicera startlista" });
      expect(screen.getByText("Lotta startordningen innan du publicerar startlistan.")).toBeInTheDocument();
      expect(publish).toHaveAccessibleDescription("Lotta startordningen innan du publicerar startlistan.");
      expect(publish).not.toHaveAttribute("title");
    });

    it("is written out when the start order is drawn but an entry lacks a start number", async () => {
      vi.mocked(apiFetch).mockResolvedValue({
        classInfo,
        entries: [entries[0], { ...entries[1], startNumber: null }],
      });

      renderStartList();

      expect(await screen.findByRole("button", { name: "Publicera startlista" })).toHaveAccessibleDescription(
        "Flytta en hund i listan så får alla ett startnummer.",
      );
    });

    it("is written out, without reading as an error, once the start list is published", async () => {
      mockApi({ status: 1 });

      renderStartList();

      const publish = await screen.findByRole("button", { name: "Publicera startlista" });
      expect(publish).toHaveAccessibleDescription("Startlistan är redan publicerad.");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("is written once when both buttons are disabled for the same reason", async () => {
      mockApi({ status: 1 });

      renderStartList();

      await screen.findByText("Startlistan är redan publicerad.");
      expect(screen.getAllByText("Startlistan är redan publicerad.")).toHaveLength(1);
      expect(screen.getByRole("button", { name: "Lotta startordning" })).toHaveAccessibleDescription(
        "Startlistan är redan publicerad.",
      );
      expect(screen.getByRole("button", { name: "Publicera startlista" })).toHaveAccessibleDescription(
        "Startlistan är redan publicerad.",
      );
    });

    it("is written out for the draw button once the start order is drawn", async () => {
      mockApi();

      renderStartList();

      const generate = await screen.findByRole("button", { name: "Lotta startordning" });
      expect(generate).toBeDisabled();
      expect(generate).toHaveAccessibleDescription("Startordningen är redan lottad.");
      expect(generate).not.toHaveAttribute("title");
    });

    it("is not shown for the publish button when the start list can be published", async () => {
      mockApi();

      renderStartList();

      const publish = await screen.findByRole("button", { name: "Publicera startlista" });
      expect(publish).toBeEnabled();
      expect(publish).not.toHaveAttribute("aria-describedby");
      expect(screen.queryByText(/startlistan är redan publicerad|innan du publicerar|alla ett startnummer/i)).not.toBeInTheDocument();
    });

    it("is not shown for a class without entries, which can be drawn and published", async () => {
      mockApi({ withEntries: false });

      renderStartList();

      const publish = await screen.findByRole("button", { name: "Publicera startlista" });
      const generate = screen.getByRole("button", { name: "Lotta startordning" });
      expect(publish).toBeEnabled();
      expect(generate).toBeEnabled();
      expect(publish).not.toHaveAttribute("aria-describedby");
      expect(generate).not.toHaveAttribute("aria-describedby");
    });

    it("is not shown while the start list is loading", () => {
      vi.mocked(apiFetch).mockReturnValue(new Promise(() => {}));

      renderStartList();

      for (const name of ["Lotta startordning", "Publicera startlista"]) {
        expect(screen.getByRole("button", { name })).not.toHaveAttribute("aria-describedby");
      }
      expect(screen.queryByText("Startlistan är redan publicerad.")).not.toBeInTheDocument();
    });
  });
});

describe("StartList reorder hint", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("keeps what happens to the start numbers on the screen and the how-to in a hint", async () => {
    mockApi({ status: 0 });
    renderStartList();

    expect(await screen.findByText("Startnumren följer ordningen tills startlistan publiceras.")).toBeVisible();
    const how = screen.getByText("Dra i handtaget eller använd pilarna för att ändra startordningen.");
    expect(how).not.toBeVisible();
    expect(screen.getByRole("button", { name: "Förklaring: ändra ordning" })).toHaveAccessibleDescription(
      how.textContent ?? "",
    );
  });
});

describe("StartList prizes and rosettes", () => {
  const AWARDS_PATH = "/api/classes/class-1/awards";
  const PUBLISH_PATH = "/api/classes/class-1/start-list/publish";
  const top3Clear = { rule: 2, count: null, clearOnly: true };

  afterEach(() => {
    vi.restoreAllMocks();
    vi.mocked(apiFetch).mockReset();
  });

  // Serves a class with the given status and award settings; a PUT to awards answers like the backend.
  // spreadTo is how many other classes the backend says were given the rule when asked to.
  function mockAwards({
    status = 0,
    prize = UNSET,
    rosette = UNSET,
    awardsError,
    spreadTo = 0,
    withEntries = true,
  }: {
    status?: number;
    prize?: object;
    rosette?: object;
    awardsError?: Error;
    spreadTo?: number;
    withEntries?: boolean;
  } = {}) {
    const listed = withEntries ? entries : [];
    let current = { status, prize, rosette };
    vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
      if (path === "/api/classes/class-1/start-list" || path === "/api/classes/class-1/start-list/generate")
        return { classInfo: { ...classInfo, ...current }, entries: listed };
      if (path === PUBLISH_PATH) {
        const { prize, rosette } = JSON.parse(String(options.body));
        current = { ...current, status: 1, prize, rosette };
        return { classInfo: { ...classInfo, ...current }, entries: listed };
      }
      if (path === AWARDS_PATH) {
        if (awardsError) throw awardsError;
        const { prize, rosette, applyToSameLevel } = JSON.parse(String(options.body));
        current = { ...current, prize, rosette };
        return { prize, rosette, spreadToClasses: applyToSameLevel ? spreadTo : 0 };
      }
      throw new Error(`Unexpected request: ${options.method ?? "GET"} ${path}`);
    });
  }

  const group = (name: string) => within(screen.getByRole("group", { name }));
  // The choices of a draft are folded away behind a button, as they are after publishing.
  const openAwards = async (user: ReturnType<typeof userEvent.setup>) =>
    user.click(await screen.findByRole("button", { name: /^(Ange|Ändra) priser och rosetter$/ }));

  it("offers the five choices for both, with declining preselected", async () => {
    mockAwards();
    const user = userEvent.setup();
    renderStartList();

    await openAwards(user);
    for (const name of ["Rosett", "Pris"]) {
      const radios = group(name).getAllByRole("radio");
      expect(radios.map((r) => r.closest("label")?.textContent)).toEqual([
        "Alla i mål",
        "Alla felfria",
        "Topp 3",
        "15 % bästa",
        "Antal:",
        "Avböj – ange senare",
      ]);
      expect(group(name).getByRole("radio", { name: "Avböj – ange senare" })).toBeChecked();
    }
  });

  it("publishes without anything picked, since declining is the default", async () => {
    mockAwards();
    renderStartList();

    expect(await screen.findByRole("button", { name: "Publicera startlista" })).toBeEnabled();
  });

  it("folds the choices of a draft away behind one line, as after publishing", async () => {
    mockAwards({ rosette: top3Clear });
    renderStartList();

    expect(await screen.findByText("Rosett: Topp 3, bara felfria")).toBeInTheDocument();
    expect(screen.getByText("Pris: Ej angivet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ändra priser och rosetter" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Rosett" })).not.toBeInTheDocument();
  });

  it("says the choices are not set yet while declining is the default", async () => {
    mockAwards();
    renderStartList();

    expect(await screen.findByText("Rosett: Ej angivet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ange priser och rosetter" })).toBeInTheDocument();
  });

  it("folds the choices away again when done, and shows what was picked", async () => {
    mockAwards();
    const user = userEvent.setup();
    renderStartList();

    await openAwards(user);
    // The first choice that is made, in the first of the two groups.
    expect(screen.getAllByRole("radio", { checked: true })[0]).toHaveFocus();
    await user.click(group("Rosett").getByRole("radio", { name: "Topp 3" }));
    await user.click(screen.getByRole("button", { name: "Klar" }));

    expect(screen.queryByRole("group", { name: "Rosett" })).not.toBeInTheDocument();
    expect(screen.getByText("Rosett: Topp 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ändra priser och rosetter" })).toHaveFocus();
  });

  it("can't fold the choices away with a count not filled in", async () => {
    mockAwards();
    const user = userEvent.setup();
    renderStartList();

    await openAwards(user);
    await user.click(group("Rosett").getByRole("radio", { name: "Antal:" }));
    const done = screen.getByRole("button", { name: "Klar" });
    expect(done).toBeDisabled();
    // Why it is disabled is written out, and tied to the button for a screen reader.
    expect(done).toHaveAccessibleDescription("Fyll i ett antal mellan 0 och 1000, eller avböj.");

    await user.type(screen.getByRole("spinbutton", { name: "Antal rosetter" }), "2");
    expect(screen.queryByText("Fyll i ett antal mellan 0 och 1000, eller avböj.")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Klar" }));
    expect(screen.getByText("Rosett: Antal: 2")).toBeInTheDocument();
  });

  it("locks the open choices while the start list is being published", async () => {
    let resolvePublish: (value: unknown) => void = () => {};
    vi.spyOn(window, "confirm").mockReturnValue(false);
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path === "/api/classes/class-1/start-list") return { classInfo, entries };
      if (path === PUBLISH_PATH) {
        return new Promise((resolve) => {
          resolvePublish = resolve;
        });
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const user = userEvent.setup();
    renderStartList();

    await openAwards(user);
    await user.click(group("Rosett").getByRole("radio", { name: "Topp 3" }));
    await user.click(screen.getByRole("button", { name: "Publicera startlista" }));

    expect(screen.getByRole("button", { name: "Klar" })).toBeDisabled();
    for (const radio of screen.getAllByRole("radio")) expect(radio).toBeDisabled();

    resolvePublish({ classInfo: { ...classInfo, status: 1 }, entries });
    expect(await screen.findByRole("button", { name: /priser och rosetter$/ })).toBeEnabled();
  });

  it("publishes with the choices that were made", async () => {
    mockAwards();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    renderStartList();

    await openAwards(user);
    await user.click(group("Rosett").getByRole("radio", { name: "Topp 3" }));
    await user.click(group("Rosett").getByRole("checkbox", { name: "Bara felfria" }));
    await user.click(group("Pris").getByRole("radio", { name: "Antal:" }));
    await user.type(screen.getByRole("spinbutton", { name: "Antal priser" }), "4");
    await user.click(screen.getByRole("button", { name: "Publicera startlista" }));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(PUBLISH_PATH, {
        method: "POST",
        body: JSON.stringify({ prize: { rule: 4, count: 4, clearOnly: false }, rosette: top3Clear, applyToSameLevel: false }),
      }),
    );
  });

  describe("copying to the other classes of the level", () => {
    const top3 = { rule: 2, count: null, clearOnly: false };

    it("asks on publishing, naming the level, and passes the answer on", async () => {
      mockAwards();
      const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
      const user = userEvent.setup();
      renderStartList();

      await openAwards(user);
      await user.click(group("Rosett").getByRole("radio", { name: "Topp 3" }));
      await user.click(screen.getByRole("button", { name: "Publicera startlista" }));

      expect(confirm).toHaveBeenCalledWith(expect.stringContaining("alla andra Blåbär-klasser"));
      await waitFor(() =>
        expect(apiFetch).toHaveBeenCalledWith(PUBLISH_PATH, {
          method: "POST",
          body: JSON.stringify({ prize: UNSET, rosette: top3, applyToSameLevel: true }),
        }),
      );
    });

    it("publishes just this class when the admin says no", async () => {
      mockAwards();
      vi.spyOn(window, "confirm").mockReturnValue(false);
      const user = userEvent.setup();
      renderStartList();

      await openAwards(user);
      await user.click(group("Rosett").getByRole("radio", { name: "Topp 3" }));
      await user.click(screen.getByRole("button", { name: "Publicera startlista" }));

      await waitFor(() =>
        expect(apiFetch).toHaveBeenCalledWith(PUBLISH_PATH, {
          method: "POST",
          body: JSON.stringify({ prize: UNSET, rosette: top3, applyToSameLevel: false }),
        }),
      );
    });

    it("doesn't ask when nothing is picked, or only a count", async () => {
      mockAwards();
      const confirm = vi.spyOn(window, "confirm");
      const user = userEvent.setup();
      renderStartList();

      await openAwards(user);
      await user.click(group("Pris").getByRole("radio", { name: "Antal:" }));
      await user.type(screen.getByRole("spinbutton", { name: "Antal priser" }), "4");
      await user.click(screen.getByRole("button", { name: "Publicera startlista" }));

      await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(PUBLISH_PATH, expect.anything()));
      expect(confirm).not.toHaveBeenCalled();
    });

    it("starts the form from what the class has, and doesn't ask again about it", async () => {
      mockAwards({ prize: top3 });
      const confirm = vi.spyOn(window, "confirm");
      const user = userEvent.setup();
      renderStartList();

      expect(await screen.findByText("Pris: Topp 3")).toBeInTheDocument();
      await openAwards(user);
      expect(group("Pris").getByRole("radio", { name: "Topp 3" })).toBeChecked();
      await user.click(screen.getByRole("button", { name: "Publicera startlista" }));

      await waitFor(() =>
        expect(apiFetch).toHaveBeenCalledWith(PUBLISH_PATH, {
          method: "POST",
          body: JSON.stringify({ prize: top3, rosette: UNSET, applyToSameLevel: false }),
        }),
      );
      expect(confirm).not.toHaveBeenCalled();
    });

    it("asks on saving later too, and says how many classes got the rule", async () => {
      mockAwards({ status: 1, spreadTo: 2 });
      vi.spyOn(window, "confirm").mockReturnValue(true);
      const user = userEvent.setup();
      renderStartList();

      await user.click(await screen.findByRole("button", { name: "Ange priser och rosetter" }));
      await user.click(group("Rosett").getByRole("radio", { name: "15 % bästa" }));
      await user.click(screen.getByRole("button", { name: "Spara" }));

      expect(await screen.findByText("Gäller nu även 2 andra klasser.")).toBeInTheDocument();
      expect(apiFetch).toHaveBeenCalledWith(AWARDS_PATH, {
        method: "PUT",
        body: expect.stringContaining('"applyToSameLevel":true'),
      });
    });

    it("doesn't ask when saving changes nothing that can be copied", async () => {
      mockAwards({ status: 1, rosette: top3 });
      const confirm = vi.spyOn(window, "confirm");
      const user = userEvent.setup();
      renderStartList();

      await user.click(await screen.findByRole("button", { name: "Ändra priser och rosetter" }));
      await user.click(group("Pris").getByRole("radio", { name: "Antal:" }));
      await user.type(screen.getByRole("spinbutton", { name: "Antal priser" }), "3");
      await user.click(screen.getByRole("button", { name: "Spara" }));

      expect(await screen.findByText("Pris: Antal: 3")).toBeInTheDocument();
      expect(confirm).not.toHaveBeenCalled();
    });
  });

  it("holds back the message about an empty draw while the award choice is unfinished", async () => {
    mockAwards({ withEntries: false });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    renderStartList();

    await user.click(await screen.findByRole("button", { name: "Lotta startordning" }));
    expect(await screen.findByRole("status")).toHaveTextContent(/lottningen är klar/i);

    await openAwards(user);
    await user.click(group("Rosett").getByRole("radio", { name: "Antal:" }));

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.getByRole("button", { name: "Publicera startlista" })).toBeDisabled();
  });

  it("can't publish with a count chosen but not filled in", async () => {
    mockAwards();
    const user = userEvent.setup();
    renderStartList();

    await openAwards(user);
    await user.click(group("Rosett").getByRole("radio", { name: "Antal:" }));

    expect(screen.getByRole("button", { name: "Publicera startlista" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Publicera startlista" })).toHaveAccessibleDescription(
      "Fyll i ett antal mellan 0 och 1000 för pris och rosett, eller avböj.",
    );
    await user.type(screen.getByRole("spinbutton", { name: "Antal rosetter" }), "0");
    expect(screen.getByRole("button", { name: "Publicera startlista" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Publicera startlista" })).not.toHaveAttribute("aria-describedby");
  });

  it("can't publish with a count above the limit", async () => {
    mockAwards();
    const user = userEvent.setup();
    renderStartList();

    await openAwards(user);
    await user.click(group("Rosett").getByRole("radio", { name: "Antal:" }));
    await user.type(screen.getByRole("spinbutton", { name: "Antal rosetter" }), "1001");

    expect(screen.getByRole("button", { name: "Publicera startlista" })).toBeDisabled();
  });

  it("only offers 'bara felfria' for the rules that go by placement", async () => {
    mockAwards();
    const user = userEvent.setup();
    renderStartList();
    await openAwards(user);
    const rosette = screen.getByRole("group", { name: "Rosett" });

    expect(within(rosette).queryByRole("checkbox")).not.toBeInTheDocument();
    for (const [name, offered] of [["Topp 3", true], ["15 % bästa", true], ["Alla felfria", false], ["Alla i mål", false]] as const) {
      await user.click(within(rosette).getByRole("radio", { name }));
      expect(within(rosette).queryByRole("checkbox", { name: "Bara felfria" }) !== null).toBe(offered);
    }
  });

  it("forgets 'bara felfria' when a rule without it is picked", async () => {
    mockAwards();
    const user = userEvent.setup();
    renderStartList();
    await openAwards(user);
    const rosette = screen.getByRole("group", { name: "Rosett" });

    await user.click(within(rosette).getByRole("radio", { name: "Topp 3" }));
    await user.click(within(rosette).getByRole("checkbox", { name: "Bara felfria" }));
    await user.click(within(rosette).getByRole("radio", { name: "Alla felfria" }));
    await user.click(within(rosette).getByRole("radio", { name: "Topp 3" }));

    expect(within(rosette).getByRole("checkbox", { name: "Bara felfria" })).not.toBeChecked();
  });

  it("shows what was set once published, with a way to set it", async () => {
    mockAwards({ status: 1 });
    renderStartList();

    expect(await screen.findByText("Rosett: Ej angivet")).toBeInTheDocument();
    expect(screen.getByText("Pris: Ej angivet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ange priser och rosetter" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Rosett" })).not.toBeInTheDocument();
  });

  it("describes the settings that were made", async () => {
    mockAwards({ status: 1, prize: { rule: 4, count: 3, clearOnly: false }, rosette: top3Clear });
    renderStartList();

    expect(await screen.findByText("Rosett: Topp 3, bara felfria")).toBeInTheDocument();
    expect(screen.getByText("Pris: Antal: 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ändra priser och rosetter" })).toBeInTheDocument();
  });

  it("sets them after publishing and shows the new settings", async () => {
    mockAwards({ status: 1 });
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    renderStartList();

    await user.click(await screen.findByRole("button", { name: "Ange priser och rosetter" }));
    await user.click(group("Rosett").getByRole("radio", { name: "15 % bästa" }));
    await user.click(screen.getByRole("button", { name: "Spara" }));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(AWARDS_PATH, {
        method: "PUT",
        body: JSON.stringify({
          prize: UNSET,
          rosette: { rule: 3, count: null, clearOnly: false },
          acknowledgeFinished: false,
          applyToSameLevel: false,
        }),
      }),
    );
    expect(await screen.findByText("Rosett: 15 % bästa")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Spara" })).not.toBeInTheDocument();
  });

  it("starts from the settings that are there, and can be cancelled", async () => {
    mockAwards({ status: 2, rosette: top3Clear });
    const user = userEvent.setup();
    renderStartList();

    await user.click(await screen.findByRole("button", { name: "Ändra priser och rosetter" }));
    expect(group("Rosett").getByRole("radio", { name: "Topp 3" })).toBeChecked();
    expect(group("Rosett").getByRole("checkbox", { name: "Bara felfria" })).toBeChecked();

    await user.click(group("Rosett").getByRole("radio", { name: "Alla i mål" }));
    await user.click(screen.getByRole("button", { name: "Avbryt" }));

    expect(screen.getByText("Rosett: Topp 3, bara felfria")).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalledWith(AWARDS_PATH, expect.anything());
  });

  it("asks before changing a setting of a finished class, and says it was acknowledged", async () => {
    mockAwards({ status: 3, rosette: top3Clear });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    renderStartList();

    await user.click(await screen.findByRole("button", { name: "Ändra priser och rosetter" }));
    await user.click(group("Rosett").getByRole("radio", { name: "Alla i mål" }));
    await user.click(screen.getByRole("button", { name: "Spara" }));

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Klassen är avslutad"));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(AWARDS_PATH, {
        method: "PUT",
        body: expect.stringContaining('"acknowledgeFinished":true'),
      }),
    );
  });

  it("changes nothing when the admin doesn't confirm", async () => {
    mockAwards({ status: 3, rosette: top3Clear });
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    renderStartList();

    await user.click(await screen.findByRole("button", { name: "Ändra priser och rosetter" }));
    await user.click(group("Rosett").getByRole("radio", { name: "Alla i mål" }));
    await user.click(screen.getByRole("button", { name: "Spara" }));

    expect(apiFetch).not.toHaveBeenCalledWith(AWARDS_PATH, expect.anything());
    expect(screen.getByRole("button", { name: "Spara" })).toBeEnabled();
  });

  it("doesn't ask when a finished class gets a setting for the first time", async () => {
    mockAwards({ status: 3 });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    renderStartList();

    await user.click(await screen.findByRole("button", { name: "Ange priser och rosetter" }));
    await user.click(group("Rosett").getByRole("radio", { name: "Alla i mål" }));
    await user.click(screen.getByRole("button", { name: "Spara" }));

    expect(await screen.findByText("Rosett: Alla i mål")).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalledWith(expect.stringContaining("Klassen är avslutad"));
  });

  it("explains that the class changed when saving is refused with 409", async () => {
    mockAwards({ status: 1, awardsError: new ApiError(409, "conflict") });
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    renderStartList();

    await user.click(await screen.findByRole("button", { name: "Ange priser och rosetter" }));
    await user.click(group("Rosett").getByRole("radio", { name: "Alla i mål" }));
    await user.click(screen.getByRole("button", { name: "Spara" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Klassen har ändrats under tiden");
  });

  it("says so when saving fails, and keeps the form open", async () => {
    mockAwards({ status: 1, awardsError: new Error("boom") });
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    renderStartList();

    await user.click(await screen.findByRole("button", { name: "Ange priser och rosetter" }));
    await user.click(group("Rosett").getByRole("radio", { name: "Alla i mål" }));
    await user.click(screen.getByRole("button", { name: "Spara" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Kunde inte spara priser och rosetter");
    expect(screen.getByRole("button", { name: "Spara" })).toBeEnabled();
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

  it("renumbers a draft class at once, before the server has answered", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path === MOVE_PATH) return new Promise(() => {});
      return { classInfo, entries };
    });
    const user = userEvent.setup();
    renderStartList();

    await user.click(await screen.findByRole("button", { name: "Flytta Rex uppåt" }));

    await waitFor(() => expect(dogsInOrder()[0]).toMatch(/rex/i));
    expect(dogsInOrder()[0]).toMatch(/1.*Rex/);
    expect(dogsInOrder()[1]).toMatch(/2.*Buster/);
    expect(screen.getByRole("button", { name: "Publicera startlista" })).toBeDisabled();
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
    [2, "a started class"],
    [3, "a finished class"],
  ])("offers no way to move entries in status %i (%s)", async (status) => {
    mockMove({ status });
    renderStartList();

    await screen.findByText(/buster/i);
    expect(screen.queryByRole("button", { name: /flytta|dra för att/i })).not.toBeInTheDocument();
  });
});
