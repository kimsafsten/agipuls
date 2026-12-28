# Security analysis

Issue: #118. Analysed version: `484aebd`. Date: 2026-12-21.

The security of the whole app: backend, frontend, configuration, CI and deployment.

The repository is public. A finding that can be exploited is therefore listed by number and severity only, and is
described here once it is fixed. Findings named `S` are withheld in this way, findings named `H` are described.

## Method

1. A review of the backend, frontend, CI workflow and deployment files.
2. Scripted HTTP calls against the API, run locally with a temporary PostgreSQL database and test accounts. Every
   non-public operation was called without a token, with the other role and as another organizer.
3. `dotnet list package --vulnerable --include-transitive`, `npm audit`, SonarCloud and the GitHub security settings.
4. A search of the git history for committed secrets.
5. A few ordinary requests to `https://agipuls.se` to read the response headers. Nothing else was tried against
   production.

The analysis was carried out with Claude Code, an AI assistant.

## Limits

- The server itself (SSH, firewall, the shared Caddy and the other sites on it) and the Neon account were not
  examined.
- No penetration test with dedicated tools was made.

## What holds

- All 47 non-public operations answer 401 without a token, and refuse the wrong role or another organizer's data.
  The list operations return only the signed-in organizer's own data (read in the code).
- The public endpoints return no handler email and no date of birth. A class that has not started has no public
  results.
- Passwords are stored hashed. Tokens are checked for signature, issuer, audience and expiry, and the API does not
  start with a signing key shorter than 256 bits.
- All database access goes through Entity Framework, with no raw SQL. The frontend renders no raw HTML.
- No known vulnerable package in NuGet or npm. SonarCloud reports no vulnerability and no security hotspot.
- Production secrets are read from `deploy/.env`, which is not committed. GitHub secret scanning and push protection
  are on. The passwords in the git history were only used for local development, not in production (confirmed by
  the owner).
- HTTP is redirected to HTTPS. The API publishes no port of its own, and Swagger and the OpenAPI document are not
  served in production.
- The containers do not run as root. The CI workflow has read access only, and its actions are pinned by commit.

## Findings

### Must fix

None found.

### Should be changed

| Finding | Where | Issue |
|---|---|---|
| S1. Fixed. Sign-in attempts were only limited per address (20 a minute), with no limit per account, and the only password rule was 8 characters. Someone changing address could guess without limit. Now an account name is blocked for 15 minutes after 10 failed attempts, and common passwords are refused. See below | `AuthController.cs`, `SecretariesController.cs` | #190 |
| S2. Fixed. A secretary's sign-in could not be ended. It lasts 10 hours, it kept working after the admin had reset the password, and a secretary account could not be deleted, so a former secretary kept access until someone reset the password. Now a password reset or a deletion ends the account's sessions at once. See below | `AccountSession.cs`, `SecretariesController.cs` | #191 |
| S3. Fixed. The import limited the size of the uploaded file (5 MB) but not what it unpacks to, and the containers had no memory limit. A small spreadsheet could take much of the memory on a server that other sites share. It needed an organizer account. Now the import limits what the file may hold and reads only the cell values, and the containers have a memory limit. See below | `SpreadsheetValues.cs`, `SpreadsheetLimits.cs`, `compose.yaml` | #192 |
| H1. Fixed. The site sent no `Strict-Transport-Security`, `Content-Security-Policy`, `frame-ancestors`, `X-Content-Type-Options` or `Referrer-Policy` header, and named its framework in `X-Powered-By`. The sign-in token is kept in `localStorage`, so a content security policy is the second line of defence if a script injection ever appears. Now the headers are sent and `X-Powered-By` is off. See below | `next.config.ts`, `Program.cs` | #196 |
| H2. There is no way to erase or anonymise a competitor on request, and the site has no privacy notice. Names stay public in old results, and emails stay in the database. The rule designed for this is deferred (see the architecture decisions) | Public pages, data model | #197 |
| H3. Fixed. Dependabot alerts were off, so a newly found vulnerability in a dependency was only noticed by chance. Now alerts and security updates are on, and Dependabot proposes new versions weekly. See below | GitHub settings, `dependabot.yml` | #131 |

