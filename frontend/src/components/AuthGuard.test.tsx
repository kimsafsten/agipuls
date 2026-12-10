import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import AuthGuard from "./AuthGuard";
import { getRole, getToken } from "@/lib/auth";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
}));

vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, getToken: vi.fn(), getRole: vi.fn() };
});

describe("AuthGuard", () => {
  afterEach(() => {
    replace.mockReset();
    vi.mocked(getToken).mockReset();
    vi.mocked(getRole).mockReset();
  });

  it("redirects to /login and renders nothing when there is no token", () => {
    vi.mocked(getToken).mockReturnValue(null);
    vi.mocked(getRole).mockReturnValue(null);

    render(
      <AuthGuard role="Admin">
        <p>Secret</p>
      </AuthGuard>,
    );

    expect(replace).toHaveBeenCalledWith("/login");
    expect(screen.queryByText("Secret")).not.toBeInTheDocument();
  });

  it("redirects to /login and renders nothing when the role is unknown", () => {
    vi.mocked(getToken).mockReturnValue("abc123");
    vi.mocked(getRole).mockReturnValue("Domare");

    render(
      <AuthGuard role="Admin">
        <p>Secret</p>
      </AuthGuard>,
    );

    expect(replace).toHaveBeenCalledWith("/login");
    expect(screen.queryByText("Secret")).not.toBeInTheDocument();
  });

  it("renders children and does not redirect when authorized as Admin", () => {
    vi.mocked(getToken).mockReturnValue("abc123");
    vi.mocked(getRole).mockReturnValue("Admin");

    render(
      <AuthGuard role="Admin">
        <p>Secret</p>
      </AuthGuard>,
    );

    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByText("Secret")).toBeInTheDocument();
  });

  it("redirects a Secretary away from an Admin-only guard to the secretary area", () => {
    vi.mocked(getToken).mockReturnValue("abc123");
    vi.mocked(getRole).mockReturnValue("Secretary");

    render(
      <AuthGuard role="Admin">
        <p>Secret</p>
      </AuthGuard>,
    );

    expect(replace).toHaveBeenCalledWith("/secretary");
    expect(screen.queryByText("Secret")).not.toBeInTheDocument();
  });

  it("redirects an Admin away from a Secretary-only guard to the admin area", () => {
    vi.mocked(getToken).mockReturnValue("abc123");
    vi.mocked(getRole).mockReturnValue("Admin");

    render(
      <AuthGuard role="Secretary">
        <p>Secret</p>
      </AuthGuard>,
    );

    expect(replace).toHaveBeenCalledWith("/admin");
    expect(screen.queryByText("Secret")).not.toBeInTheDocument();
  });

  it("renders children and does not redirect when authorized as Secretary", () => {
    vi.mocked(getToken).mockReturnValue("abc123");
    vi.mocked(getRole).mockReturnValue("Secretary");

    render(
      <AuthGuard role="Secretary">
        <p>Secret</p>
      </AuthGuard>,
    );

    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByText("Secret")).toBeInTheDocument();
  });

  // A full page load renders on the server first and then hydrates, unlike the tests above.
  it.each<[string, "Admin" | "Secretary", string | null, string | null, string[][]]>([
    ["a signed-in admin", "Admin", "abc123", "Admin", []],
    ["a signed-in secretary", "Secretary", "abc123", "Secretary", []],
    ["a signed-out user", "Admin", null, null, [["/login"]]],
    ["a secretary on an admin page", "Admin", "abc123", "Secretary", [["/secretary"]]],
  ])("redirects correctly on a full page load for %s", (_name, guard, token, role, expected) => {
    vi.mocked(getToken).mockReturnValue(token);
    vi.mocked(getRole).mockReturnValue(role);
    const ui = (
      <AuthGuard role={guard}>
        <p>Secret</p>
      </AuthGuard>
    );
    const container = document.body.appendChild(document.createElement("div"));
    container.innerHTML = renderToString(ui);

    render(ui, { container, hydrate: true });

    expect(replace.mock.calls).toEqual(expected);
  });
});
