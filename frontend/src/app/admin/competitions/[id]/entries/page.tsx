"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import Link from "next/link";
import { useParams } from "next/navigation";
import AddEntryForm, { AddEntryValues, classLabel } from "@/components/AddEntryForm";
import ImportHelp, { IMPORT_TEMPLATE_FILE_NAME, IMPORT_TEMPLATE_PATH } from "@/components/ImportHelp";
import LoadError from "@/components/LoadError";
import MoveEntryForm, { EntryAction, MoveClassDto } from "@/components/MoveEntryForm";
import Skeleton from "@/components/Skeleton";
import { apiFetch, ApiError, NetworkError } from "@/lib/api";
import { TEXT_BUTTON_CLASS, TEXT_DANGER_BUTTON_CLASS } from "@/lib/buttonStyles";
import Struck from "@/components/Struck";
import { CLASS_STATUS } from "@/lib/classEnums";
import { EntryDto, entryClass, filterEntries } from "@/lib/entries";

type ImportResultDto = {
  importedCount: number;
  skippedRows: { row: number; reason: string }[];
};

// Translates the known English reason strings the import endpoint returns (EntriesController.Import)
// into Swedish; falls back to the raw text for a reason it doesn't recognize.
export function translateSkipReason(reason: string): string {
  if (reason === "Missing dog name.") {
    return "Hundens namn saknas.";
  }

  if (reason === "Missing handler name.") {
    return "Förarens namn saknas.";
  }

  if (reason === "Missing email.") {
    return "E-postadress saknas.";
  }

  if (reason === "Missing class.") {
    return "Klass saknas.";
  }

  if (reason === "A cell is too long.") {
    return "En cell på raden har för lång text (högst 500 tecken).";
  }

  const unknownSize = /^Unknown size: '(.*)'$/.exec(reason);
  if (unknownSize) {
    return `Okänd storlek: "${unknownSize[1]}"`;
  }

  const unparseableDate = /^Unparseable date of birth: '(.*)'$/.exec(reason);
  if (unparseableDate) {
    return `Kunde inte tolka födelsedatum: "${unparseableDate[1]}"`;
  }

  const unknownClass = /^Unknown class: '(.*)'$/.exec(reason);
  if (unknownClass) {
    return `Okänd klass: "${unknownClass[1]}"`;
  }

  const duplicate = /^Duplicate: dog '(.*)' already entered in '(.*)'$/.exec(reason);
  if (duplicate) {
    return `Dubblett: hunden "${duplicate[1]}" är redan anmäld i "${duplicate[2]}"`;
  }

  const struck = /^Struck: dog '(.*)' has a struck entry in '(.*)'$/.exec(reason);
  if (struck) {
    return `Struken anmälan: hunden "${struck[1]}" har en struken anmälan i "${struck[2]}". Ångra strykningen först.`;
  }

  const finishedClass = /^Class is finished: '(.*)'$/.exec(reason);
  if (finishedClass) {
    return `Klassen är avslutad: "${finishedClass[1]}"`;
  }

  return reason;
}

function doneMessage(created: EntryDto[], action: EntryAction): string {
  const places = created.map((entry) => {
    const startNumber = entry.startNumber === null ? "" : ` (startnummer ${entry.startNumber})`;
    return `${classLabel(entryClass(entry))}${startNumber}`;
  });
  const verb = action === "duplicate" ? "lades även till i" : "flyttades till";
  return `${created[0].dogName} ${verb} ${places.join(", ")}.`;
}

function countMessage(shown: number, total: number, struck: number, searching: boolean): string {
  const count = searching
    ? `Visar ${shown} av ${total} anmälningar`
    : `${total} ${total === 1 ? "anmälan" : "anmälningar"}`;
  if (struck === 0) return count;
  return `${count}, varav ${struck === 1 ? "1 struken" : `${struck} strukna`}`;
}

// How long the count has to stay the same before it changes on screen and is announced.
const COUNT_DELAY_MS = 400;

