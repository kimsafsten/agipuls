"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ApiError, apiFetch, NetworkError } from "@/lib/api";
import { homePathForRole, setSession } from "@/lib/auth";
import Logo from "@/components/Logo";

// The server may be waking up after a quiet spell, which takes longer than a request normally may.
const LOGIN_TIMEOUT_MS = 60_000;

type LoginResponse = { token: string; role: string };

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await apiFetch<LoginResponse>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ identifier, password }),
        timeoutMs: LOGIN_TIMEOUT_MS,
      });
      setSession(response.token, response.role);
      router.push(homePathForRole(response.role));
    } catch (err) {
      setError(
        err instanceof NetworkError
          ? "Ingen anslutning till servern. Försök igen om en stund."
          : err instanceof ApiError && err.status === 429
            ? "För många försök. Vänta några minuter och försök igen."
            : "Fel e-post/användarnamn eller lösenord.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto mt-8 max-w-sm space-y-4">
      <Logo className="mx-auto h-24 w-auto" />
      <h1 className="font-heading text-2xl font-extrabold text-navy">Logga in</h1>

      <label className="block">
        <span className="block text-sm font-medium">E-post eller användarnamn</span>
        <input
          className="mt-1 w-full rounded border px-3 py-2"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          autoComplete="username"
        />
      </label>

      <label className="block">
        <span className="block text-sm font-medium">Lösenord</span>
        <input
          type="password"
          className="mt-1 w-full rounded border px-3 py-2"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />
      </label>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <button
        type="submit"
        disabled={submitting}
        className="rounded bg-purple px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {submitting ? "Loggar in…" : "Logga in"}
      </button>

      <p className="text-sm">
        <Link href="/forgot-password" className="underline">
          Glömt lösenord?
        </Link>
      </p>

      <p className="text-sm">
        Ny förening?{" "}
        <Link href="/register" className="underline">
          Skapa konto
        </Link>
      </p>
    </form>
  );
}
