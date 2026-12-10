"use client";

import { useState } from "react";
import ShowPasswordCheckbox from "@/components/ShowPasswordCheckbox";
import {
  isValidPassword,
  MAX_USERNAME_LENGTH,
  PASSWORD_TOO_SHORT_MESSAGE,
  saveErrorMessage,
  SecretaryDto,
} from "@/lib/secretaryAccounts";

type Mode = "view" | "rename" | "password";

export default function SecretaryRow({
  secretary,
  onRename,
  onResetPassword,
}: {
  secretary: SecretaryDto;
  onRename: (id: string, username: string) => Promise<void>;
  onResetPassword: (id: string, password: string) => Promise<void>;
}) {
  const [mode, setMode] = useState<Mode>("view");
  const [value, setValue] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  function open(next: Mode) {
    setMode(next);
    setValue(next === "rename" ? secretary.username : "");
    setError(null);
    setPasswordSaved(false);
    setShowPassword(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (mode === "rename" && !value.trim()) {
      setError("Användarnamn är obligatoriskt.");
      return;
    }
    if (mode === "password" && !isValidPassword(value)) {
      setError(PASSWORD_TOO_SHORT_MESSAGE);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      if (mode === "rename") {
        await onRename(secretary.id, value.trim());
        open("view");
      } else {
        await onResetPassword(secretary.id, value);
        open("view");
        setPasswordSaved(true);
      }
    } catch (err) {
      setError(saveErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-navy">{secretary.username}</span>
        <div className="flex gap-4">
          <button
            onClick={() => open("rename")}
            disabled={submitting}
            aria-label={`Byt användarnamn för ${secretary.username}`}
            className="text-sm text-purple hover:underline"
          >
            Byt användarnamn
          </button>
          <button
            onClick={() => open("password")}
            disabled={submitting}
            aria-label={`Återställ lösenord för ${secretary.username}`}
            className="text-sm text-purple hover:underline"
          >
            Återställ lösenord
          </button>
        </div>
      </div>

      {mode !== "view" && (
        <form onSubmit={handleSubmit} className="mt-3 max-w-md space-y-3">
          <label className="block">
            <span className="block text-sm font-medium">
              {mode === "rename" ? "Nytt användarnamn" : "Nytt lösenord"}
            </span>
            <input
              key={mode}
              type={mode === "rename" || showPassword ? "text" : "password"}
              className="mt-1 w-full rounded border px-3 py-2"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              autoComplete={mode === "rename" ? "off" : "new-password"}
              autoCapitalize="none"
              maxLength={mode === "rename" ? MAX_USERNAME_LENGTH : undefined}
              autoFocus
            />
          </label>

          {mode === "password" && <ShowPasswordCheckbox checked={showPassword} onChange={setShowPassword} />}

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="rounded bg-purple px-4 py-2 font-medium text-white disabled:opacity-50"
            >
              {submitting ? "Sparar…" : "Spara"}
            </button>
            <button type="button" onClick={() => open("view")} disabled={submitting} className="px-2 text-sm">
              Avbryt
            </button>
          </div>
        </form>
      )}

      {passwordSaved && (
        <p role="status" className="mt-2 text-sm text-gray-600">
          Lösenordet har ändrats.
        </p>
      )}
    </li>
  );
}
