"use client";

import "./globals.css";

// Shown when the root layout itself fails. It replaces that layout, so it has to bring its own
// <html> and <body>. The router may be what broke, so the way home is a plain link and the retry
// reloads the whole page. The fonts come from the root layout and are missing here.
export default function GlobalError() {
  return (
    <html lang="sv">
      <body className="min-h-full px-6 py-8">
        <main className="mx-auto w-full max-w-2xl">
          <title>Något gick fel · AgiPuls</title>
          <h1 className="font-heading text-3xl font-extrabold text-navy">Något gick fel</h1>
          <p className="mt-2 text-gray-700">
            Sidan kunde inte visas. Försök igen, eller gå till startsidan om det inte hjälper.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex min-h-11 items-center rounded bg-purple px-4 py-2 font-medium text-white hover:bg-purple/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple"
            >
              Försök igen
            </button>
            {/* A plain link on purpose: the router may be what failed. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              className="inline-flex min-h-11 items-center rounded border border-purple bg-white px-4 py-2 font-medium text-purple hover:bg-purple/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple"
            >
              Till startsidan
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
