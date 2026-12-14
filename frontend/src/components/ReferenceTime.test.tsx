import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ReferenceTime from "./ReferenceTime";
import { ApiError, apiFetch } from "@/lib/api";
import type { ResultClassInfoDto } from "@/lib/secretary";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

function renderReferenceTime(changes: Partial<ResultClassInfoDto> = {}) {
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
    referenceTimeDue: false,
    ...changes,
  };
  const onChanged = vi.fn();
  render(<ReferenceTime classId="class-1" classInfo={classInfo} onChanged={onChanged} />);
  return { onChanged, user: userEvent.setup() };
}

const button = (name: string) => screen.getByRole("button", { name });

describe("ReferenceTime", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("warns when the reference time is due", () => {
    renderReferenceTime({ referenceTimeDue: true });

    expect(screen.getByRole("status")).toHaveTextContent("5 hundar har gått i mål. Fastställ referenstiden.");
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

  it.each([
    [{ referenceTimeConfirmed: true }, /är fastställd och kan inte ändras/],
    [{ status: 3 }, /klassen är avslutad/],
  ])("is disabled with an explanation once final (%o)", (changes, explanation) => {
    renderReferenceTime(changes);

    expect(button("Ändra referenstid")).toBeDisabled();
    expect(screen.getByText(explanation)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Fastställ referenstid" })).not.toBeInTheDocument();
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
