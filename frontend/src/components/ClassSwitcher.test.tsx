import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import ClassSwitcher from "./ClassSwitcher";
import { apiFetch } from "@/lib/api";

const replace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

function renderSwitcher(currentClassId = "class-2") {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <ClassSwitcher competitionId="comp-1" currentClassId={currentClassId} />
    </SWRConfig>,
  );
}

// type 0 = Agility, level 0 = Nybörjare; sizes 1, 2 and 3 are the three sizes.
function aClass(id: string, sizeCategory: number) {
  return { id, type: 0, level: 0, customLevelName: "", sizeCategory, judgeName: "Kim", status: 2 };
}

function competitionWith(classes: object[]) {
  return {
    competition: { id: "comp-1", name: "Klubbmästerskap", location: "Uppsala", date: "2026-09-12", contactEmail: "" },
    classes,
    resultsMayChange: true,
  };
}

describe("ClassSwitcher", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
    replace.mockReset();
  });

  it("lists the classes of the competition with the current one selected", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([aClass("class-1", 1), aClass("class-2", 2), aClass("class-3", 3)]));

    renderSwitcher();

    const select = await screen.findByRole("combobox", { name: "Byt klass" });
    expect(apiFetch).toHaveBeenCalledWith("/api/public/competitions/comp-1");
    expect(screen.getAllByRole("option")).toHaveLength(3);
    expect(select).toHaveValue("class-2");
  });

  it("goes to the chosen class when Visa is pressed, without adding a page to the history", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([aClass("class-1", 1), aClass("class-2", 2)]));
    const user = userEvent.setup();

    renderSwitcher();
    await user.selectOptions(await screen.findByRole("combobox", { name: "Byt klass" }), "class-1");
    await user.click(screen.getByRole("button", { name: "Visa" }));

    expect(replace).toHaveBeenCalledWith("/competitions/comp-1/results/class-1");
  });

  it("does not go anywhere just by choosing a class, so that arrowing through the options is safe", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([aClass("class-1", 1), aClass("class-2", 2), aClass("class-3", 3)]));
    const user = userEvent.setup();

    renderSwitcher();
    await user.selectOptions(await screen.findByRole("combobox", { name: "Byt klass" }), "class-1");
    await user.selectOptions(screen.getByRole("combobox", { name: "Byt klass" }), "class-3");

    expect(replace).not.toHaveBeenCalled();
  });

  it("has Visa off while the class being shown is the one chosen", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([aClass("class-1", 1), aClass("class-2", 2)]));
    const user = userEvent.setup();

    renderSwitcher();
    await screen.findByRole("combobox", { name: "Byt klass" });
    expect(screen.getByRole("button", { name: "Visa" })).toBeDisabled();

    await user.selectOptions(screen.getByRole("combobox", { name: "Byt klass" }), "class-1");
    expect(screen.getByRole("button", { name: "Visa" })).toBeEnabled();
  });

  it("is left out when the competition has only the one class", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([aClass("class-2", 2)]));

    renderSwitcher();

    await vi.waitFor(() => expect(apiFetch).toHaveBeenCalled());
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("is left out when the current class is not among the classes", async () => {
    vi.mocked(apiFetch).mockResolvedValue(competitionWith([aClass("class-1", 1), aClass("class-3", 3)]));

    renderSwitcher();

    await vi.waitFor(() => expect(apiFetch).toHaveBeenCalled());
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("is left out, without an error, when the classes cannot be fetched", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("offline"));

    renderSwitcher();

    await vi.waitFor(() => expect(apiFetch).toHaveBeenCalled());
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
