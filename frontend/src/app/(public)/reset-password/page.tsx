"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ApiError, apiFetch, NetworkError } from "@/lib/api";
import { clearSession } from "@/lib/auth";
import { COMMON_PASSWORD_MESSAGE, isCommonPasswordError, MIN_PASSWORD_LENGTH } from "@/lib/passwords";
import Logo from "@/components/Logo";

// The link in the email carries the token after a #, which the browser never sends to a server.
function readToken(): string {
  return new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
}

function errorMessageFor(err: unknown): string {
  if (err instanceof NetworkError) return "Ingen anslutning till servern. Försök igen om en stund.";
  if (err instanceof ApiError) {
    if (err.status === 429) return "För många försök. Vänta en minut och försök igen.";
    if (isCommonPasswordError(err)) return COMMON_PASSWORD_MESSAGE;
    if (err.status === 400) return `Lösenordet måste vara minst ${MIN_PASSWORD_LENGTH} tecken.`;
  }
  return "Det gick inte att spara lösenordet. Försök igen.";
}

export default function ResetPasswordPage() {
  // Unknown until the page is in the browser: the server that built it has no # to read.
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [repeatPassword, setRepeatPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // How the link ended up. It belongs to that token only, so a new link in the address starts over.
  const [outcome, setOutcome] = useState<{ token: string; kind: "done" | "invalid" } | null>(null);
  // Counts how many times the page has been left, so an answer that arrives after that is not shown.
  const visit = useRef(0);

  useEffect(() => {
    // The token only exists in the browser, so it can only be read once the page has loaded.
    const found = readToken();
    // In development React runs this twice, and the second run no longer finds the token in the address.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToken((current) => found || current || "");
    if (found) {
      // A link that works should not stay in the address bar and the history of the browser.
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }

    // Next.js hides a page the user leaves and keeps its state (cacheComponents). The token stays, as the
    // address no longer holds it, but a typed password should not wait there for the next visit.
    return () => {
      visit.current += 1;
      setPassword("");
      setRepeatPassword("");
      setError(null);
      setSubmitting(false);
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.trim().length < MIN_PASSWORD_LENGTH) {
      setError(`Lösenordet måste vara minst ${MIN_PASSWORD_LENGTH} tecken.`);
      return;
    }
    if (password !== repeatPassword) {
      setError("Lösenorden är inte likadana.");
      return;
    }

    setSubmitting(true);
    const startedVisit = visit.current;
    const stillHere = () => startedVisit === visit.current;
    try {
      await apiFetch("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, password }),
      });
      // Any session on this device ended with the old password.
      clearSession();
      if (stillHere()) setOutcome({ token: token ?? "", kind: "done" });
    } catch (err) {
      if (!stillHere()) return;
      if (err instanceof ApiError && err.status === 410) {
        setOutcome({ token: token ?? "", kind: "invalid" });
      } else {
        setError(errorMessageFor(err));
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (token === null) {
    return null;
  }

  const finished = outcome?.token === token ? outcome.kind : null;

  if (finished === "done") {
    return (
      <div className="mx-auto mt-8 max-w-sm space-y-4">
        <h1 className="font-heading text-2xl font-extrabold text-navy">Lösenordet är sparat</h1>
        <p role="status" className="text-sm">Du kan nu logga in med ditt nya lösenord.</p>
        <p className="text-sm">
          <Link href="/login" className="underline">
            Logga in
          </Link>
        </p>
      </div>
    );
  }

  if (token === "" || finished === "invalid") {
    return (
      <div className="mx-auto mt-8 max-w-sm space-y-4">
        <h1 className="font-heading text-2xl font-extrabold text-navy">Länken fungerar inte</h1>
        <p role="alert" className="text-sm">
          Länken är ogiltig, har redan använts eller har gått ut. Be om en ny länk så får du ett nytt mejl.
        </p>
        <p className="text-sm">
          <Link href="/forgot-password" className="underline">
            Be om en ny länk
          </Link>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto mt-8 max-w-sm space-y-4">
      <Logo className="mx-auto h-24 w-auto" />
      <h1 className="font-heading text-2xl font-extrabold text-navy">Välj ett nytt lösenord</h1>

      <label className="block">
        <span className="block text-sm font-medium">Nytt lösenord</span>
        <input
          type="password"
          className="mt-1 w-full rounded border px-3 py-2"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          required
        />
        <span className="mt-1 block text-xs">Minst {MIN_PASSWORD_LENGTH} tecken.</span>
      </label>

      <label className="block">
        <span className="block text-sm font-medium">Upprepa lösenord</span>
        <input
          type="password"
          className="mt-1 w-full rounded border px-3 py-2"
          value={repeatPassword}
          onChange={(e) => setRepeatPassword(e.target.value)}
          autoComplete="new-password"
          required
        />
      </label>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <button
        type="submit"
        disabled={submitting}
        className="rounded bg-purple px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {submitting ? "Sparar…" : "Spara lösenord"}
      </button>
    </form>
  );
}
