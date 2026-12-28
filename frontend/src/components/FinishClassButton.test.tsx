import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import FinishClassButton from "./FinishClassButton";
import { ApiError, apiFetch, NetworkError } from "@/lib/api";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

function renderButton(props: Partial<React.ComponentProps<typeof FinishClassButton>> = {}) {
  const onFinished = props.onFinished ?? vi.fn();
  const onFailed = props.onFailed ?? vi.fn();
  const allProps = {
    classId: "class-1",
    unscoredCount: 0,
    notArrivedCount: 0,
    hasUnsavedTime: false,
    referenceTimeToConfirm: null,
    disabled: false,
    ...props,
    onFinished,
    onFailed,
  };
  const { rerender } = render(<FinishClassButton {...allProps} />);
  return {
    onFinished,
    onFailed,
    // Re-renders with changed props, keeping the component's own state (e.g. an open confirmation).
    update: (changed: Partial<React.ComponentProps<typeof FinishClassButton>>) =>
      rerender(<FinishClassButton {...allProps} {...changed} />),
  };
}

describe("FinishClassButton", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("asks for confirmation first and does not call the API until it is given", async () => {
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));

    expect(screen.getByText(/avsluta klassen\?/i)).toBeInTheDocument();
    expect(screen.getByText(/det går inte att ångra/i)).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("scrolls the whole confirmation into view, not only its heading", async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));

    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "nearest" });
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(screen.getByRole("group", { name: "Avsluta klassen?" }));
    // Still read out first by a screen reader.
    expect(screen.getByRole("heading", { name: "Avsluta klassen?" })).toHaveFocus();
    scrollIntoView.mockRestore();
  });

  it("goes back to the button when the secretary cancels", async () => {
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));
    await user.click(screen.getByRole("button", { name: "Avbryt" }));

    expect(screen.getByRole("button", { name: "Avsluta klassen" })).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("finishes the class and calls onFinished after confirming", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({});
    const user = userEvent.setup();
    const { onFinished } = renderButton();

    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));
    await user.click(screen.getByRole("button", { name: "Ja, avsluta klassen" }));

    await waitFor(() => expect(onFinished).toHaveBeenCalled());
    expect(apiFetch).toHaveBeenCalledWith("/api/classes/class-1/finish", { method: "POST" });
  });

  it("confirms the reference time before finishing", async () => {
    vi.mocked(apiFetch).mockResolvedValue({});
    const user = userEvent.setup();
    const { onFinished } = renderButton({ referenceTimeToConfirm: 35.5 });

    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));
    expect(screen.getByText(/referenstiden 35,50 s fastställs samtidigt/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ja, avsluta klassen" }));

    await waitFor(() => expect(onFinished).toHaveBeenCalled());
    expect(vi.mocked(apiFetch).mock.calls).toEqual([
      [
        "/api/classes/class-1/reference-time/confirm",
        { method: "POST", body: JSON.stringify({ referenceTime: 35.5 }) },
      ],
      ["/api/classes/class-1/finish", { method: "POST" }],
    ]);
  });

  it("does not finish the class when the reference time was changed elsewhere", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new ApiError(409, "Conflict"));
    const user = userEvent.setup();
    const { onFailed, onFinished } = renderButton({ referenceTimeToConfirm: 35.5 });

    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));
    await user.click(screen.getByRole("button", { name: "Ja, avsluta klassen" }));

    await waitFor(() => expect(onFailed).toHaveBeenCalled());
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(onFinished).not.toHaveBeenCalled();
  });

  it("is disabled, and says why, while entries have no result", () => {
    renderButton({ unscoredCount: 3 });

    expect(screen.getByRole("button", { name: "Avsluta klassen (3 kvar)" })).toBeDisabled();
    expect(
      screen.getByText("3 hundar saknar resultat. Ge dem ett resultat, diskvalificera dem eller markera dem som ej ankomna först."),
    ).toBeInTheDocument();
  });

  it("says in its label how many entries are left, and drops the number when none are", () => {
    const { update } = renderButton({ unscoredCount: 6 });

    expect(screen.getByRole("button", { name: "Avsluta klassen (6 kvar)" })).toBeInTheDocument();

    update({ unscoredCount: 1 });
    expect(screen.getByRole("button", { name: "Avsluta klassen (1 kvar)" })).toBeInTheDocument();

    update({ unscoredCount: 0 });
    expect(screen.getByRole("button", { name: "Avsluta klassen" })).toBeEnabled();
  });

  it("uses the singular for one entry without a result", () => {
    renderButton({ unscoredCount: 1 });

    expect(
      screen.getByText("1 hund saknar resultat. Ge den ett resultat, diskvalificera den eller markera den som ej ankommen först."),
    ).toBeInTheDocument();
  });

  it("does not let a class be finished once a dog loses its result while the confirmation is open", async () => {
    const user = userEvent.setup();
    const { update } = renderButton();
    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));

    update({ unscoredCount: 1 });

    expect(screen.getByRole("button", { name: "Ja, avsluta klassen" })).toBeDisabled();
    expect(screen.getByText(/1 hund saknar resultat/)).toBeInTheDocument();
  });

  it("says that entries that did not show up are struck from the results", async () => {
    const user = userEvent.setup();
    renderButton({ notArrivedCount: 2 });

    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));

    expect(screen.getByText(/ej ankomna anmälningar \(2\) stryks från resultatlistan/i)).toBeInTheDocument();
  });

  it("shows no warnings when everything is scored and everyone arrived", async () => {
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));

    expect(screen.queryByText(/saknar resultat/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/stryks/i)).not.toBeInTheDocument();
  });

  it("is disabled, and says why, while a typed time is unsaved", () => {
    renderButton({ hasUnsavedTime: true });

    expect(screen.getByRole("button", { name: "Avsluta klassen" })).toBeDisabled();
    expect(screen.getByText(/spara eller rensa den osparade tiden först/i)).toBeInTheDocument();
  });

  it("ties the reasons it is disabled to the button, so a screen reader reads them out", () => {
    renderButton({ hasUnsavedTime: true, unscoredCount: 2 });

    const button = screen.getByRole("button", { name: "Avsluta klassen (2 kvar)" });
    expect(button).toHaveAccessibleDescription(/osparade tiden.*2 hundar saknar resultat/);
  });

  it("has no description while nothing blocks it", () => {
    renderButton();

    expect(screen.getByRole("button", { name: "Avsluta klassen" })).not.toHaveAttribute("aria-describedby");
  });

  it("is disabled while another request is in flight", () => {
    renderButton({ disabled: true });

    expect(screen.getByRole("button", { name: "Avsluta klassen" })).toBeDisabled();
  });

  it("disables both confirmation buttons while the request is in flight", async () => {
    vi.mocked(apiFetch).mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));
    await user.click(screen.getByRole("button", { name: "Ja, avsluta klassen" }));

    expect(await screen.findByRole("button", { name: /avslutar/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Avbryt" })).toBeDisabled();
  });

  it("explains a 409, asks for a refresh and returns to the button", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new ApiError(409, "Conflict"));
    const user = userEvent.setup();
    const { onFinished, onFailed } = renderButton();

    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));
    await user.click(screen.getByRole("button", { name: "Ja, avsluta klassen" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/kan inte avslutas just nu/i);
    expect(screen.getByRole("button", { name: "Avsluta klassen" })).toBeEnabled();
    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(onFinished).not.toHaveBeenCalled();
  });

  // The reference time may have been confirmed even though finishing failed.
  it("shows a generic error for other failures and asks for a refresh", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new Error("boom"));
    const user = userEvent.setup();
    const { onFailed } = renderButton();

    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));
    await user.click(screen.getByRole("button", { name: "Ja, avsluta klassen" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/kunde inte avsluta klassen/i);
    expect(onFailed).toHaveBeenCalledTimes(1);
  });

  it("says that the session has ended on a 401, and does not refetch", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new ApiError(401, ""));
    const user = userEvent.setup();
    const { onFinished, onFailed } = renderButton();

    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));
    await user.click(screen.getByRole("button", { name: "Ja, avsluta klassen" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Du har loggats ut. Skriv upp ändringen och ladda om sidan.");
    expect(screen.getByRole("button", { name: "Avsluta klassen" })).toBeEnabled();
    expect(onFailed).not.toHaveBeenCalled();
    expect(onFinished).not.toHaveBeenCalled();
  });

  it("says that finishing is not confirmed when the request gets no answer", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new NetworkError());
    const user = userEvent.setup();
    const { onFailed } = renderButton();

    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));
    await user.click(screen.getByRole("button", { name: "Ja, avsluta klassen" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/ingen anslutning.*inte bekräftat/i);
    expect(onFailed).toHaveBeenCalledTimes(1);
  });

  it("disables the confirm button when a time becomes unsaved while the confirmation is open", async () => {
    const user = userEvent.setup();
    const { update } = renderButton();

    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));
    expect(screen.getByRole("button", { name: "Ja, avsluta klassen" })).toBeEnabled();

    update({ hasUnsavedTime: true });

    expect(screen.getByRole("button", { name: "Ja, avsluta klassen" })).toBeDisabled();
    expect(screen.getByText(/spara eller rensa den osparade tiden först/i)).toBeInTheDocument();
  });

  describe("focus", () => {
    it("moves to the confirmation heading when the confirmation opens", async () => {
      const user = userEvent.setup();
      renderButton();

      await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));

      expect(screen.getByRole("heading", { name: "Avsluta klassen?" })).toHaveFocus();
    });

    it("returns to the button when the confirmation is cancelled", async () => {
      const user = userEvent.setup();
      renderButton();

      await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));
      await user.click(screen.getByRole("button", { name: "Avbryt" }));

      expect(screen.getByRole("button", { name: "Avsluta klassen" })).toHaveFocus();
    });

    it("returns to the button after a failed attempt", async () => {
      vi.mocked(apiFetch).mockRejectedValueOnce(new Error("boom"));
      const user = userEvent.setup();
      renderButton();

      await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));
      await user.click(screen.getByRole("button", { name: "Ja, avsluta klassen" }));

      await screen.findByRole("alert");
      expect(screen.getByRole("button", { name: "Avsluta klassen" })).toHaveFocus();
    });

    it("does not take focus on first render", () => {
      renderButton();

      expect(screen.getByRole("button", { name: "Avsluta klassen" })).not.toHaveFocus();
    });
  });
});
