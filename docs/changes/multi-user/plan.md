# Plan: sign-in, search and a user menu

This plan turns `intent.md` and the spec, already updated on this branch, into build work. Codes such as U4 and K7 are the spec's requirements. The intent wins over the spec, and the spec wins over this plan. If the build shows the spec is wrong, fix the spec in the same change and say so in `docs/STATUS.md`.

Where this plan says "checked", it was tried or read in the docs while planning. The branch started from `b7d71cd`, which is the baseline for any comparison.

## Files that change

There are ten parts. **Every file belongs to one part, and only that part's agent edits it, in every phase.** If a later phase needs a line in another part's file, that part's agent adds it. Part 1 is the lead, who owns the files where the parts meet.

| Part | Phases | Depends on |
|---|---|---|
| 1. Shared (the lead) | 1, 2, 3 | |
| 2. Database and people | 1 | 1 |
| 3. Token check and pages | 1 | 1 |
| 4. CRM backend | 1, 2 | 2 |
| 5. Sign-in screen | 1 | 1 |
| 6. CRM frontend | 1, 2 | 1 |
| 7. Running and deploying | 1 | 1 |
| 8. End-to-end tests | 1, 2, 3 | 2 to 7 |
| 9. Search | 2 | 4, 6 |
| 10. User menu | 3 | 5 |

### 1. Shared (the lead)

