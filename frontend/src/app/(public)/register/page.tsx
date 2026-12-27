"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ApiError, apiFetch } from "@/lib/api";
import { homePathForRole, setSession } from "@/lib/auth";
import { COMMON_PASSWORD_MESSAGE, isCommonPasswordError, MIN_PASSWORD_LENGTH } from "@/lib/passwords";
import Logo from "@/components/Logo";

type LoginResponse = { token: string; role: string };

function errorMessageFor(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 403) return "Fel inbjudningskod, eller så är registreringen stängd just nu.";
    if (err.status === 429) return "För många försök. Vänta en minut och försök igen.";
    if (err.status === 409) return "E-postadressen används redan.";
    if (isCommonPasswordError(err)) return COMMON_PASSWORD_MESSAGE;
    if (err.status === 400) return "Kontrollera att alla fält är ifyllda och att e-postadressen är giltig.";
  }
  return "Det gick inte att skapa kontot. Försök igen.";
}

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repeatPassword, setRepeatPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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
    try {
      const response = await apiFetch<LoginResponse>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ name, email, password, inviteCode }),
      });
      setSession(response.token, response.role);
      router.push(homePathForRole(response.role));
    } catch (err) {
      setError(errorMessageFor(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto mt-8 max-w-sm space-y-4">
      <Logo className="mx-auto h-24 w-auto" />
      <h1 className="font-heading text-2xl font-extrabold text-navy">Skapa konto för din förening</h1>
      <p className="text-sm">
        Du behöver en inbjudningskod för att skapa ett konto. Be den som driver AgiPuls om en.
      </p>

      <label className="block">
        <span className="block text-sm font-medium">Föreningens namn</span>
        <input
          className="mt-1 w-full rounded border px-3 py-2"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="organization"
          required
        />
      </label>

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

      <label className="block">
        <span className="block text-sm font-medium">Lösenord</span>
        <input
          type="password"
          className="mt-1 w-full rounded border px-3 py-2"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          required
        />
        <span className="mt-1 block text-xs">Minst {MIN_PASSWORD_LENGTH} tecken. Glömmer du det kan du välja ett nytt från inloggningssidan.</span>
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

      <label className="block">
        <span className="block text-sm font-medium">Inbjudningskod</span>
        <input
          className="mt-1 w-full rounded border px-3 py-2"
          value={inviteCode}
          onChange={(e) => setInviteCode(e.target.value)}
          autoComplete="off"
          required
        />
      </label>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <button
        type="submit"
        disabled={submitting}
        className="rounded bg-purple px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {submitting ? "Skapar konto…" : "Skapa konto"}
      </button>

      <p className="text-sm">
        Har du redan ett konto?{" "}
        <Link href="/login" className="underline">
          Logga in
        </Link>
      </p>
    </form>
  );
}
