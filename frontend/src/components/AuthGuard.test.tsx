import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import AuthGuard from "./AuthGuard";
import { getRole, getToken } from "@/lib/auth";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
}));

vi.mock("@/lib/auth", () => ({
  getToken: vi.fn(),
  getRole: vi.fn(),
}));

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
      <AuthGuard>
        <p>Secret</p>
      </AuthGuard>,
    );

    expect(replace).toHaveBeenCalledWith("/login");
    expect(screen.queryByText("Secret")).not.toBeInTheDocument();
  });

  it("redirects to /login and renders nothing when the role is not Admin", () => {
    vi.mocked(getToken).mockReturnValue("abc123");
    vi.mocked(getRole).mockReturnValue("Domare");

    render(
      <AuthGuard>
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
      <AuthGuard>
        <p>Secret</p>
      </AuthGuard>,
    );

    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByText("Secret")).toBeInTheDocument();
  });
});
