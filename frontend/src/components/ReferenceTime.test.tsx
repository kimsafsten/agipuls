import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ReferenceTime from "./ReferenceTime";
import { ApiError, apiFetch, NetworkError } from "@/lib/api";
import type { ResultClassInfoDto } from "@/lib/secretary";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

function renderReferenceTime(
  changes: Partial<ResultClassInfoDto> = {},
  variant: "line" | "box" = "box",
  isCorrection = false,
) {
  const classInfo: ResultClassInfoDto = {
    type: 0,
    level: 0,
    customLevelName: "",
    sizeCategory: 2,
    judgeName: "",
    status: 2,
    courseLength: 120,
    referenceTime: 35.5,
    competitionId: "comp-1",
    competitionName: "Club Championship",
    refusalCounts: true,
    maxRefusalsBeforeDQ: 3,
    allowNoTimeResults: false,
    usesReferenceTime: true,
    referenceTimeConfirmed: false,
    referenceTimeDue: true,
    ...changes,
  };
  const onChanged = vi.fn();
  render(
    <ReferenceTime
      classId="class-1"
      classInfo={classInfo}
      onChanged={onChanged}
      variant={variant}
      isCorrection={isCorrection}
    />,
  );
  return { onChanged, user: userEvent.setup() };
}

const button = (name: string) => screen.getByRole("button", { name });

describe("ReferenceTime", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("warns when the reference time is due", () => {
    renderReferenceTime();

    expect(screen.getByRole("status")).toHaveTextContent("5 hundar har gått i mål. Fastställ referenstiden.");
  });

  it("lets a confirmed time be changed when correcting a finished class", () => {
    renderReferenceTime({ status: 3, referenceTimeConfirmed: true, referenceTimeDue: false }, "line", true);

    expect(button("Ändra referenstid")).toBeInTheDocument();
  });

  it("says what changing the time of a finished class does", async () => {
    const { user } = renderReferenceTime(
      { status: 3, referenceTimeConfirmed: true, referenceTimeDue: false },
      "line",
      true,
    );

    await user.click(button("Ändra referenstid"));

    expect(screen.getByRole("textbox", { name: /ny referenstid/i })).toHaveAccessibleDescription(
      "Ändringen räknar om tidsfel och placeringar för hela klassen.",
    );
  });

  it("leaves that out while the class is being scored", async () => {
    const { user } = renderReferenceTime({ referenceTimeDue: false }, "line");

    await user.click(button("Ändra referenstid"));

    expect(screen.queryByText(/räknar om tidsfel/i)).not.toBeInTheDocument();
  });

  it("has no time to correct when the rule set doesn't use one", () => {
    renderReferenceTime({ status: 3, usesReferenceTime: false, referenceTimeDue: false }, "line", true);

    expect(screen.queryByRole("button", { name: "Ändra referenstid" })).not.toBeInTheDocument();
  });

  it("saves a new time typed with a decimal comma", async () => {
    vi.mocked(apiFetch).mockResolvedValue({});
    const { user, onChanged } = renderReferenceTime();

    await user.click(button("Ändra referenstid"));
    await user.clear(screen.getByLabelText(/ny referenstid/i));
    await user.type(screen.getByLabelText(/ny referenstid/i), "40,25");
    await user.click(button("Spara"));

    expect(apiFetch).toHaveBeenCalledWith("/api/classes/class-1/reference-time", {
      method: "PUT",
      body: JSON.stringify({ referenceTime: 40.25 }),
    });
    expect(onChanged).toHaveBeenCalled();
  });

  it("rejects an invalid time without calling the API", async () => {
    const { user } = renderReferenceTime();

    await user.click(button("Ändra referenstid"));
    await user.clear(screen.getByLabelText(/ny referenstid/i));
    await user.click(button("Spara"));

    expect(screen.getByRole("alert")).toHaveTextContent(/större än 0/);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("rejects a time over the maximum without calling the API", async () => {
    const { user } = renderReferenceTime();

    await user.click(button("Ändra referenstid"));
    await user.clear(screen.getByLabelText(/ny referenstid/i));
    await user.type(screen.getByLabelText(/ny referenstid/i), "1000");
    await user.click(button("Spara"));

    expect(screen.getByRole("alert")).toHaveTextContent(/högst 999,99/);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("asks before confirming the time", async () => {
    vi.mocked(apiFetch).mockResolvedValue({});
    const { user } = renderReferenceTime();

    await user.click(button("Fastställ referenstid"));
    expect(screen.getByText(/fastställ 35,50 s\?/i)).toHaveFocus();
    expect(apiFetch).not.toHaveBeenCalled();
    await user.click(button("Ja, fastställ"));

    expect(apiFetch).toHaveBeenCalledWith("/api/classes/class-1/reference-time/confirm", {
      method: "POST",
      body: JSON.stringify({ referenceTime: 35.5 }),
    });
  });

  it.each(["Ändra referenstid", "Fastställ referenstid"])(
    "puts focus back on “%s” when the secretary cancels",
    async (name) => {
      const { user } = renderReferenceTime();

      await user.click(button(name));
      await user.click(button("Avbryt"));

      expect(button(name)).toHaveFocus();
    },
  );

  it("moves focus to the field when the form opens", async () => {
    const { user } = renderReferenceTime();

    await user.click(button("Ändra referenstid"));

    expect(screen.getByLabelText(/ny referenstid/i)).toHaveFocus();
  });

  it("shows nothing until the time is due", () => {
    renderReferenceTime({ referenceTimeDue: false });

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByText(/referenstid/i)).not.toBeInTheDocument();
  });

  it("lets the time be corrected from the line before it is due", async () => {
    const { user } = renderReferenceTime({ referenceTimeDue: false }, "line");

    expect(screen.getByText(/bana 120 m · referenstid 35,50 s/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Fastställ referenstid" })).not.toBeInTheDocument();
    await user.click(button("Ändra referenstid"));

    expect(screen.getByLabelText(/ny referenstid/i)).toHaveValue("35,50");
  });

  it("leaves the buttons to the box once the time is due", () => {
    renderReferenceTime({}, "line");

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it.each([
    [{ referenceTimeConfirmed: true }, /35,50 s \(fastställd\)/],
    [{ status: 3 }, /referenstid 35,50 s/i],
  ])("has no way to change a final time (%o)", (changes, text) => {
    renderReferenceTime({ referenceTimeDue: false, ...changes }, "line");

    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("says the reference time is not confirmed as saved when the request gets no answer", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new NetworkError());
    const { user } = renderReferenceTime();

    await user.click(button("Fastställ referenstid"));
    await user.click(button("Ja, fastställ"));

    expect(await screen.findByRole("alert")).toHaveTextContent(/ingen anslutning.*inte bekräftad/i);
  });

  it("says that the session has ended on a 401, and does not refetch", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new ApiError(401, ""));
    const { user, onChanged } = renderReferenceTime();

    await user.click(button("Fastställ referenstid"));
    await user.click(button("Ja, fastställ"));

    expect(await screen.findByRole("alert")).toHaveTextContent("Du har loggats ut. Skriv upp ändringen och ladda om sidan.");
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("refetches when the server says the class has changed", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new ApiError(409, "Conflict"));
    const { user, onChanged } = renderReferenceTime();

    await user.click(button("Fastställ referenstid"));
    await user.click(button("Ja, fastställ"));

    expect(await screen.findByRole("alert")).toHaveTextContent(/ändrats av någon annan/);
    expect(onChanged).toHaveBeenCalled();
  });
});