| File | Change |
|---|---|
| `pyproject.toml`, `uv.lock`, `package-lock.json`, `frontend/package.json` | The new dependencies, below |
| `package.json` | `npm start` |
| `backend/accountable/main.py` | The sign-in on every router at once, the `people` router, allowed hosts from the settings, and the built pages outside local mode. Phase 2: the search router |
| `backend/tests/conftest.py` | Refuses to run outside local mode. `api` is signed in as Dana Brooks, and `signed_out_api` isn't. `Make` passes a person |
| `frontend/src/App.tsx`, `App.test.tsx`, `main.test.tsx` | The sign-in screen in place of the pages when signed out, and the cache emptied on sign-out. Phase 2: passes the search box to the shell |
| `frontend/src/components/Shell.tsx`, `Shell.test.tsx` | Draws pages and the date only once `GET /me` has answered. Phase 2: a `search` slot. Phase 3: `UserMenu` in place of `ModeButton`, after the date |
| `frontend/src/test-setup.ts`, `test-utils.tsx` | The team's time zone, a signed-in person, `GET /me` in `mockApi`. Phase 3: a stand-in for `matchMedia` |
| `docs/STATUS.md`, `docs/TECH_STACK.md`, `docs/spec.md`, `docs/specs/*` | Run, setup and deploy instructions, the stack, and spec corrections, including the two under [Order of work](#order-of-work) |
| `.claude/agents/ui-check.md` | Signs in as a made-up teammate, and switches theme from the menu |

New dependencies, each doing something that shouldn't be written by hand:

- **`psycopg[binary]`:** SQLAlchemy can't reach Postgres without a driver. The binary build needs nothing installed on Windows or Render.
- **`pyjwt[crypto]`:** checks token signatures.
- **`@supabase/supabase-js`:** keeps a sign-in fresh across tabs and restarts.
- **`tzdata`, on Windows only:** Python has no time zone data there. Checked: `ZoneInfo("America/New_York")` fails on this computer today.

### 2. Database and people

| File | Change |
|---|---|
| `backend/accountable/settings.py` | New. Local mode, the three Supabase settings, allowed hosts, the team's time zone and today |
| `backend/accountable/people.py` | New. The `people` table, the current person, `GET /me` |
| `backend/accountable/db.py` | An engine for either database, the Postgres write lock, and building a new Postgres database in one transaction. `local_today` goes |
| `backend/accountable/cli.py` | Always in local mode, dated by the team's today, keeps `people` |
| `backend/accountable/crm/tables.py` | `created_by` and `updated_by`, and 64-bit ids and values |
| `backend/accountable/migrations/env.py`, `versions/0001_first_tables.py`, `versions/0002_ids_are_never_reused.py` | 64-bit types on Postgres only, and 0002 skipped there. What they build on SQLite stays the same |
| `backend/accountable/migrations/versions/0003_people.py` | New. `people` and the two columns on four tables |
| `backend/tests/test_db.py`, `test_migrations.py`, `test_cli.py` | Updated |
| `backend/tests/test_settings.py`, `test_people.py`, `test_postgres.py`, `test_time_zone.py` | New |

### 3. Token check and pages

| File | Change |
|---|---|
| `shared/teammates.json` | New. Dana Brooks, Theo Grant and Mei Sato, with fixed ids and `.example` emails |
| `backend/accountable/sign_in.py` | New. Checks a token, or a teammate in local mode |
| `backend/accountable/pages.py` | New. Serves the built frontend from a list made at startup |
| `backend/tests/test_sign_in.py`, `test_pages.py` | New |
| `backend/tests/test_security.py`, `test_every_route.py`, `test_layout.py` | Signed in where needed, and every route refuses without a sign-in |

### 4. CRM backend

| File | Change |
|---|---|
| `backend/accountable/crm/schemas.py` | `created_at` and `added_by` in replies, `Today` from the settings, null characters refused. Phase 2: search replies |
| `backend/accountable/crm/rules.py`, `timeline.py`, `sample_data.py` | The person on every change, `added_by` on activities, sample records shared among the teammates and timed in the team's zone |
| `backend/accountable/crm/routers/organizations.py`, `contacts.py`, `deals.py`, `activities.py` | Record who added and changed each record, and return `added_by` |
| `backend/tests/test_added_by.py` | New. Every case in U12 |
| `backend/tests/test_rules.py`, `test_move.py`, `test_timeline.py`, `test_records_api.py`, `test_sample_data.py`, `test_dashboard.py`, `test_funnel.py`, `test_delete.py`, `test_limits.py`, `limits_data.py` | Updated for the person and the new fields |

### 5. Sign-in screen

| File | Change |
|---|---|
| `frontend/src/lib/signIn.ts`, `signIn.test.ts` | New. The only file that talks to Supabase. Teammates in the dev server only |
| `frontend/src/lib/person.ts`, `person.test.tsx` | New. Reads `GET /me` and sets the team's time zone |
| `frontend/src/components/SignIn.tsx`, `SignIn.test.tsx` | New. The email and password form, or the teammates |
| `frontend/src/lib/api.ts`, `api.test.ts` | The token on every request, a 401 ends the sign-in, and any reply that isn't JSON means no connection |
| `frontend/src/lib/dates.ts`, `dates.test.ts`, `useToday.test.tsx` | `todayIso` in the team's time zone |
| `frontend/src/components/ConnectionMessage.tsx`, `ConnectionMessage.test.tsx` | The two wordings in N5 |
| `frontend/src/layout.test.ts` | Only `lib/signIn.ts` names Supabase |
| `frontend/vite.config.ts` | Serves `shared/`, and builds in the project's address and publishable key, by name |

### 6. CRM frontend

| File | Change |
|---|---|
| `frontend/src/crm/queries.ts`, `queries.test.tsx` | The new fields. Phase 2: `useSearch` |
| `frontend/src/crm/RecordLayout.tsx` | An `AddedBy` line |
| `frontend/src/crm/pages/Organization.tsx`, `Contact.tsx`, `Deal.tsx` and their tests | Show it at the end of the details |
| `frontend/src/crm/Timeline.tsx`, `Timeline.test.tsx` | "Added by" on activities, not on stage changes |
| `frontend/src/crm/pages/Dashboard.tsx`, `Dashboard.test.tsx` | The month's name from the team's today, not the browser's |
| Other tests in `frontend/src/crm/` | Test records gain the new fields |

### 7. Running and deploying

| File | Change |
|---|---|
| `scripts/start.mjs`, `start.test.mjs` | New. Build and serve halves, reading `.env` on this computer only |
| `render.yaml` | New. One free web service, with the three settings `sync: false` |
| `scripts/setup.mjs`, `setup.test.mjs` | The port check moves here from `dev.mjs`, so both scripts share it |
| `scripts/dev.mjs`, `data.mjs`, `checks.mjs`, `test-servers.mjs` | Local mode on. A 401 counts as an answer |
| `scripts/test-report.mjs`, `test-report.test.mjs` | The summary lists any unit test that took over a second. Q5 says it does, but it doesn't yet |

### 8. End-to-end tests

| File | Change |
|---|---|
| `e2e/fixtures.ts`, `helpers.ts` | Every test signed in as Dana, for each worker's own addresses. Dates in the team's time zone |
| `e2e/sign-in.spec.ts` | New |
| `e2e/quality.spec.ts`, `security.spec.ts`, `start.spec.ts`, `data.spec.ts`, `dashboard.spec.ts`, `stress.spec.ts` | Signed-in requests, the team's dates, Tab counts, the search timing |
| `e2e/activities.spec.ts`, `failures.spec.ts`, `pipeline.spec.ts`, `problem.spec.ts`, `records.spec.ts` | Only if the fixtures don't cover them |

### 9. Search

New: `backend/accountable/crm/routers/search.py`, `backend/tests/test_search.py`, `frontend/src/crm/SearchBox.tsx`, `SearchBox.test.tsx` and `e2e/search.spec.ts`.

### 10. User menu

| File | Change |
|---|---|
| `frontend/src/components/UserMenu.tsx`, `UserMenu.test.tsx` | New |
| `frontend/src/components/ModeButton.tsx`, `ModeButton.test.tsx` | Deleted |
| `frontend/src/lib/mode.ts`, `mode.test.ts`, `frontend/src/main.tsx`, `frontend/index.html` | `system` as a third choice, following the device |
| `e2e/mode.spec.ts` | Uses the menu |

## Order of work

Parts running side by side share one working tree, so each agent runs only its own tests, and the lead runs the checks when the parts are joined. Write each test before the code it proves, and see it fail. To undo a deliberate break, reverse the edit, never `git checkout`. Agents on parts 5, 9 and 10 load the brand skill first.

Two points the spec leaves open, decided here and added to it by the lead:

- **The menu without `GET /me`.** L1 wants the theme reachable while the backend is down, when there are no initials to show. The button then shows a person icon, labelled "Your menu", with the theme and Sign out.
- **Supabase's keys can't be fetched.** The backend replies 503, not 401, so a short Supabase outage shows "Couldn't load this" instead of signing everyone out.

### Phase 1: sign-in and the database

**Step 1. The lead** adds the dependencies. These names are fixed now, so the parts can start together:

| Where | What others use |
|---|---|
| `settings.py` | `ROOT`, `TEAM_TIME_ZONE`, `team_date(now: datetime) -> date`, `today() -> date`, `is_local() -> bool`, `supabase() -> Supabase` with `database_url`, `url` and `publishable_key`, `allowed_hosts() -> list[str]` |
| `sign_in.py` | `SignedIn(id: str, email: str, name: str \| None)`, `TEAMMATES: list[SignedIn]`, `signed_in(...) -> SignedIn`, a dependency that raises 401 or 503 |
| `people.py` | `people`, `remember(conn, signed_in)`, `CurrentPerson`, a dependency giving a `Person` with `id`, `shown_name`, `email` and `initials`, and `router` |
| `rules.py` | `add_deal` and `change_stage` take a keyword `person_id: str` |
| `GET /me` | `name` (the email if there's no display name), `email`, `initials`, `time_zone` |
| Local mode's token | `Authorization: Bearer <teammate id>` |
| `lib/signIn.ts` | `useSignIn()` giving `status` (`checking`, `signedOut`, `signedIn`) and `notice`, `signIn(email, password)` giving `ok`, `wrong` or `unreachable`, `signInAs(id)`, `teammates`, `accessToken()`, `signOut()`, `refused(token)` |
| `lib/person.ts`, `lib/dates.ts` | `usePerson()`, `setTeamTimeZone(zone)` |
| `localStorage` in local mode | `accountable-teammate`, holding the teammate's id |

`today()` and the other dependencies take no plain arguments, because FastAPI would let a request fill them in from its address.

**Step 2. Parts 2, 3, 5 and 7, side by side.** Part 2 writes `settings.py` first and part 3 writes `SignedIn` and `TEAMMATES` first, because each needs the other's.

- **Part 2:** the settings, then the `people` table, then the database.
  - Migration 0003 adds its columns with `op.add_column(..., inline_references=True)`, not a batch rebuild (risk 2).
  - On Postgres, one transaction takes the lock, creates the `accountable` schema, points `search_path` at it with `func.set_config`, migrates, and fills a new database. The app's own queries reach the schema through `schema_translate_map`, which costs no extra trip.
  - The write lock on Postgres is `func.pg_advisory_xact_lock`. SQLite keeps its thread lock.
- **Part 3:** the token check, then the pages.
  - It accepts ES256 and RS256 only, with the issuer `<SUPABASE_URL>/auth/v1`, the audience `authenticated`, and an expiry and user id required. It refuses `is_anonymous`.
  - The name is `user_metadata.display_name`.
- **Part 5:** `lib/signIn.ts`, then `api.ts`, then the screen.
  - Sign-out passes `scope: "local"`. Checked: the default signs the person out on every device, against U4.
  - `refused(token)` does nothing if someone has signed in again since that request was sent.
  - If a token can't be refreshed for lack of a connection, that counts as a lost connection, not a sign-out.
- **Part 7:** the scripts and `render.yaml`. Setup runs in the build half only, so starting on Render installs nothing.

**Step 3. The lead** joins the backend in `main.py`, and updates `conftest.py`, `test-setup.ts` and `test-utils.tsx`, which the next parts' tests need.

**Step 4. Parts 4 and 6, side by side.**

**Step 5. The lead** joins the frontend in `App.tsx` and `Shell.tsx`, and runs `npm run check:quick`. Any unit test over a second, old or new, goes back to the part that owns it. `ModeButton` stays for now. Until phase 3 there's no Sign out on screen.

**Step 6. Part 8** updates the fixtures and existing tests, and writes `sign-in.spec.ts` apart from signing out.

**Step 7. The lead and the owner** run `npm start` against Supabase, [by hand](#by-hand). The owner sets up Supabase and `.env` first, because agents can't read or change that file.

Done when `npm run check` passes, criteria 2, 3, 7 and 8 hold, and `npm start` works against Supabase.

### Phase 2: search

1. **Part 4** adds the reply models and **part 6** adds `useSearch`.
2. **Part 9** builds the route, then the box.
   - Matching puts both sides in the same Unicode form (NFC), then ignores case with `casefold()`.
   - Results show only for exactly what's typed now. Until they arrive, the list stays closed.
3. **The lead** adds the router and passes `SearchBox` to the shell through `App.tsx`.
4. **Part 8** adds one to each Tab count, checks that the bar fits on one line at 1280px, and adds the 200ms search timing.

Done when `npm run check` passes and criterion 4 holds.

### Phase 3: the user menu

1. **Part 10** adds `system` to `mode.ts` and the script in `index.html`, then builds the menu. `main.tsx` starts following the device, so it works on the sign-in screen too.
2. **The lead** swaps `ModeButton` for `UserMenu`, then part 10 deletes `ModeButton`.
3. **Part 8** adds the sign-out tests. **Part 10** moves `mode.spec.ts` to the menu.
4. **The lead** runs the ui-check agent, updates the docs, and runs `npm run check`.
5. **The lead and the owner** repeat the by-hand check with `npm start`, deploy to Render, and do it again there.

Done when `npm run check` passes and all eight criteria hold.

## Risks

Most damaging first.

1. **A test or command touches the team's data.** `npm start` uses it, and nothing else may. Local mode never reads `DATABASE_URL`, `cli.py` turns local mode on itself, and pytest refuses to run without it. `test_settings.py` and `test_cli.py` prove it with invented settings in place. The by-hand check adds its own records and deletes only those.
2. **The migration damages real local records or reuses an id.** Checked: a batch rebuild loses the "never reuse an id" setting, and even when told to keep it, it hands a deleted record's id to the next one. Adding the columns in place keeps both. A test upgrades an older database whose newest record was deleted. The owner copies `data/accountable.db` before the first run on this branch.
3. **Postgres differs, and no automatic test runs on it.** Checked: 0002 fails there, and 0001 makes 32-bit ids. `test_postgres.py` writes out the Postgres SQL without connecting, to catch the wrong types and SQLite-only steps. Timelines also need a type on their empty columns, because Postgres is stricter about joining two lists. The rest is caught only by `npm start`, so do that at the end of phase 1 and don't leave it to the finish.
4. **Sign-ups left on in Supabase.** Anyone could then make an account and see everything. No test can catch it. It's the first step of the setup in `STATUS.md`, and the by-hand check confirms it.
5. **A made-up teammate works on Render.** The backend refuses to start in local mode when `RENDER` is set, and outside local mode it accepts only signed tokens. A test builds the app and looks for the teammates' names in the result.
6. **Secrets leak.** Only the two public settings are built into the frontend, by name. Database errors are replaced with a plain message, because a driver's own can hold the address. Tests make their signing key as they run, so gitleaks has nothing to find.
7. **People are signed out for no reason, or not signed out at all.** The 503, `refused(token)` and the lost-connection rule in phase 1 cover the first. Emptying the cache and sharing sign-out between tabs cover the second.
8. **The date is wrong for part of the day.** Every "today" now comes from one place on each side. The end-to-end helpers work out dates from the computer's clock today, so they'd fail near midnight, or on a computer in another zone, until they use the team's.
9. **The first `npm start` looks stuck.** The sample data takes well over a thousand trips to the database, which could be a minute or more from this computer. It says what it's doing, and the script has no time limit on it.
10. **The first deploy fails.** Checked: Render's health check uses the `onrender.com` name, so the host check allows it. Render's pages don't confirm that its Python runtime includes Node and uv. If it doesn't, stop and ask the owner before changing how it's deployed.
11. **The top bar doesn't fit at 1280px.** It gains a 240px box. If it wraps, narrow the gaps, not the labels.
12. **A database password with symbols.** Supabase's docs say to percent-encode characters such as `#` and `@`. `STATUS.md` says so too.
13. **Accepted: made-up tokens can cause calls to Supabase.** A token naming an unknown key makes the backend fetch the keys again. The fetch gives up after 5 seconds.

## Proof

`npm run check` runs everything below except the by-hand checks. Every unit test runs in under a second on this computer. The summary at the end of the run will list any that don't.

| Criterion | Proved by |
|---|---|
| 1. The check passes and never touches Supabase | `test_settings.py`, `test_cli.py`, the fixture that fails on any outside request, and `npm run check` with and without the settings in `.env` |
| 2. Signed out, everything refuses | `test_every_route.py`, `sign-in.spec.ts` |
| 3. Who added it | `test_added_by.py`, the record page and timeline tests, `sign-in.spec.ts` |
| 4. Search | `test_search.py`, `SearchBox.test.tsx`, `search.spec.ts` |
| 5. The theme | `mode.test.ts`, `UserMenu.test.tsx`, `mode.spec.ts` |
| 6. `npm start` | `test_pages.py`, `start.test.mjs`, then by hand |
| 7. `npm run dev` offline with no settings | `start.spec.ts`, `sign-in.spec.ts` |
| 8. The team's time zone | `test_time_zone.py`, `dates.test.ts`, `quality.spec.ts` |

### Unit tests: backend (pytest)

| File | What it proves |
|---|---|
| `test_settings.py` | Each missing setting stops the start and is named, with no value shown. Local mode ignores all three, and refuses to start when `RENDER` is set. Allowed hosts here and on Render |
| `test_sign_in.py` | A good ES256 token and a good RS256 one are accepted. Refused: out of date, altered, signed with another key, HS256, unsigned, anonymous, another project's, no expiry, no user id. Unreachable keys give 503. Teammates work only in local mode |
| `test_people.py` | A first request adds the person, a new name or email updates them, and two first requests at once add one row. Initials for two words, one word, three words and an email. `GET /me` with and without a display name (U8, U9) |
| `test_added_by.py` | Who added and who last changed, for every change in U12: a form, a stage move, a tick and an untick, and a win, contact included. A move within a column and a link lost to a delete don't count. A person named in the request is ignored. Older records have no one (U10 to U14) |
| `test_db.py`, `test_migrations.py` | Upgrading from 0001 and from 0002 keeps every row, link and id counter. The migrations match `tables.py`. An interrupted start leaves nothing behind |
| `test_postgres.py` | The Postgres SQL has 64-bit ids and values, `people` and no SQLite-only step. The address Supabase gives gets the right driver and requires encryption |
| `test_cli.py` | Seed and empty change the local file with invented Supabase settings in place, and keep `people` |
| `test_time_zone.py` | Late deals, close dates, overdue follow-ups and the dashboard's months at 03:00 UTC on Nov 1, 2026, still October in New York, and on both days the clocks change |
| `test_every_route.py` | Every route, including any added later, gives 401 with no sign-in |
| `test_pages.py` | Known files, the page for unknown addresses, JSON 404 for unknown API addresses, and no way out of the folder with `..`, encoded or not, or a backslash |
| `test_search.py` | Part of a name in any case, accents, both Unicode forms, `%`, `_`, spaces at the ends, order, five of each with the full count, an empty search, 101 characters (K1 to K4, K7) |
| `test_sample_data.py` | Every teammate added some of each kind of record (M7), and all of M3 still holds |

### Unit tests: frontend and scripts (Vitest)

| File | What it proves |
|---|---|
| `lib/signIn.test.ts` | With a stand-in for Supabase: signing in, a wrong password, unreachable, this-device sign-out, a sign-out in another tab, and a refusal for an older token ignored |
| `components/SignIn.test.tsx` | A wrong password keeps the email. Both error wordings. One request however fast the button is pressed. Teammates listed in local mode (U2, U15) |
| `lib/api.test.ts` | The token on every request. A 401 ends the sign-in, a 503 doesn't. An HTML reply with a 200 counts as no connection, a 204 doesn't |
| `lib/person.test.tsx`, `lib/dates.test.ts`, `lib/useToday.test.tsx` | Today is the team's with the browser in Tokyo and in Los Angeles |
| `App.test.tsx`, `Shell.test.tsx` | Nothing flashes while checking. Signing in opens the address. Signing out empties the cache. The bar still draws when `GET /me` fails |
| `crm/pages/*.test.tsx`, `crm/Timeline.test.tsx` | "Added by Dana Brooks, Oct 31, 2026", "Added by: Not recorded", and nothing on a stage change (U11, U14) |
| `crm/SearchBox.test.tsx` | Groups and "5 of 12", organization and stage shown, arrows, Enter and Escape, no matches, a failure, and a slow older reply never shown (K2 to K6) |
| `components/UserMenu.test.tsx` | Name and email, or the email once. The keyboard. A tick by the theme. Choosing one leaves the menu open. No initials without `GET /me` (N7, N8) |
| `lib/mode.test.ts` | Light, dark and system saved and read. System follows a change on the device, and the others ignore it. Unreadable storage gives light. The script in `index.html` agrees with `mode.ts` (L1, L2, L6) |
| `scripts/start.test.mjs` | A missing setting is named, with no value shown. The address and port here and on Render |
| `scripts/test-report.test.mjs` | A unit test over a second is listed in the summary, and doesn't fail the run (Q5) |

### End-to-end tests (Playwright)

| File | Tests |
|---|---|
| `sign-in.spec.ts` | Signed out, every section, a record and an unknown address show only the sign-in screen, and choosing a teammate opens that address. A sign-in lasts through a refresh and in a new tab. Signing out ends it in every tab but not in another browser, and Back shows nothing. A refused sign-in returns to the screen and says so. A record and an activity added by Theo say so to Dana. The built app holds no teammate and no database setting |
| `search.spec.ts` | An organization, a contact and a deal found by part of a name, in the wrong case, from any screen. Two records with one name told apart. Arrows and Enter open the record and clear the box. Escape closes the list. No matches. A failed search says so, and never shows earlier results |
| `mode.spec.ts` | Its existing tests, through the menu. System follows the device while the app is open, and after a reload with no flash. The theme survives signing out and covers the sign-in screen. Contrast on the sign-in screen, the open menu and the search results, in both modes |
| `quality.spec.ts` | Tab reaches the search box and the menu, with a focus ring. The bar fits on one line at 1280px. The day changes at midnight in New York with the browser in another zone |
| `security.spec.ts` | Its existing checks, now signed in, so a refusal is never just a missing sign-in |
| `stress.spec.ts` | Search results within 200ms of a pause in typing, at the Q1 limits |

All other end-to-end tests pass, signed in as Dana.

### By hand

- **`npm start` against Supabase, after phase 1 and again after phase 3.** Sign in with a real email and password, and try a wrong one. Add, change and delete one record of each kind, move a deal, open the dashboard and every timeline, and restart. After phase 3, also search and sign out. Check that sign-ups and the Data API are off.
- **On Render, once deployed.** The same, at the `onrender.com` address, and once after the service has gone to sleep.
- **ui-check** on every page, the sign-in screen, the search results and the menu, in both modes.
- **The project owner** has the final say on how it looks.
