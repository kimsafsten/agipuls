# Performance analysis

Issue: #122. Analysed version: `74b8e5c`. Measured 2026-12-28 to 2026-12-29 against the production setup on
https://agipuls.se (#22).

How the system behaves on a competition day, when many phones ask for the results at once and the secretariat enters
results at the same time.

## Targets

Decided before measuring, for a competition day at the scale of the unofficial agility scene:

| # | Target |
|---|---|
| T1 | 200 visitors with a results page open (each asking every 15 seconds), without errors and without a single `429` |
| T2 | Public endpoints: p95 under 500 ms with a warm database |
| T3 | Result entry: p95 under 1 s, also while the visitors of T1 are on the site |
| T4 | First view of a results page on a phone on slow 4G: under 4 s |
| T5 | First request after a pause (cold start): under 5 s, and never an error |

## Method

- **Load:** [k6](https://k6.io) scripts in `loadtest/` (see its README), run from one computer in a container against
  production. The test used a made-up competition, `TEST prestandamätning (raderas)`, with five classes and 170
  entries (the largest class has 45), all started. It was deleted afterwards.
- **Visitors** open the start page and the competition, then keep one class open and ask for its results every 15
  seconds, as the frontend does (`RESULTS_POLL_INTERVAL_MS`). Every fifth looks at a start list too. Sessions last two
  minutes, and the visitors are spread over the five classes.
- **Secretary:** per dog a tap and an undo on refusals and on course faults, then the time, then a reload of the list:
  five writes and two reads, one dog every four seconds.
- **Without the response cache:** a pass where every request has an unused query string, so each one reaches the
  controller and the database.
- **Phone:** Lighthouse 13.9 in headless Chrome with its default mobile profile (simulated slow 4G and a slowed CPU), on
  three public pages.
- **Cold start:** the first requests after the site had been left alone for 10, 15, 30 and 45 minutes.
- **Database:** the queries of the public and result endpoints were read in the code. No query plan was taken: the
  measurements gave no reason to.

The scripts and the raw output were written with Claude Code, an AI assistant. The raw k6 output is not kept in the
repository; the numbers below are copied from it.

## Limits

- **One load generator, one address.** The API allows 600 requests a minute per address, and answers from the response
  cache are not counted. One computer can therefore send only about 10 *uncached* requests a second before the limiter
  answers `429`. The uncached pass stopped at 8 a second for that reason. How far the database and the server go beyond
  that was not measured.
- **Network.** The generator was one computer on an ordinary internet connection. About 45 ms of every answer is the network: a request for a page
  that doesn't exist took 63 ms.
- **Small classes.** The largest class had 45 dogs. The cost of one results answer grows with the number of entries.
- **Shared server.** agipuls.se shares its host with other sites, and the load of those was not controlled.
- **No real phone, no real day.** Lighthouse simulates the network and the CPU. Nothing was measured at a real
  competition, with the venue's wifi, or with many phones behind one address.
- **Result entry was timed as a whole**, not per kind of write, so where its ~160 ms goes (the round trips to the
  database or the work in the server) is not known.
- **Cold start** has four samples and the spread is large.

## Results

### Visitors on the public pages (T1, T2)

| Visitors | Requests | p95 | Median | Slowest | Errors | `429` |
|---|---|---|---|---|---|---|
| 20 | 209 | 87 ms | 16 ms | 226 ms | 0 | 0 |
| 50 | 730 | 86 ms | 15 ms | 228 ms | 0 | 0 |
| 100 | 1 444 | 84 ms | 15 ms | 229 ms | 0 | 0 |
| 200 | 3 827 | 65 ms | 14 ms | 268 ms | 0 | 0 |

Doubling the visitors does not slow the answers down. The public pages are cheap because the answers are shared:
`PublicController` caches them for 5 seconds, so 200 pages on five classes cost the database about one query per class
per 5 seconds.

### Without the response cache (T2)

| Rate | Requests | p95 | Median | Errors |
|---|---|---|---|---|
| 3 a second | 223 | 86 ms | 15 ms | 0 |
| 8 a second | 582 | 66 ms | 15 ms | 0 |

A request that does reach the controller and the database is as fast as one that does not, as seen from here. A check
with one class (45 entries) and unused query strings gave about 48 ms to the first byte each time. The server's own
work is a few milliseconds.

### Result entry (T3)

| Pass | Requests | p95 | Median | Slowest | Errors |
|---|---|---|---|---|---|
| Secretary alone, 3 min | 253 | 167 ms | 158 ms | 356 ms | 0 |
| Secretary next to 200 visitors, 3 min 40 s | 4 095 in all | 165 ms | 159 ms | 178 ms | 0 |
| The 200 visitors in that pass | | 66 ms | 15 ms | 248 ms | 0 |

Result entry is as fast with the visitors as without them.

An earlier pass had a mistake in the script: it left out the `RowVersion` that the API requires for a time, so one
write per dog was refused with `400`. That run is not used. The API behaved as designed.

### A phone on slow 4G (T4)

| Page | Score | First content | Largest content | Blocking time | Transferred | Scripts |
|---|---|---|---|---|---|---|
| Start page | 95 | 0.9 s | 2.6 s | 30 ms | 522 KiB | 174 KiB |
| Results of a competition | 97 | 0.9 s | 2.4 s | 70 ms | 321 KiB | 173 KiB |
| Results of a class | 96 | 0.9 s | 2.4 s | 60 ms | 320 KiB | 173 KiB |

### Cold start (T5)

| Left alone for | Frontend page | First API call | Second API call |
|---|---|---|---|
| about 10 min | 70 ms | 1.4 s | 297 ms |
| about 15 min | 28 ms | 1.5 s | 37 ms |
| about 30 min | 495 ms | **5.6 s** | 57 ms |
| about 45 min | 26 ms | 1.0 s | 42 ms |

The first answer after a pause is slow and the second is not, so the server is awake and the wait is the database
connection. The database is on Neon, which suspends a database that has had no traffic; the 6-hourly job in
`HandlerAnonymizationService` is too rare to keep it awake. Three of four samples were 1.0 to 1.5 s. One was 5.6 s,
which is over the target. No sample failed.

## Verdict

| # | Target | Result |
|---|---|---|
| T1 | 200 visitors, no errors, no `429` | Met. 0 errors and 0 `429` at 200 visitors, alone and with the secretary. |
| T2 | p95 under 500 ms | Met with a large margin: 65 to 87 ms. |
| T3 | Result entry p95 under 1 s | Met: 165 to 167 ms, also next to 200 visitors. |
| T4 | Phone, slow 4G, under 4 s | Met: largest content 2.4 to 2.6 s. |
| T5 | Cold start under 5 s, no error | Not met in one sample out of four (5.6 s). No errors. |

## Findings

**P1: the first request after a pause can take more than 5 seconds.** One of four samples took 5.6 s, the others 1.0
to 1.5 s. The wait is the database waking up, and a visitor who opens the start page first on a competition morning
waits for it. The page still loads, and the next visitor does not wait. Not changed, see below.

No other target was missed, so nothing else was optimized, as the issue asks: only what misses the targets.

## Not measured

- Many different classes asked for at once from many addresses, which is what lifts the database beyond a query per
  class per 5 seconds.
- Classes with 100 or more dogs.
- A real competition, real phones and venue wifi.
- The cost of a start list draw and of an import under load.

## Recommendations

- **P1:** if the wait matters on a competition morning, keep the database awake around the start of the day. Either
  set the suspension time in the Neon console (a setting, which may need a paid plan and uses compute hours), or
  have the API ask the database a trivial question every few minutes on competition days only. Neither is done. Measure
  again after either, with the same `coldstart.js` and the same pauses, and write the numbers next to these.
- Run `mixed.js` again after any change to the public endpoints, the response cache or the rate limit. The limit of
  600 requests a minute per address is the first thing a venue behind one address would meet if the cache stopped
  working.