// Waits for the typing to pause, so that a screen reader doesn't read out the count after every letter.
function CountStatus({ message }: { message: string }) {
  const [shown, setShown] = useState(message);

  useEffect(() => {
    const timer = setTimeout(() => setShown(message), COUNT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [message]);

  return (
    <p role="status" className="mt-2 text-sm text-gray-700">
      {shown}
    </p>
  );
}

// The same limit as the API has. Checked here too, since the API may refuse a much larger upload
// without saying why.
const MAX_IMPORT_FILE_BYTES = 1024 * 1024;

const FILE_TOO_LARGE_MESSAGE = "Filen är för stor. Den får vara högst 1 MB.";
const IMPORT_FAILED_MESSAGE = "Kunde inte importera anmälningslistan. Kontrollera att filen är en giltig .xlsx-fil.";

const EMPTY_FILE_MESSAGE = "Filen är tom. Första raden ska innehålla kolumnrubrikerna.";

// The import endpoint's answers that are always the same, in Swedish.
const IMPORT_ANSWERS = new Map<string, string>([
  ["A file is required.", "Ingen fil valdes, eller så är filen tom."],
  ["The file is too large. Maximum allowed size is 1 MB.", FILE_TOO_LARGE_MESSAGE],
  ["Only .xlsx files are supported.", "Bara .xlsx-filer kan importeras. Spara filen som Excel-arbetsbok (.xlsx)."],
  [
    "The spreadsheet holds too much data.",
    "Filen innehåller för mycket data. Kopiera anmälningarna till en ny fil och importera den.",
  ],
  ["The spreadsheet is empty.", EMPTY_FILE_MESSAGE],
  ["The spreadsheet has no worksheets.", EMPTY_FILE_MESSAGE],
]);

// Why the import endpoint refused a file, in Swedish.
function importErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return IMPORT_FAILED_MESSAGE;

  const known = IMPORT_ANSWERS.get(error.message);
  if (known) return known;

  const tooManyRows = /^The spreadsheet has more than (\d+) rows\.$/.exec(error.message);
  if (tooManyRows) {
    return `Filen har fler än ${tooManyRows[1]} rader. Dela upp den i flera filer.`;
  }

  const missingColumn = /^Missing required column: '(.+)'\.$/.exec(error.message);
  if (missingColumn) {
    return `Kolumnen "${missingColumn[1]}" saknas på första raden. Kontrollera rubrikerna i filen.`;
  }

  return IMPORT_FAILED_MESSAGE;
}

// Reading the file and saving its rows can take a while.
const IMPORT_TIMEOUT_MS = 120_000;

export default function EntriesPage() {
  const { id } = useParams<{ id: string }>();
  const { data: entries, error, mutate } = useSWR<EntryDto[]>(`/api/competitions/${id}/entries`, apiFetch);
  const {
    data: classes,
    error: classesError,
    mutate: mutateClasses,
  } = useSWR<MoveClassDto[]>(`/api/competitions/${id}/classes`, apiFetch);
  const [showAddForm, setShowAddForm] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResultDto | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [moveResult, setMoveResult] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  async function handleAdd(values: AddEntryValues) {
    await apiFetch(`/api/competitions/${id}/entries`, {
      method: "POST",
      body: JSON.stringify(values),
    });
    await mutate();
    // The new entry would be hidden if it doesn't match the search, and nothing else says it was added.
    setQuery("");
  }

  async function handleDone(created: EntryDto[], action: EntryAction) {
    setMovingId(null);
    setMoveResult(doneMessage(created, action));
    await mutate();
  }

  // A refused move or copy can mean that the lists on screen are out of date. After any other
  // failure they are left alone, so that being offline doesn't replace the page with a load error.
  async function handleMoveFailed(error: unknown) {
    if (!(error instanceof ApiError) || (error.status !== 404 && error.status !== 409)) return;

    // The panel goes away with the entry, so the message has to be outside it.
    if (error.status === 404) {
      setMovingId(null);
      setMoveResult("Anmälan finns inte längre. Listan har uppdaterats.");
    }
    await Promise.all([mutate(), mutateClasses()]);
  }

  function toggleMove(entryId: string) {
    setMoveResult(null);
    setMovingId((current) => (current === entryId ? null : entryId));
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setImportError(null);
    setImportResult(null);
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setImportError(FILE_TOO_LARGE_MESSAGE);
      return;
    }
    setImporting(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const result = await apiFetch<ImportResultDto>(`/api/competitions/${id}/import`, {
        method: "POST",
        body: formData,
        timeoutMs: IMPORT_TIMEOUT_MS,
      });
      setImportResult(result);
      await mutate();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setImportError("En klass ändrades under importen. Försök igen.");
      } else if (e instanceof NetworkError) {
        // The import may have gone through without the answer getting back.
        setImportError(
          "Ingen anslutning: det är inte bekräftat att importen gick igenom. Kontrollera anmälningslistan innan du importerar igen.",
        );
      } else {
        setImportError(importErrorMessage(e));
      }
    } finally {
      setImporting(false);
    }
  }

  // An entry is never deleted, since the handler's email and class are needed to refund the fee.
  // It is struck instead, until the class is finished.
  async function handleSetStruck(entry: EntryDto, struck: boolean) {
    if (
      struck &&
      !confirm(
        `Stryka anmälan för ${entry.dogName}? Anmälan ligger kvar i listan med e-postadress och klass, så att anmälningsavgiften kan betalas tillbaka. Strykningen kan ångras.`,
      )
    ) {
      return;
    }

    try {
      await apiFetch(`/api/entries/${entry.id}/${struck ? "strike" : "unstrike"}`, { method: "POST" });
      await mutate();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        alert("Anmälan kan inte ändras eftersom klassen är avslutad eller har ändrats. Listan har uppdaterats.");
        await mutate();
      } else {
        alert(struck ? "Kunde inte stryka anmälan." : "Kunde inte ångra strykningen.");
      }
    }
  }

  // A list already on screen stays, even if a later refetch fails.
  if (!entries) {
    return error ? (
      <LoadError onRetry={() => mutate()}>Kunde inte ladda anmälningarna.</LoadError>
    ) : (
      <Skeleton heading rows={4} />
    );
  }

  const searching = query.trim() !== "";
  const matchingIds = new Set(filterEntries(entries, query, (entry) => classLabel(entryClass(entry))).map((e) => e.id));
  // The row with an open Flytta/kopiera form stays, so that what was filled in isn't lost.
  const rows = entries.filter((entry) => matchingIds.has(entry.id) || entry.id === movingId);
  const struckCount = rows.filter((entry) => entry.isStruck).length;

  return (
    <div>
      <Link href={`/admin/competitions/${id}`} className="inline-flex min-h-11 items-center text-sm text-purple hover:underline">
        ← Tillbaka till tävlingen
      </Link>

      <h1 className="font-heading text-3xl font-extrabold text-navy mt-1 mb-6">Anmälningar</h1>

      {/* There is an error alongside entries when the list on screen is from an earlier fetch. */}
      {error && (
        <p role="alert" className="mb-6 max-w-2xl rounded border border-red-700 bg-red-50 px-4 py-2 text-red-700">
          {error instanceof ApiError && error.status === 404
            ? "Tävlingen finns inte längre, någon kan ha tagit bort den. Listan visar hur den såg ut senast."
            : "Listan kunde inte uppdateras och kan vara inaktuell. Sena ändringar kan saknas."}
        </p>
      )}

      <div className="mb-6 flex flex-wrap items-center gap-4">
        <button
          onClick={() => setShowAddForm((v) => !v)}
          className="rounded bg-purple px-4 py-2 font-medium text-white"
        >
          {showAddForm ? "Stäng formuläret" : "+ Lägg till anmälan"}
        </button>

        <label className="cursor-pointer rounded border border-purple px-4 py-2 font-medium text-purple hover:bg-purple/5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-purple">
          {importing ? "Importerar…" : "Importera från Excel"}
          <input
            type="file"
            accept=".xlsx"
            className="sr-only"
            disabled={importing}
            onChange={handleImport}
          />
        </label>

        <a
          href={IMPORT_TEMPLATE_PATH}
          download={IMPORT_TEMPLATE_FILE_NAME}
          className="inline-flex min-h-11 items-center text-sm text-purple hover:underline"
        >
          Ladda ner mall (.xlsx)
        </a>
      </div>

      <ImportHelp />

      {showAddForm && (
        <div className="mb-6">
          {/* Only while there are no classes at all: after a failed refetch the form keeps the ones it has. */}
          {classesError && !classes && <LoadError onRetry={() => mutateClasses()}>Kunde inte ladda klasserna.</LoadError>}
          {classes && <AddEntryForm classes={classes} onSubmit={handleAdd} />}
        </div>
      )}

      {importError && <p role="alert" className="mb-6 text-sm text-red-700">{importError}</p>}
      {/* Always in the page, so that screen readers announce the result when it appears. */}
      <div role="status">
        {importResult && (
          <div className="mb-6 text-sm">
            <p>{importResult.importedCount} anmälningar importerades.</p>
            {importResult.skippedRows.length > 0 && (
              <div className="mt-1 text-gray-600">
                <p>{importResult.skippedRows.length} rader kunde inte importeras:</p>
                <ul className="list-disc pl-5">
                  {importResult.skippedRows.map((r) => (
                    <li key={r.row}>
                      Rad {r.row}: {translateSkipReason(r.reason)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      <h2 className="font-heading text-2xl font-bold text-navy mt-10 mb-4">Anmälda</h2>
      {entries?.length === 0 && <p>Inga anmälningar än.</p>}
      {entries.length > 0 && (
        <div className="mb-4 max-w-3xl">
          <label className="block w-full max-w-sm">
            <span className="block text-sm font-medium">Sök hund, förare, e-post eller klass</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border bg-white px-3 py-2"
            />
          </label>
          {/* Always in the page, so that screen readers announce the count as the search narrows. */}
          <CountStatus message={countMessage(rows.length, entries.length, struckCount, searching)} />
        </div>
      )}
      {entries.length > 0 && rows.length === 0 && (
        <p className="mb-4">
          Ingen anmälan matchar sökningen.{" "}
          <button type="button" onClick={() => setQuery("")} className={TEXT_BUTTON_CLASS}>
            Rensa sökningen
          </button>
        </p>
      )}
      {moveResult && (
        <p role="status" className="mb-4 text-sm">
          {moveResult}
        </p>
      )}

      <ul className="max-w-3xl divide-y">
        {rows.map((entry) => {
          const canChange = entry.classStatus !== CLASS_STATUS.Finished;
          return (
            <li key={entry.id} className="py-1">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="font-medium text-navy">
                    <Struck struck={entry.isStruck}>{entry.dogName}</Struck>
                    {entry.dogBreed && <span className="text-gray-600"> ({entry.dogBreed})</span>}
                  </span>
                  <span className="ml-2 text-sm text-gray-600">
                    {classLabel(entryClass(entry))} · {entry.handlerName}
                    {/* Empty once the handler is anonymized. */}
                    {entry.handlerEmail && ` · ${entry.handlerEmail}`}
                  </span>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    onClick={() => toggleMove(entry.id)}
                    disabled={!classes || entry.isStruck}
                    title={entry.isStruck ? "Ångra strykningen först" : undefined}
                    aria-expanded={movingId === entry.id}
                    className={`${TEXT_BUTTON_CLASS} disabled:cursor-not-allowed disabled:opacity-40`}
                  >
                    Flytta/kopiera
                  </button>
                  <button
                    onClick={() => handleSetStruck(entry, !entry.isStruck)}
                    disabled={!canChange}
                    title={canChange ? undefined : "Klassen är avslutad"}
                    className={`${
                      entry.isStruck ? TEXT_BUTTON_CLASS : TEXT_DANGER_BUTTON_CLASS
                    } disabled:cursor-not-allowed disabled:opacity-40`}
                  >
                    {entry.isStruck ? "Ångra strykning" : "Stryk"}
                  </button>
                </div>
              </div>
              {movingId === entry.id && classes && (
                <MoveEntryForm
                  entry={entry}
                  dogEntries={entries.filter((e) => e.dogId === entry.dogId)}
                  classes={classes}
                  onDone={handleDone}
                  onFailed={handleMoveFailed}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
