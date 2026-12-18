"use client";

import { useState } from "react";
import ShowPasswordCheckbox from "@/components/ShowPasswordCheckbox";
import {
  isValidPassword,
  MAX_USERNAME_LENGTH,
  PASSWORD_TOO_SHORT_MESSAGE,
  saveErrorMessage,
} from "@/lib/secretaryAccounts";

export default function SecretaryCreateForm({
  onSubmit,
}: {
  onSubmit: (username: string, password: string) => Promise<void>;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!username.trim()) {
      setError("Användarnamn är obligatoriskt.");
      return;
    }
    if (!isValidPassword(password)) {
      setError(PASSWORD_TOO_SHORT_MESSAGE);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmit(username.trim(), password);
      setUsername("");
      setPassword("");
      setShowPassword(false);
    } catch (err) {
      setError(saveErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-md space-y-4">
      <label className="block">
        <span className="block text-sm font-medium">Användarnamn</span>
        <input
          className="mt-1 w-full rounded border px-3 py-2"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          maxLength={MAX_USERNAME_LENGTH}
        />
      </label>

      <label className="block">
        <span className="block text-sm font-medium">Lösenord</span>
        <input
          type={showPassword ? "text" : "password"}
          className="mt-1 w-full rounded border px-3 py-2"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          autoCapitalize="none"
        />
      </label>

      <ShowPasswordCheckbox checked={showPassword} onChange={setShowPassword} />

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <button
        type="submit"
        disabled={submitting}
        className="rounded bg-purple px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {submitting ? "Skapar…" : "Skapa konto"}
      </button>
    </form>
  );
}
