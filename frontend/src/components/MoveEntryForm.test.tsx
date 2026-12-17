import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MoveEntryForm, { MoveClassDto, moveErrorMessage } from "./MoveEntryForm";
import { apiFetch, ApiError } from "@/lib/api";
import { EntryDto } from "@/lib/entries";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

const moveClass = (id: string, level: number, sizeCategory: number, status = 0): MoveClassDto => ({
  id,
  type: 0,
  level,
  customLevelName: "",
  sizeCategory,
  status,
});

const classes = [
  moveClass("blabar-s", 0, 1),
  moveClass("blabar-m", 0, 2),
  moveClass("hopp-s", 1, 1),
  moveClass("agility-s", 2, 1, 3),
  moveClass("hallon-s", 3, 1, 2),
];

const entry: EntryDto = {
  id: "e1",
  classId: "blabar-s",
  classType: 0,
  classLevel: 0,
  classCustomLevelName: "",
  classSizeCategory: 1,
  classStatus: 0,
  dogId: "d1",
  dogName: "Rex",
  dogBreed: "Border Collie",
  dateOfBirth: "2022-06-05",
  handlerName: "Anna Andersson",
  handlerEmail: "anna@example.com",
  startNumber: null,
  isStruck: false,
};

const otherEntry: EntryDto = { ...entry, id: "e2", classId: "hallon-s", classLevel: 3 };

function renderForm(shown: EntryDto = entry) {
  const onDone = vi.fn().mockResolvedValue(undefined);
  const onFailed = vi.fn().mockResolvedValue(undefined);
  render(<MoveEntryForm entry={shown} dogEntries={[shown, otherEntry]} classes={classes} onDone={onDone} onFailed={onFailed} />);
  return { onDone, onFailed, user: userEvent.setup() };
}

const optionsOf = (label: RegExp) =>
  Array.from((screen.getByLabelText(label) as HTMLSelectElement).options)
    .filter((o) => !o.disabled)
    .map((o) => o.textContent);

