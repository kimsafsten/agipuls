"use client";

import { useEffect, useRef, useState } from "react";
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
  const renameRef = useRef<HTMLButtonElement>(null);
  const passwordRef = useRef<HTMLButtonElement>(null);
  const returnFocusTo = useRef<Mode | null>(null);

  // The form, and whatever was focused in it, is gone: back to the button that opened it. Waits
  // until saving is over, since the buttons are disabled until then.
  useEffect(() => {
    if (mode !== "view" || submitting || !returnFocusTo.current) return;
    (returnFocusTo.current === "rename" ? renameRef : passwordRef).current?.focus();
    returnFocusTo.current = null;
  }, [mode, submitting]);

  function open(next: Mode) {
    setMode(next);
    setValue(next === "rename" ? secretary.username : "");
    setError(null);
    setPasswordSaved(false);
    setShowPassword(false);
  }

  function close() {
    returnFocusTo.current = mode;
    open("view");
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
        close();
      } else {
        await onResetPassword(secretary.id, value);
        close();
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
            ref={renameRef}
            onClick={() => open("rename")}
            disabled={submitting}
            aria-label={`Byt användarnamn för ${secretary.username}`}
            className="text-sm text-purple hover:underline"
          >
            Byt användarnamn
          </button>
          <button
            ref={passwordRef}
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

          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="rounded bg-purple px-4 py-2 font-medium text-white disabled:opacity-50"
            >
              {submitting ? "Sparar…" : "Spara"}
            </button>
            <button type="button" onClick={close} disabled={submitting} className="px-2 text-sm">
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
