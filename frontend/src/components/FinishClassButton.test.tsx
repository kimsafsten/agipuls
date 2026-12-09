import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import FinishClassButton from "./FinishClassButton";
import { ApiError, apiFetch } from "@/lib/api";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

function renderButton(props: Partial<React.ComponentProps<typeof FinishClassButton>> = {}) {
  const onFinished = props.onFinished ?? vi.fn();
  render(
    <FinishClassButton
      classId="class-1"
      unscoredCount={0}
      notArrivedCount={0}
      hasUnsavedTime={false}
      disabled={false}
      onFinished={onFinished}
      {...props}
    />,
  );
  return { onFinished };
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

  it("warns about entries without a result", async () => {
    const user = userEvent.setup();
    renderButton({ unscoredCount: 3 });

    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));

    expect(screen.getByText("3 starter saknar resultat.")).toBeInTheDocument();
  });

  it("uses the singular for one entry without a result", async () => {
    const user = userEvent.setup();
    renderButton({ unscoredCount: 1 });

    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));

    expect(screen.getByText("1 start saknar resultat.")).toBeInTheDocument();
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

  it("explains a 409 and returns to the button", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new ApiError(409, "Conflict"));
    const user = userEvent.setup();
    const { onFinished } = renderButton();

    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));
    await user.click(screen.getByRole("button", { name: "Ja, avsluta klassen" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/kan inte avslutas just nu/i);
    expect(screen.getByRole("button", { name: "Avsluta klassen" })).toBeEnabled();
    expect(onFinished).not.toHaveBeenCalled();
  });

  it("shows a generic error for other failures", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new Error("boom"));
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));
    await user.click(screen.getByRole("button", { name: "Ja, avsluta klassen" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/kunde inte avsluta klassen/i);
  });
});
