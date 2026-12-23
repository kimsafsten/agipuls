import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AddEntryForm, { ClassOptionDto, classLabel, addErrorMessage } from "./AddEntryForm";
import { ApiError } from "@/lib/api";

const classes: ClassOptionDto[] = [
  { id: "c-1-m", type: 0, level: 0, customLevelName: "", sizeCategory: 2 },
  { id: "c-1-l", type: 0, level: 0, customLevelName: "", sizeCategory: 3 },
  { id: "c-2-m", type: 1, level: 1, customLevelName: "", sizeCategory: 2 },
  { id: "c-2-l", type: 1, level: 1, customLevelName: "", sizeCategory: 3 },
];

describe("classLabel", () => {
  it("writes level, type and size, e.g. 'Blåbär A XS'", () => {
    expect(classLabel({ id: "c", type: 0, level: 0, customLevelName: "", sizeCategory: 0 })).toBe("Blåbär A XS");
  });

  it("uses the custom level name for the Annat level", () => {
    expect(classLabel({ id: "c", type: 2, level: 4, customLevelName: "Veteran", sizeCategory: 3 })).toBe(
      "Veteran C L",
    );
  });
});

describe("AddEntryForm", () => {
  it("shows a validation error when required fields, size, or a class selection are missing", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<AddEntryForm classes={classes} onSubmit={onSubmit} />);

    await user.click(screen.getByRole("button", { name: "Lägg till anmälan" }));

    expect(await screen.findByText(/krävs/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("only shows one checkbox per class group, not per size", () => {
    render(<AddEntryForm classes={classes} onSubmit={vi.fn()} />);

    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    expect(screen.getByRole("checkbox", { name: "Blåbär A" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Hoppklass B" })).toBeInTheDocument();
  });

  it("resolves the checked groups and chosen size to the matching class ids", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<AddEntryForm classes={classes} onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText("Förarens namn"), "Anna Andersson");
    await user.type(screen.getByLabelText("Förarens epost"), "anna@example.com");
    await user.type(screen.getByLabelText("Hundens namn"), "Rex");
    await user.type(screen.getByLabelText("Född"), "2022-06-05");
    await user.selectOptions(screen.getByLabelText("Storlek"), "M");
    await user.click(screen.getByRole("checkbox", { name: "Blåbär A" }));
    await user.click(screen.getByRole("checkbox", { name: "Hoppklass B" }));
    await user.click(screen.getByRole("button", { name: "Lägg till anmälan" }));

    expect(onSubmit).toHaveBeenCalledWith({
      handlerName: "Anna Andersson",
      handlerEmail: "anna@example.com",
      dogName: "Rex",
      dogBreed: "",
      dateOfBirth: "2022-06-05",
      classIds: ["c-1-m", "c-2-m"],
    });
  });

  it("includes the breed when given and uses the chosen size", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<AddEntryForm classes={classes} onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText("Förarens namn"), "Anna Andersson");
    await user.type(screen.getByLabelText("Förarens epost"), "anna@example.com");
    await user.type(screen.getByLabelText("Hundens namn"), "Rex");
    await user.type(screen.getByLabelText("Ras (valfritt)"), "Border Collie");
    await user.type(screen.getByLabelText("Född"), "2022-06-05");
    await user.selectOptions(screen.getByLabelText("Storlek"), "L");
    await user.click(screen.getByRole("checkbox", { name: "Blåbär A" }));
    await user.click(screen.getByRole("button", { name: "Lägg till anmälan" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ dogBreed: "Border Collie", classIds: ["c-1-l"] }),
    );
  });

  // Hoppklass has no size M, as when the admin has deleted it.
  const classesWithGap = classes.filter((c) => c.id !== "c-2-m");

  async function fillDog(user: ReturnType<typeof userEvent.setup>, size: string) {
    await user.type(screen.getByLabelText("Förarens namn"), "Anna Andersson");
    await user.type(screen.getByLabelText("Förarens epost"), "anna@example.com");
    await user.type(screen.getByLabelText("Hundens namn"), "Rex");
    await user.type(screen.getByLabelText("Född"), "2022-06-05");
    await user.selectOptions(screen.getByLabelText("Storlek"), size);
  }

  it("adds nothing and names the picked class that lacks the size, until it is unchecked", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<AddEntryForm classes={classesWithGap} onSubmit={onSubmit} />);

    await fillDog(user, "M");
    await user.click(screen.getByRole("checkbox", { name: "Blåbär A" }));
    await user.click(screen.getByRole("checkbox", { name: "Hoppklass B" }));
    await user.click(screen.getByRole("button", { name: "Lägg till anmälan" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Inget lades till. Storlek M saknas i: Hoppklass B. Byt storlek eller avmarkera klassen.",
    );
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Hundens namn")).toHaveValue("Rex");

    await user.click(screen.getByRole("checkbox", { name: "Hoppklass B" }));
    await user.click(screen.getByRole("button", { name: "Lägg till anmälan" }));

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ classIds: ["c-1-m"] }));
  });

  it("names every class when none of the picked classes has the size", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    const classesWithTwoGaps = [...classesWithGap, { ...classes[1], id: "c-3-l", type: 2 }];
    render(<AddEntryForm classes={classesWithTwoGaps} onSubmit={onSubmit} />);

    await fillDog(user, "M");
    await user.click(screen.getByRole("checkbox", { name: "Hoppklass B" }));
    await user.click(screen.getByRole("checkbox", { name: "Blåbär C" }));
    await user.click(screen.getByRole("button", { name: "Lägg till anmälan" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Inget lades till. Storlek M saknas i: Hoppklass B, Blåbär C. Byt storlek eller avmarkera klasserna.",
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("drops a picked class that is gone after a refetch and says so", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    const { rerender } = render(<AddEntryForm classes={classes} onSubmit={onSubmit} />);

    await fillDog(user, "M");
    await user.click(screen.getByRole("checkbox", { name: "Blåbär A" }));
    await user.click(screen.getByRole("checkbox", { name: "Hoppklass B" }));
    // Hoppklass is deleted in every size.
    rerender(<AddEntryForm classes={classes.filter((c) => c.type !== 1)} onSubmit={onSubmit} />);
    await user.click(screen.getByRole("button", { name: "Lägg till anmälan" }));

    expect(screen.getByRole("alert")).toHaveTextContent("En vald klass finns inte längre");
    expect(onSubmit).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Lägg till anmälan" }));

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ classIds: ["c-1-m"] }));
  });
});

