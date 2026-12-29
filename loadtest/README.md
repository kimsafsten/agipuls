# Load tests

[k6](https://k6.io) scripts for the performance measurement (#122). The numbers and conclusions go in
`docs/analysis/performance-analysis.md`; the raw k6 output goes in `loadtest/results/`, which git ignores.

| Script | What it does |
|---|---|
| `spectators.js` | `VUS` phones (default 200) keep a results page open and ask every 15 seconds, like the frontend does. |
| `secretary.js` | One secretary scoring dogs (taps, time, reload), alone. The baseline. |
| `mixed.js` | Both at once: a competition day. Answers whether result entry stays fast while the public pages are busy. |
| `coldstart.js` | The first requests after a pause: frontend page, then the API and the database. |

## Running k6

k6 is not installed here. Run it as a container (Docker Desktop must be running):

```powershell
docker run --rm -i -v "${PWD}/loadtest:/loadtest" -w /loadtest grafana/k6 run spectators.js `
  -e BASE_URL=https://agipuls.se -e COMPETITION_ID=<id> -e VUS=50 --summary-export results/spectators-50.json
```

Against a backend on the same machine use `-e BASE_URL=http://host.docker.internal:8080`.

Settings (`-e NAME=value`):

| Name | Default | Meaning |
|---|---|---|
| `BASE_URL` | `http://localhost:8080` | `https://agipuls.se` for production. |
| `COMPETITION_ID` | first competition of today, else the results list | The test competition. |
| `VUS` | 200 | Spectators with a page open. |
| `RAMP_SECONDS`, `HOLD_SECONDS` | 30, 180 | Time to reach `VUS`, and time at `VUS`. |
| `SESSION_SECONDS` | 120 | How long one spectator keeps the page open before the next one arrives. |
| `CLASS_ID` | none | A **started** class, for `secretary.js` and `mixed.js`. |
| `SECRETARY_USER`, `SECRETARY_PASSWORD` | none | A secretary account. Set them in the shell, never in a file in the repository. |
| `SECRETARY_PACE` | 15 | Seconds between dogs. 0 for a stress run. |
| `ALLOW_HEAVY` | unset | Needed to run more than 250 `VUS` against agipuls.se. |

## Test data

`fixtures/performance-entries.xlsx` is 120 made-up dogs and 170 entries (`python loadtest/make-entries.py`
writes it again, identically). Set up the test competition once:

1. In the admin, create a competition named `TEST prestandamätning (raderas)` dated **today**: the API refuses a
   past date, and it has to be today or yesterday for the results pages to behave as on a competition day. It then
   also shows on the start page for everyone until it is deleted, so run the measurement soon after and delete it.
   Place and contact email are free text and the email is public: use `Test` and `test@example.com`.
2. Create five classes with the default rule set: Agilityklass A in Small, Medium and Large, and Hoppklass B in
   Medium and Large.
3. Import `performance-entries.xlsx` on the competition's entries page in the admin. Expect 170 entries and no skipped rows.
4. Create a secretary account, draw and publish the start list of every class, and have the secretary start them
   (any course length and reference time).
5. Delete the competition when the measurement is done. Deleting the secretary account is up to you.

## Things to know before a run

- **Rate limit.** The API allows 600 requests a minute from one address, and an answer served from the response cache
  is not counted. One computer therefore reaches the limit at about 10 uncached requests a second, and k6 reports
  every turned-away request as `rate_limited_429`. A 429 in a run is a finding, not noise.
- **Cache.** Public answers are cached for 5 seconds, so 200 spectators on the same class cost the database about one
  query per 5 seconds. Spreading them over several classes is what makes the database work; `spectators.js` does that.
- **The server is shared** with other sites. Keep runs on production short, start at a low `VUS` and double it, and
  don't run during a competition.
- Writes (`secretary.js`, `mixed.js`) only change the test competition's results. The taps are undone in the same
  iteration; the time is overwritten.
