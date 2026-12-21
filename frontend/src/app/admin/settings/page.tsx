"use client";

import useSWR from "swr";
import Link from "next/link";
import SecretaryCreateForm from "@/components/SecretaryCreateForm";
import SecretaryRow from "@/components/SecretaryRow";
import { apiFetch } from "@/lib/api";
import { SecretaryDto } from "@/lib/secretaryAccounts";

export default function SettingsPage() {
  const { data, error, isLoading, mutate } = useSWR<SecretaryDto[]>("/api/secretaries", apiFetch);

  async function handleCreate(username: string, password: string) {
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
    await apiFetch(`/api/secretaries/${id}`, { method: "DELETE" });
    await mutate();
  }

  return (
    <div>
      <Link href="/admin" className="inline-flex min-h-11 items-center text-sm text-purple hover:underline">
        ← Tillbaka till tävlingarna
      </Link>

      <h1 className="font-heading text-3xl font-extrabold text-navy mt-1 mb-2">Sekreterarkonton</h1>
      <p className="mb-6 text-sm text-gray-600">
        Sekreterare loggar in med användarnamn och lösenord. Användarnamnet sparas med små bokstäver.
      </p>

      {isLoading && <p>Laddar…</p>}
      {error && <p className="text-red-700">Kunde inte ladda sekreterarkontona.</p>}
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
