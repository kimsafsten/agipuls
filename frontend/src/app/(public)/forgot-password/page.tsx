"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ApiError, apiFetch, NetworkError } from "@/lib/api";
import Logo from "@/components/Logo";

function errorMessageFor(err: unknown): string {
  if (err instanceof NetworkError) return "Ingen anslutning till servern. Försök igen om en stund.";
  if (err instanceof ApiError && err.status === 429) return "För många försök. Vänta en minut och försök igen.";
  return "Det gick inte att skicka länken. Försök igen.";
}

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  // Counts how many times the page has been left, so an answer that arrives after that is not shown.
  const visit = useRef(0);

  useEffect(() => {
    // Next.js hides a page the user leaves and keeps its state (cacheComponents), so without this the
    // sent view would be there again the next time the user opens the page. Effects are cleaned up when
    // the page is hidden, which makes this the place to start over.
    return () => {
      visit.current += 1;
      setEmail("");
      setError(null);
      setSubmitting(false);
      setSent(false);
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const startedVisit = visit.current;

    try {
      await apiFetch("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      if (startedVisit === visit.current) setSent(true);
    } catch (err) {
      if (startedVisit === visit.current) setError(errorMessageFor(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    // The same text whether or not the address has an account: the server does not say.
    return (
      <div className="mx-auto mt-8 max-w-sm space-y-4">
        <h1 className="font-heading text-2xl font-extrabold text-navy">Kolla din e-post</h1>
        <p role="status" className="text-sm">
          Om adressen hör till ett konto har vi skickat en länk för att välja ett nytt lösenord. Det kan ta några
          minuter, och mejlet kan ha hamnat i skräpposten. Länken fungerar en gång och gäller i en timme. Om inget
          kommer kan du be om en ny länk efter två minuter.
        </p>
        <p className="text-sm">
          <button type="button" onClick={() => setSent(false)} className="underline">
            Ändra adressen
          </button>
        </p>
        <p className="text-sm">
          <Link href="/login" className="underline">
            Tillbaka till inloggningen
          </Link>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto mt-8 max-w-sm space-y-4">
      <Logo className="mx-auto h-24 w-auto" />
      <h1 className="font-heading text-2xl font-extrabold text-navy">Glömt lösenord?</h1>
      <p className="text-sm">
        Skriv in e-postadressen till föreningens konto, så skickar vi en länk där du väljer ett nytt lösenord.
        Är du sekreterare ber du föreningens administratör sätta ett nytt lösenord åt dig.
      </p>

      <label className="block">
        <span className="block text-sm font-medium">E-post</span>
        <input
          type="email"
          className="mt-1 w-full rounded border px-3 py-2"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          required
        />
      </label>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <button
        type="submit"
        disabled={submitting}
        className="rounded bg-purple px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {submitting ? "Skickar…" : "Skicka länk"}
      </button>

      <p className="text-sm">
        <Link href="/login" className="underline">
          Tillbaka till inloggningen
        </Link>
      </p>
    </form>
  );
}
