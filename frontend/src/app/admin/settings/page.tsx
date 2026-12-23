"use client";

import { useRef, useState } from "react";
import useSWR from "swr";
import Link from "next/link";
import LoadError from "@/components/LoadError";
import SecretaryCreateForm from "@/components/SecretaryCreateForm";
import SecretaryRow from "@/components/SecretaryRow";
import Skeleton from "@/components/Skeleton";
import { apiFetch } from "@/lib/api";
import { SecretaryDto } from "@/lib/secretaryAccounts";

export default function SettingsPage() {
  const { data, error, isLoading, mutate } = useSWR<SecretaryDto[]>("/api/secretaries", apiFetch);

  const [deleted, setDeleted] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  async function handleCreate(username: string, password: string) {
    setDeleted(false);
    await apiFetch("/api/secretaries", { method: "POST", body: JSON.stringify({ username, password }) });
    await mutate();
  }

  async function handleRename(id: string, username: string) {
    await apiFetch(`/api/secretaries/${id}`, { method: "PUT", body: JSON.stringify({ username }) });
    await mutate();
  }

  async function handleResetPassword(id: string, password: string) {
    await apiFetch(`/api/secretaries/${id}/password`, { method: "PUT", body: JSON.stringify({ password }) });
  }

  async function handleDelete(id: string) {
    setDeleted(false);
    try {
      await apiFetch(`/api/secretaries/${id}`, { method: "DELETE" });
      await mutate();
    } catch (err) {
      // The account can be gone anyway: already deleted from elsewhere, or the answer got lost.
      const accounts = await mutate();
      if (!accounts || accounts.some((s) => s.id === id)) throw err;
    }
    setDeleted(true);
    // The row, and the button that was focused, is gone.
    headingRef.current?.focus();
  }

  return (
    <div>
      <Link href="/admin" className="inline-flex min-h-11 items-center text-sm text-purple hover:underline">
        ← Tillbaka till tävlingarna
      </Link>

      <h1 ref={headingRef} tabIndex={-1} className="font-heading text-3xl font-extrabold text-navy mt-1 mb-2">
        Sekreterarkonton
      </h1>
      <p className="mb-6 text-sm text-gray-600">
        Sekreterare loggar in med användarnamn och lösenord. Användarnamnet sparas med små bokstäver.
      </p>

      {/* Always there, so that screen readers notice when the text appears in it. */}
      <div role="status">{deleted && <p className="mb-4 text-sm text-gray-600">Kontot har tagits bort.</p>}</div>

      {isLoading && !error && <Skeleton rows={3} className="max-w-3xl" />}
      {error && <LoadError onRetry={() => mutate()}>Kunde inte ladda sekreterarkontona.</LoadError>}
      {data && data.length === 0 && <p className="text-gray-600">Inga sekreterarkonton än.</p>}

      <ul className="max-w-3xl divide-y">
        {data?.map((s) => (
          <SecretaryRow
            key={s.id}
            secretary={s}
            onRename={handleRename}
            onResetPassword={handleResetPassword}
            onDelete={handleDelete}
          />
        ))}
      </ul>

      <h2 className="font-heading text-2xl font-bold text-navy mt-10 mb-4">Nytt konto</h2>
      <SecretaryCreateForm onSubmit={handleCreate} />
    </div>
  );
}