describe("MoveEntryForm", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
    vi.restoreAllMocks();
  });

  it("offers the classes of the same size that are open and new to the dog, and the other sizes", () => {
    renderForm();

    expect(optionsOf(/ny klass/i)).toEqual(["Hoppklass A S"]);
    expect(optionsOf(/ny storlek/i)).toEqual(["XS", "M", "L", "XL"]);
    expect(screen.getByRole("button", { name: "Byt klass" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Byt storlek" })).toBeDisabled();
  });

  it("moves the entry to the chosen class", async () => {
    const moved = [{ ...entry, id: "e9", classId: "hopp-s" }];
    vi.mocked(apiFetch).mockResolvedValue(moved);
    const { onDone, user } = renderForm();

    await user.selectOptions(screen.getByLabelText(/ny klass/i), "hopp-s");
    await user.click(screen.getByRole("button", { name: "Byt klass" }));

    expect(apiFetch).toHaveBeenCalledWith("/api/entries/e1/move", {
      method: "POST",
      body: JSON.stringify({ targetClassId: "hopp-s" }),
    });
    expect(onDone).toHaveBeenCalledWith(moved, "move");
  });

  it("duplicates the entry into the chosen class without asking", async () => {
    const created = [{ ...entry, id: "e9", classId: "hopp-s" }];
    vi.mocked(apiFetch).mockResolvedValue(created);
    const confirmSpy = vi.spyOn(window, "confirm");
    const { onDone, user } = renderForm();

    await user.selectOptions(screen.getByLabelText(/ny klass/i), "hopp-s");
    await user.click(screen.getByRole("button", { name: "Kopiera" }));

    expect(confirmSpy).not.toHaveBeenCalled();
    expect(apiFetch).toHaveBeenCalledWith("/api/entries/e1/duplicate", {
      method: "POST",
      body: JSON.stringify({ targetClassId: "hopp-s" }),
    });
    expect(onDone).toHaveBeenCalledWith(created, "duplicate");
  });

  it.each([
    [true, 1],
    [false, 0],
  ])("asks before duplicating into a started class (answer %s)", async (answer, calls) => {
    vi.mocked(apiFetch).mockResolvedValue([]);
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(answer);
    render(<MoveEntryForm entry={entry} dogEntries={[entry]} classes={classes} onDone={vi.fn()} onFailed={vi.fn()} />);
    const user = userEvent.setup();

    await user.selectOptions(screen.getByLabelText(/ny klass/i), "hallon-s");
    await user.click(screen.getByRole("button", { name: "Kopiera" }));

    expect(confirmSpy).toHaveBeenCalledWith(
      "Lägga till Rex i Hallon A S? Klassen har startat, så anmälan kan inte tas bort efteråt.",
    );
    expect(apiFetch).toHaveBeenCalledTimes(calls);
  });

  it("only lets an entry in a finished class be duplicated, also into another size", async () => {
    const { user } = renderForm({ ...entry, classStatus: 3 });

    expect(optionsOf(/ny klass/i)).toEqual(["Blåbär A M", "Hoppklass A S"]);
    await user.selectOptions(screen.getByLabelText(/ny klass/i), "hopp-s");

    expect(screen.getByRole("button", { name: "Kopiera" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Byt klass" })).toBeDisabled();
    expect(screen.getByLabelText(/ny storlek/i)).toBeDisabled();
    expect(screen.getByRole("button", { name: "Byt storlek" })).toBeDisabled();
    expect(screen.getByText(/kan bara kopieras/i)).toBeInTheDocument();
  });

  it("only lets an entry in a started class be duplicated, also into another size", async () => {
    const { user } = renderForm({ ...entry, classStatus: 2 });

    expect(optionsOf(/ny klass/i)).toEqual(["Blåbär A M", "Hoppklass A S"]);
    await user.selectOptions(screen.getByLabelText(/ny klass/i), "blabar-m");

    expect(screen.getByRole("button", { name: "Kopiera" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Byt klass" })).toBeDisabled();
    expect(screen.getByLabelText(/ny storlek/i)).toBeDisabled();
    expect(screen.getByRole("button", { name: "Byt storlek" })).toBeDisabled();
    expect(screen.getByText(/markera den här anmälan som ej ankommen/i)).toBeInTheDocument();
  });

  it("asks before moving into a started class", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<MoveEntryForm entry={entry} dogEntries={[entry]} classes={classes} onDone={vi.fn()} onFailed={vi.fn()} />);
    const user = userEvent.setup();

    await user.selectOptions(screen.getByLabelText(/ny klass/i), "hallon-s");
    await user.click(screen.getByRole("button", { name: "Byt klass" }));

    expect(confirmSpy).toHaveBeenCalledWith(
      "Flytta Rex till Hallon A S? Klassen har startat, så anmälan kan inte flyttas eller tas bort efteråt.",
    );
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("warns when a size change moves into a started class", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    const withStartedM = [...classes, moveClass("blabar-m-started", 0, 3, 2)];
    render(<MoveEntryForm entry={entry} dogEntries={[entry]} classes={withStartedM} onDone={vi.fn()} onFailed={vi.fn()} />);
    const user = userEvent.setup();

    await user.selectOptions(screen.getByLabelText(/ny storlek/i), "3");
    await user.click(screen.getByRole("button", { name: "Byt storlek" }));

    expect(confirmSpy).toHaveBeenCalledWith(
      "Byta storlek på Rex? Dessa anmälningar flyttas:\nBlåbär A S → Blåbär A L\n" +
        "Anmälningar i klasser som har startat kan inte flyttas tillbaka.",
    );
  });

  it("lists every entry that moves before changing the size", async () => {
    vi.mocked(apiFetch).mockResolvedValue([]);
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { user } = renderForm();

    await user.selectOptions(screen.getByLabelText(/ny storlek/i), "2");
    await user.click(screen.getByRole("button", { name: "Byt storlek" }));

    expect(confirmSpy).toHaveBeenCalledWith(
      "Byta storlek på Rex? Dessa anmälningar flyttas:\nBlåbär A S → Blåbär A M\nHallon A S → Hallon A M",
    );
    expect(apiFetch).toHaveBeenCalledWith("/api/entries/e1/size", {
      method: "POST",
      body: JSON.stringify({ sizeCategory: 2 }),
    });
  });

  it("changes nothing when the size change is cancelled", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const { onDone, user } = renderForm();

    await user.selectOptions(screen.getByLabelText(/ny storlek/i), "2");
    await user.click(screen.getByRole("button", { name: "Byt storlek" }));

    expect(apiFetch).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("shows which class stopped the move", async () => {
    vi.mocked(apiFetch).mockRejectedValue(
      new ApiError(409, JSON.stringify({ reason: "ClassFinished", classId: "agility-s" })),
    );
    const { onDone, onFailed, user } = renderForm();

    await user.selectOptions(screen.getByLabelText(/ny klass/i), "hopp-s");
    await user.click(screen.getByRole("button", { name: "Byt klass" }));

    expect(await screen.findByText("Inget flyttades. Agilityklass A S är avslutad.")).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
    expect(onFailed).toHaveBeenCalledWith(expect.objectContaining({ status: 409 }));
  });

  it("forgets a chosen class that is no longer a target", async () => {
    const form = (shownClasses: MoveClassDto[]) => (
      <MoveEntryForm entry={entry} dogEntries={[entry]} classes={shownClasses} onDone={vi.fn()} onFailed={vi.fn()} />
    );
    const { rerender } = render(form(classes));
    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText(/ny klass/i), "hopp-s");

    rerender(form(classes.map((c) => (c.id === "hopp-s" ? { ...c, status: 3 } : c))));

    expect(screen.getByRole("button", { name: "Byt klass" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Kopiera" })).toBeDisabled();
  });
});

describe("moveErrorMessage", () => {
  const blocked = (reason: string, classId = "hopp-s") => new ApiError(409, JSON.stringify({ reason, classId }));

  it.each([
    ["ClassStarted", "Inget flyttades. Hoppklass A S har startat."],
    ["AlreadyEntered", "Inget flyttades. Hunden är redan anmäld i Hoppklass A S."],
    ["NoMatchingClass", "Inget flyttades. Hoppklass A S har ingen motsvarande klass i den nya storleken."],
  ])("translates %s", (reason, expected) => {
    expect(moveErrorMessage(blocked(reason), classes)).toBe(expected);
  });

  it("copes with a class it does not know", () => {
    expect(moveErrorMessage(blocked("ClassFinished", "gone"), classes)).toBe("Inget flyttades. En klass är avslutad.");
  });

  it("asks to retry when the class changed while saving", () => {
    const error = new ApiError(409, "A class changed while the entry was being moved. Try again.");

    expect(moveErrorMessage(error, classes)).toBe("Klassen ändrades samtidigt. Försök igen.");
  });

  it("says that nothing was added when duplicating fails", () => {
    expect(moveErrorMessage(blocked("AlreadyEntered"), classes, "duplicate")).toBe(
      "Inget lades till. Hunden är redan anmäld i Hoppklass A S.",
    );
    expect(moveErrorMessage(new Error("offline"), classes, "duplicate")).toBe(
      "Kunde inte lägga till anmälan. Försök igen.",
    );
  });

  it("is generic for any other failure", () => {
    expect(moveErrorMessage(new ApiError(404, "Not Found"), classes)).toBe("Kunde inte flytta anmälan. Försök igen.");
    expect(moveErrorMessage(new Error("offline"), classes)).toBe("Kunde inte flytta anmälan. Försök igen.");
  });
});