describe("addErrorMessage", () => {
  it.each([
    ["Dog 'Rex' is already entered in all of the selected classes.", "Hunden är redan anmäld i alla valda klasser."],
    [
      "Dog 'Rex' has a struck entry in one of the selected classes. Undo the strike first.",
      "Hunden har en struken anmälan i en av klasserna. Ångra strykningen först.",
    ],
    ["Entries can no longer be added to a finished class.", "Anmälningar kan inte läggas till i en avslutad klass."],
    ["A class changed while the entries were being added. Try again.", "Klassen ändrades samtidigt. Försök igen."],
  ])("translates the conflict %s", (body, expected) => {
    expect(addErrorMessage(new ApiError(409, body))).toBe(expected);
  });

  it("falls back to a general message for other errors", () => {
    expect(addErrorMessage(new Error("offline"))).toBe("Kunde inte lägga till anmälan. Försök igen.");
  });

  it("limits how long the names, the email and the breed can be, and how early the dog was born", () => {
    render(<AddEntryForm classes={classes} onSubmit={vi.fn()} />);

    expect(screen.getByLabelText("Förarens namn")).toHaveAttribute("maxlength", "100");
    expect(screen.getByLabelText("Förarens epost")).toHaveAttribute("maxlength", "254");
    expect(screen.getByLabelText("Hundens namn")).toHaveAttribute("maxlength", "50");
    expect(screen.getByLabelText("Ras (valfritt)")).toHaveAttribute("maxlength", "50");
    expect(screen.getByLabelText("Född")).toHaveAttribute("min", "1900-01-01");
  });
});