#### S1: password guessing

Confirmed locally at the time of the analysis: the 21st attempt from one address got 429, while attempts from
changing addresses were never stopped. The fix:

- `LoginAttemptTracker` counts attempts per account name, also for names that do not exist, so the block does not
  tell which accounts there are. A successful sign-in clears the count, and so does an admin resetting a
  secretary's password. Ten attempts within 15 minutes block the name for 15 minutes from the tenth.
- `PasswordPolicy` refuses a new password that is on a list of common ones or is the same as the account name.
- A warning is logged when a name is blocked, without the name or the address. Other logging belongs to #127.

What remains:

- Someone who knows an account name can get it blocked on purpose. The block lasts 15 minutes and does not affect
  anyone already signed in.
- The counts are kept in memory and are forgotten when the API restarts.
- Passwords set before the fix are not checked.

#### S2: ending a session

Confirmed locally at the time of the analysis: a secretary's token still worked after the admin had reset the
password, and `DELETE` on the account answered 405. The fix:

- Every secretary account has a security stamp that is copied into its tokens. On each request the API checks that
  the account still exists and that the stamp is the same.
- Resetting the password changes the stamp. An admin can also delete the account, which removes its class locks.
  Renaming it keeps the sessions.
- The check is called from `OnTokenValidated` in `Program.cs`, which the unit tests of `AccountSession` do not reach.
  `session-ended.cy.ts` covers it against the real API and database, in the `e2e` job (#229): a token from before a
  password reset or a deletion gets 401, and one from before a rename does not. Removing the call makes the test fail.

What remains:

- An organizer's token has the same stamp since #101, and resetting a forgotten password changes it. There is still no
  way to end the sessions without a reset, since a signed-in organizer cannot change the password. Replacing the
  signing key ends every session.
- "Logga ut" only removes the token from that device, since several devices can share one account.
- A token still lasts 10 hours, to cover a competition day.

#### S3: memory used by the import

Measured locally at the time of the analysis: a file of 0.16 MB, 31 MB unpacked with 100,000 rows, raised the API's
peak memory from 133 to 364 MB. An `.xlsx` file is a zip file, and all of it was loaded into memory. Reviewing the
first fix showed that limiting the size is not enough: the library that reads spreadsheets (ClosedXML) goes through
every cell or column that a hyperlink, an array formula or a column setting points out. Files of 1 to 12 kB ran out of
memory or were still loading after 40 seconds. The fix:

- ClosedXML no longer opens the uploaded file. `SpreadsheetValues` reads the values saved in the cells of the first
  sheet, one element at a time, and puts them in a new workbook. Formulas are not calculated, and nothing else in the
  file is looked at.
- The import takes a file of at most 1 MB that unpacks to at most 5 MB, checked before the file is opened. It may
  hold at most 100,000 cells and 2,000 rows, with no value past row 10,000 or column 200. A request over 2 MB is
  refused before it is read.
- A row with more than 500 characters in a cell is skipped, since the answer repeats cell text for every class in the
  row.
- Each container may use at most 512 MB.

What remains:

- The worst files within the limits make the answer large: 46 MB, with a peak of about 310 MB in a local test.
  Several such imports at the same time can make the API run out of memory, but the memory limit keeps that within
  its own container.

#### S4: which accounts exist

Measured locally at the time of the analysis: the median answer time of a sign-in was about 53 ms for an existing
organizer or secretary and about 5 ms for an unknown name, because no password hash was computed when no account was
found. The fix:

- When neither an organizer nor a secretary has the name, `AuthController.Login` checks the password against a dummy
  hash. It is made once per process by the same hasher and settings as a real hash, from a random password that is
  not kept, so it costs the same. The result is thrown away, so an unknown name never gets a token.
- A test counts the password checks and requires exactly one for an unknown name, an organizer and a secretary with
  a wrong password. Counting was chosen over timing, which is unreliable on a busy machine.
- After the fix the times were measured once, with a throwaway test that called `Login` 24 times per name with a wrong
  password against the in-memory database: a median of about 50 ms for an unknown name, and about 46 ms for an
  organizer and for a secretary. These numbers are not comparable with the 5 ms and 53 ms above, which came from the
  running API with PostgreSQL, but they show that an unknown name no longer answers faster.
- The cost of a check is read from the hash itself, so the dummy hash must be made with the same settings as the
  stored hashes. If `PasswordHasherOptions` are ever changed, the dummy hash has to follow.

What remains:

- Creating or renaming a secretary answers that the name is taken when it belongs to another organizer, and
  registering answers that the email is in use. This is deliberate: sign-in has a single name field and no way to
  choose an organizer, so every name must be unique across organizers. Learning that a name exists this way needs an
  organizer account, or the invite code for registration, and registration is rate limited.
- Other small differences in time, such as the database lookups, are not hidden. They are much smaller than a hash.
- "Glömt lösenord?" does not say whether an address has an account, see Password reset below.

#### S5: no limit on the public pages

The public pages answer anyone without a sign-in, and the server and the database plan are small. The API answers
them from a response cache for 5 seconds, but a request with `Cache-Control: no-cache` made the cache step aside, which
a test confirmed (without the fix, such a request is not answered from the cache). A competition id that does not exist
is never cached, since a 404 is not stored, so every such request reaches the database. The fix:

- The public controller has its own rate limit, 600 requests a minute per address, with its own count apart from
  sign-in and registration. An open results page asks 4 times a minute, so this leaves room for about 150 open pages
  behind one address, such as the wifi of a venue. Over the limit the answer is 429.
- The API ignores `Cache-Control` and `Pragma` in requests to `/api/public`, so a client can no longer ask for a fresh
  answer. A reload shows data that is at most 5 seconds old.
- Tests send 600 requests for unknown competitions and require the 601st to answer 429, check that signing in still
  works afterwards, and check that a request with `Cache-Control: no-cache` is still answered from the cache.

What remains:

- The response cache sits in front of the limiter, so an answer the cache already holds is not counted. It costs the
  server little, and what the limit counts is what reaches the database. The cache ignores the query string, so it
  cannot be avoided by adding one.
- The count is kept in memory and is forgotten when the API restarts.
- The 429 answer has no `Retry-After` header.
- Pages that need a sign-in have no limit of their own beyond the sign-in.
- The address is the one that Caddy passes on in `X-Forwarded-For`. The API publishes no port of its own, so it can't
  be reached any other way.

#### S6: input is not bounded

Everything below needs a signed-in organizer. Confirmed locally at the time of the analysis: a competition name of 1 MB
was accepted and served on the public list. A test written for the fix confirmed the last one: an import row with the
birth year `0000` throws `ArgumentOutOfRangeException`, since `DateOnly` has no year 0. The fix:

- `InputLimits` holds the maximums: 100 characters for competition name, location, judge name and handler name; 50 for
  the custom level name, dog name and breed; 254 for an email. The forms repeat them as `maxLength`, so a normal user
  never reaches the backend's answer.
- The limits are checked on the value that is stored. Competition name, location, contact email and a breed typed by
  hand are stored as sent, so spaces around them count; the other texts are trimmed first.
- The contact email must be a single plain address: letters, digits and `.` `_` `+` `-` before the `@`, and a host of
  dot-separated parts with at least one dot. What a `mailto:` link reads as more than an address (`?`, `&`, `=`, `%`,
  quotes, spaces) is refused, so the link cannot prefill a subject or add recipients. `MailAddress` was tried first,
  but it accepts `x@b.se?subject=hi`. The form checks the same rule and says what is wrong.
- `CreateGroup` refuses a `Type` or `Level` that is not in the enum, as `AddSize` already did for the size.
- A birth date before 1900-01-01 is refused when an entry is added, and the import skips such a row with "Unparseable
  date of birth" instead of answering 500.
- In an import, a row with a handler name (first and last name together), email, dog name or breed over the limit is
  skipped with a reason, and the rest are imported.
- Tests cover the limit and one over it for each text, the email variants, undefined type and level, and the birth
  years `0000`, `0001` and `1899`. Without the year check, the test for `0000` fails with the exception above.

What remains:

- Texts that were stored before the fix are not checked, and the database columns have no length of their own. A
  limit there would need a migration, and the backend is the only way in.
- The handler's email is only limited in length. It is never shown publicly, and a format check would make the import
  skip rows that work today.
- A birth date in the future is accepted.
- Valid but unusual addresses, such as `o'brien@example.se` or one with a quoted part, are refused.
- Registration and secretary names already had limits. The size of a request body is left to Kestrel's default of
  30 MB, apart from the import, which has its own limit.
- The `maxLength` in the forms is for convenience. The backend is what enforces the limits.

#### H1: security headers

Confirmed on `https://agipuls.se` before the fix: none of the headers were sent, and the pages sent
`X-Powered-By: Next.js`. The fix:

- The pages get their headers from `next.config.ts`. The API is reached without passing the frontend, so it sets
  `X-Content-Type-Options` itself.
- The content security policy only allows the site's own address for scripts, styles, images, fonts and requests,
  plus the API's address where it differs, as it does locally. It forbids showing the site in a frame.
- `Strict-Transport-Security` lasts a year, without `includeSubDomains` or `preload`.

What remains:

- The policy allows inline scripts (`'unsafe-inline'`), since Next.js writes them into every page. An injected
  inline script would therefore still run. It could not load more code from another host or send data there with a
  request, but it could still navigate away with the data in the address. Stopping that takes a nonce, which means
  rendering every page per request instead of prerendering it.
- Such a script would not even need to take the token away: it can call the API from the page as the signed-in
  user, which the policy allows.
- Cypress removes `script-src`, `default-src` and `frame-ancestors` from the policy, so the end-to-end tests only
  check that those are sent, not how the pages behave under them.

#### H3: dependency updates

Dependabot alerts and security updates are turned on in the repository settings. `.github/dependabot.yml` adds weekly
update pull requests for NuGet, npm, GitHub Actions and Docker, at the earliest a week after a release. Minor and patch
updates of NuGet and npm are grouped. SonarCloud is skipped on these pull requests, since they cannot read its token,
and analyses the change on `main` after the merge.

What remains:

- The base images have floating tags, so Dependabot does not propose patches to them. Instead the deploy and a weekly rebuild fetch the newest image under each tag (#201, H7).
- CI does not build the Docker images, so a new base image version is first built by the deploy.

#### H4: protecting `main`

A repository ruleset named "Protect main" applies to `main`. It is set in the repository settings, so it is not in the
code. A copy of it is saved in `docs/analysis/ruleset-protect-main.json`, so it can be recreated (Settings, Rules,
Rulesets, Import a ruleset) if it is lost or the repository is made public again. The copy is not applied by itself,
so it must be updated when the ruleset is changed. It holds:

- A change reaches `main` only through a pull request. No approval is required, since there is one developer.
- The checks `Backend tests`, `Frontend build` and `End-to-end tests` must pass. These are the jobs the deploy waits
  for. `SonarCloud analysis` is not required: it is not a test of the app, and SonarCloud is to be dropped because
  the repository is going to be made private (#298).
- Force pushes and deletion of `main` are blocked.
- There is no list of exceptions, so the rules apply to the repository's admin too.

What remains:

- **The ruleset only works while the repository is public or on a paid plan.** Tested on a throwaway repository on the
  free plan: a ruleset cannot be created on a private repository ("Upgrade to GitHub Pro or make this repository
  public"), and when a public repository with a ruleset was made private, a push straight to `main` went through. The
  ruleset came back into force when the repository was made public again. The repository is to be made private, so
  from then on a push to `main` would reach `main` without any enforced check.
- Until a paid plan is chosen, the deploy is made deliberate instead of protected. A push to `main` no longer
  deploys (#295). The `deploy` job runs only when a tag like `v1.2.0` is pushed, and only if `Backend tests`,
  `Frontend build` and `End-to-end tests` passed on the tagged commit. It also fails if the tag is not of the form
  `vMAJOR.MINOR.PATCH` or if the tagged commit is not on `main`. The release steps are in `deploy/README.md`. This
  guards against a mistaken push. It does not stop anyone who can write to the repository, since they can push a tag
  or change `ci.yml`. #296 makes the server verify a signed tag, which does.
- A branch does not have to be up to date with `main` before it is merged, so two pull requests that pass alone can
  still break each other on `main`. The deploy then runs the checks again and does not go ahead if they fail, but the
  change that broke the combination stays on `main` until someone fixes it.
- The rules can be switched off by anyone with admin rights, and that is how a hotfix has to be pushed in an
  emergency.
- The checks are matched by name only, so any app that can post a commit status with one of these names would satisfy
  the rule. Only the repository's owner and installed apps can do that, which is acceptable with one developer.

#### H10: reporting a vulnerability

Private vulnerability reporting is turned on in the repository settings (Settings, Code security). A finder opens the
Security tab and chooses "Report a vulnerability", and only the owner sees the report. `SECURITY.md` in the root of the
repository is shown there as the security policy. It asks for a private report, names the email address
`agility4evigt@gmail.com` as the way in for someone without a GitHub account, promises a reply within a week, and lists
what is in scope (the site, the API and the repository) and what is not (the server and its other sites, the hosting
accounts, denial of service, social engineering, weaknesses already listed in this report). It also says that research
done in good faith under those rules will not be acted against.

What remains:

- A report reaches one person, and there is no on-call service, so the reply time is a promise made in good faith. The
  setting is on the repository, so it is lost if the repository is moved or recreated.
- The email address is a personal inbox that is also used for privacy requests (`docs/personal-data.md`).
- There is no `security.txt` on `agipuls.se`, so someone who looks at the site and not at the repository is not told
  how to report.

#### Password reset (#101)

Added after the analysis, and checked against the same list:

- The link holds 32 random bytes. Only a SHA-256 hash is stored, so a copy of the database cannot reset a password.
  A link works once and for an hour, and asking for a new one replaces the old once the new email is sent.
- The token sits after a `#` in the link, so it is never sent to a server and does not end up in the proxy's logs or
  a `Referer` header.
- Asking for a link answers 204 whatever the address, and does no work before answering: a background worker looks the
  address up and sends the email. The time of the answer therefore cannot tell whether the address has an account. This
  was reasoned, not measured.
- Both endpoints are limited to 10 requests a minute per client. An account gets at most one email every two minutes,
  from any number of clients, so nobody can fill another person's inbox.
- A new password follows the same rules as registration. A reset changes the organizer's security stamp, which ends
  every session signed in before it, and lifts a block from failed sign-ins.
- A bad link answers the same whether it never existed, was used or has expired.
- The server's mail relay needs no password, but only sends for a domain with the `_hostup` TXT record and the SPF
  include. Whether the emails reach an inbox rather than the spam folder at Gmail and Outlook is checked after the
  deploy. HostUp's answer says nothing about DKIM.

What remains:

- Anyone who can read the organizer's inbox can reset the password. That is the nature of the feature.
- Two requests with the same link at the same moment could both succeed. It gives the holder nothing they did not
  already have.
- The queue of requests is in memory. A request that is lost in a restart has to be made again.

### Nice to have

| Finding | Where | Issue |
|---|---|---|
| S4. Fixed. Signing in with a name that does not exist was answered in about 5 ms, and with an existing account in about 53 ms, since only an existing account had a password hash to check. A caller could tell which accounts exist, which made S1 easier. Now an unknown name is checked against a dummy hash, so it costs the same. See below | `AuthController.cs` | #193 |
| S5. Fixed. Only sign-in and registration were rate limited. The public pages, which anyone can call, had no limit, and a client could tell the response cache to step aside with a request header, so one client could send every request on to the database of a small server. Now an address may make 600 requests a minute to the public pages, and the cache ignores those request headers. See below | `PublicController.cs`, `RateLimitPolicies.cs`, `Program.cs` | #194 |
| S6. Fixed. What an organizer types was not limited. A competition name of 1 MB was accepted and then served on the public list. The contact email was not checked to be an email address, and goes into a public `mailto:` link. A class could be made with a type or level that does not exist. A birth year of `0000` in an import answered 500. Now every text has a maximum length, the contact email has to be an address, type and level are checked, and no birth date before 1900 is accepted. See below | `CompetitionsController.cs`, `ClassesController.cs`, `EntriesController.cs`, `InputLimits.cs` | #195 |
| H4. Partly fixed. `main` had no branch protection, and a push to it deployed to production. A ruleset requires a pull request and passing checks, and blocks force pushes and deletion, for everyone, but only while the repository is public (a private repository on the free plan gets no enforced rules). So the deploy now runs only when a version tag is pushed, which guards against a mistaken push but not against someone who can write to the repository. See below | GitHub settings | #198, #295, #296, #298 |
| H5. CI installs the newest SonarScanner at every run, and that job holds `SONAR_TOKEN` | `ci.yml` | #199 |
| H6. Fixed. The earlier hosting was still around: `agipuls.vercel.app` answered, production CORS still allowed it, and the paused API on Render may still have held the database password. Now the Vercel project and the Render service are deleted and the origin is removed from the API | `appsettings.Production.json`, Vercel, Render | #200 |
| H7. Fixed. The deploy did not ask for newer base images (`--pull`), and nothing rebuilt them between merges, so the images could miss security patches for weeks. Now every deploy asks for newer base images, and a weekly cron job on the server rebuilds with them and restarts what changed. The cron line is added by hand on the server, and the script is run once by hand to check it, see `deploy/README.md`. A new base image that breaks the app cannot be rolled back, which the README explains | `remote-deploy.sh`, `rebuild.sh`, `deploy/README.md` | #201 |
| H8. A new controller is open to anyone unless it is given `[Authorize]`. A fallback policy would make closed the default | `Program.cs` | #202 |
| H9. Fixed. The database backups were unencrypted and lay only on the same server as the app, so a break-in there, or a lost disk, gave away or lost every backup. Now each dump is encrypted with a public key, and only that key is on the server. A copy goes to a private bucket outside the server, and a rule there deletes it after 30 days | `backup.sh`, `restore-test.sh`, `deploy/README.md` | #203 |
| H10. Fixed. There was no `SECURITY.md`, and private vulnerability reporting was off, so a finder had no private way to report. Now reporting is on, and `SECURITY.md` says how to report, what to expect and what is in scope. See below | `SECURITY.md`, GitHub settings | #204 |

## Already tracked

- An organizer who is signed in cannot change the password. A forgotten one is reset by email (#101).
- Failed sign-ins are not logged, and nothing gives a warning (#127).

## Not a weakness

SonarCloud's one open code scanning alert (`S6932`, reading a request header directly) is about code style.

## Changes made in this analysis

This report only. The analysis itself changed no code. Each fix is made in its own pull request, for the issue it
belongs to.
