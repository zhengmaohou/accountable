# Architecture

Part of the [Accountable spec](../spec.md). Its index says which file holds each requirement code, such as S1.

With `npm run dev`:

```
Browser                       http://localhost:5173
  React app  ---- /api ---->  Vite dev server (proxies /api)
                                    |
                              FastAPI on 127.0.0.1:8765
                                    |
                              SQLAlchemy Core + Alembic
                                    |
                              data/accountable.db (SQLite)
```

On Render, and with `npm start`:

```
Browser                       https://<name>.onrender.com, or http://localhost:8000
  React app  ---- /api ---->  FastAPI, which also serves the built React app
      |                             |
      |                       SQLAlchemy Core + Alembic
      |                             |
      | signing in only       Postgres (Supabase)
      +-------------------->  Supabase Auth
```

The pages and the API share one address, so the backend needs no cross-origin setup. The browser's only other address is Supabase Auth, for signing in, keeping the sign-in fresh and signing out.

```
package.json, package-lock.json   root scripts, npm workspace for frontend/
pyproject.toml, uv.lock           backend/accountable/ as an installable package, and the ruff, ty and coverage settings
playwright.config.ts
eslint.config.js, .prettierrc.json, .prettierignore, .gitleaks.toml   settings for npm run check
.gitattributes                    LF line endings on every computer
lefthook.yml                      the git pre-commit hook
.github/workflows/ci.yml          CI: gitleaks, then npm run check:quick, on every push
render.yaml                       the Render service, without the settings' values
.claude/settings.json             the coding agent's permissions and hooks
.claude/skills/brand/             the brand skill: fonts, colors and tone
.claude/agents/                   the coding agent's subagents: reviewer.md and ui-check.md
shared/                           expected-revenue-cases.json and website-cases.json, read by both unit test suites, and teammates.json, the made-up teammates, read by the backend and the dev server
scripts/
  setup.mjs                       shared setup, used by the scripts below that start things, Node built-ins only
  dev.mjs                         npm run dev
  start.mjs                       npm start, and Render's build and start commands
  test.mjs                        npm test
  check.mjs                       npm run check and npm run check:quick
  checks.mjs                      runs the layers behind both, side by side where it can, and prints one summary
  data.mjs                        npm run seed and npm run empty
  test-plan.mjs                   how npm test shares out the machine, and where each worker's servers are
  test-servers.mjs                starts one backend and one Vite server for each Playwright worker
  test-report.mjs                 turns what each test runner wrote into the summary that ends npm test
  agent-check-on-stop.mjs         the coding agent's hook that runs npm run check:quick when it finishes a turn
  agent-guard-env.mjs             the coding agent's hook that stops any edit to .env
  agent-read-only.mjs             the reviewer subagent's hook that stops any command that doesn't only read
  agent-screenshot-folder.mjs     the ui-check subagent's hook that keeps its files in .playwright-mcp/
  agent-hooks.mjs                 what those four hooks decide
  read-only-command.mjs           tells whether a shell command only reads
  setup.test.mjs, start.test.mjs, test-plan.test.mjs, test-report.test.mjs, agent-hooks.test.mjs, read-only-command.test.mjs
backend/accountable/
  main.py                         app, trusted hosts, JSON-only check, startup, routers and the sign-in they all need
  settings.py                     local mode, the Supabase settings, the team's time zone and today's date
  sign_in.py                      checks a token, or a made-up teammate in local mode, and says who's signed in
  people.py                       the people table and GET /me
  pages.py                        serves the built frontend
  db.py                           engine for either database, metadata, foreign keys, write lock, migrations on start
  cli.py                          seed and empty commands
  migrations/                     Alembic, with batch mode on
  crm/
    tables.py                     SQLAlchemy Core tables
    schemas.py                    Pydantic request and reply models
    rules.py                      stage-change rules, usual probabilities, expected revenue
    timeline.py                   merged timelines and last-activity queries
    sample_data.py                sample records, dated from a given day
    routers/                      meta, organizations, contacts, deals, activities, dashboard, search
backend/tests/
frontend/index.html               the page, with a short script that applies the saved theme before anything draws
frontend/src/
  main.tsx, App.tsx, styles.css   styles.css holds every color, as light and dark tokens
  lib/                            fetch client, sign-in, money and date formatting, useToday, validation, the saved theme
  components/                     Shell, SignIn, UserMenu, DataTable, RecordPicker, ConfirmDelete, LoadFailed, Chip and others
  crm/
    queries.ts, deals.ts, Timeline.tsx, SearchBox.tsx and others
    forms/                        organization, contact, deal and activity forms
    board/                        Board, Column, DealCard
    charts/                       RevenueChart, DealsWonChart, SalesFunnel, PipelineBand
    pages/                        one file per screen
e2e/
data/                             created on first run, the *.db file is git-ignored
```

## Layout rules

Accountable will grow from a sales CRM into a Business OS, including ERP, so the layout leaves room for the next business area and adds nothing else. `backend/tests/test_layout.py` and `frontend/src/layout.test.ts` enforce the rules a test can check.

- **`crm/` holds everything specific to the sales CRM, on both sides.** A later business area gets a folder beside it with its own tables, routers and pages.
- **The top level holds only what every area needs.** Signing in, people and the settings are there for that reason. `crm/` can import them and `db.py`, but none of them imports `crm/`, so `main.py` passes `db.py` the function that fills a new database, and `App.tsx` passes the top bar its search box. Only `main.py`, `cli.py` and the migrations name `crm/`.
- **One database setup.** All tables share one `metadata` and one migration history, and code for only one kind of database stays in `db.py` or a migration. There's no raw SQL, check constraints included. The one exception is `0004_row_level_security.py`, because neither Alembic nor SQLAlchemy has an operation for row-level security.
- **A router file holds its routes and their queries.** The dashboard's figures and funnel live in its router. A module outside `routers/` exists only because several files use it.
- **`components/` and `lib/` hold only what any area could use.** Anything that knows about deals or contacts goes in `crm/`.
- **Only `lib/api.ts` talks to the backend, and only `lib/signIn.ts` talks to Supabase,** so every reply gets the same error handling and every request carries the sign-in.
- **No extra layers.** No service or repository classes, base classes, generic routers that build routes for each record, or a folder per record type. Split a file when it's become hard to work in, not before.
- **Tests stay flat for now.** Nothing imports them, so moving them later costs nothing.

## Libraries

Versions were checked on 2026-10-31. All of them accept React 19.3, and Tailwind's Vite plugin and Vitest both accept Vite 8. Several are recent major versions, so check their current docs when working on them rather than relying on memory, especially TanStack Table 9, React Router 8, Vite 8, Vitest 5 and Zod 4.

| Job | Library |
|---|---|
| UI, build | React 19, Vite 8 |
| Pages | React Router 8 |
| Server data | TanStack Query 5 |
| Tables | TanStack Table 9, kept behind `DataTable` |
| Charts | Recharts 3 |
| Drag and drop | `@dnd-kit/core` 6 |
| Dialogs and the user menu | Radix UI |
| Searchable pickers and the search box | `cmdk` with Radix Popover, because Radix has no combobox |
| Signing in | `@supabase/supabase-js` in the browser, PyJWT with its `crypto` extra in the backend |
| Postgres driver | Psycopg 3 |
| Styling | Tailwind CSS 4, with the brand as theme tokens |
| Forms | React Hook Form 7, Zod 4, `@hookform/resolvers` to connect them |
| Dates | date-fns |
| Messages | Sonner 2 |
| Icons | The design reference's own icons in `components/Icon.tsx`, and lucide-react for any it doesn't show |
| Fonts | `@fontsource-variable/instrument-sans`, `@fontsource/instrument-serif`, `@fontsource-variable/jetbrains-mono` (OFL-1.1, the font files ship in the packages) |
| Running both servers | concurrently |
| Backend | FastAPI, Uvicorn, SQLAlchemy Core, Alembic, Pydantic |
| Frontend tools | `typescript`, `@vitejs/plugin-react`, `@tailwindcss/vite` |
| Test tools | Vitest, `@vitest/coverage-v8`, `@testing-library/react`, `@testing-library/dom`, `@testing-library/user-event`, `jsdom`, `pytest`, `pytest-cov`, `httpx`, `@playwright/test` |
| Code checks | Prettier, ESLint 9 with `typescript-eslint`, `eslint-plugin-react-hooks` and `eslint-plugin-jsx-a11y`, ruff, ty, gitleaks, lefthook for the git hook, GitHub Actions for CI |

- **Fonts:** the brand skill says Google Fonts. The npm packages hold the same fonts, so they look the same and work offline (C2).
- **Three libraries for Supabase:** SQLAlchemy can't reach Postgres without a driver. PyJWT checks a token's signature, which should never be hand-written. `supabase-js` keeps a sign-in fresh across tabs and restarts.
- **Time zones:** Python's `zoneinfo` and the browser's `Intl` know America/New_York's rules, so there's no date library for it. Windows has no time zone data of its own for Python to read, so the `tzdata` package supplies it there.
- **Drag and drop:** `@dnd-kit/core` was last released in December 2024, though it's still by far the most used, at about 40 million downloads a week. Its successor, `@dnd-kit/react`, is active but was still at 0.5.3 when checked. Accountable uses the stable package, whose React range covers React 19.
- **Two TypeScripts:** the type check uses TypeScript 7, from `frontend/`. `typescript-eslint` can't read TypeScript 7 yet, because it has no JavaScript API, so the root has TypeScript 6.0 for ESLint alone. When `typescript-eslint` supports 7, the root one goes.
- **ESLint 9:** `eslint-plugin-jsx-a11y` doesn't support ESLint 10 yet.
- **Migrations:** Alembic is here because people have real data in the database, and later features will change the tables. Without migrations, the only way to pick up a new column would be a reset that wipes that data. Migrations run by themselves when the backend starts.

## API

All routes are under `/api` and use JSON. Every one needs a sign-in and returns 401 without it. Validation errors return 422 with a message per field, and a missing record returns 404. An id that couldn't be a record, such as one too large for the database, is a validation error. So is text the database can't store, which means text with no valid encoding and, on Postgres, a null character. Both are refused on both databases.

Each organization, contact and deal comes with `created_at` and `added_by`, the name to show for the person who added it. Activities on a timeline have `added_by` too.

| Method and path | Purpose |
|---|---|
| `GET /me` | Who's signed in: name, email and initials, with the team's time zone |
| `GET /search?q=` | Matching organizations, contacts and deals, up to five of each, with the full count of each |
| `GET /meta` | Stages in order with usual probabilities, statuses, activity types |
| `GET /organizations` | All rows, with contact count, open deal count, open value, last activity |
| `POST /organizations` | Add |
| `GET /organizations/{id}` | One record with its contacts and deals |
| `PATCH /organizations/{id}` | Edit the fields sent |
| `DELETE /organizations/{id}` | Delete |
| `GET /organizations/{id}/delete-impact` | The counts for the delete dialog |
| `GET /organizations/{id}/timeline?limit&offset` | Timeline |
| `/contacts`, `/contacts/{id}` and so on | The same set of routes |
| `/deals`, `/deals/{id}` and so on | The same set of routes |
| `POST /deals/{id}/move` | Body: `stage`, `before_deal_id` (null for the end of the column). Returns the deal and what else changed. |
| `POST /activities` | Add, with `contact_id` or `deal_id` |
| `PATCH /activities/{id}` | Edit, including marking a follow-up done |
| `DELETE /activities/{id}` | Delete |
| `GET /dashboard` | Everything on the dashboard, in one reply |

The list routes return every row, and the table does its searching, sorting and paging in the browser. At these limits that's small and quick, and it makes typing in the search box feel instant.

## Frontend

- **Data:** TanStack Query holds all server data, and it refetches when the window regains focus. After any write, invalidate everything. With a small team and this little data, that's simple and hard to get wrong. Together, those two are how a teammate's changes arrive: nothing is pushed to the page and nothing checks on a timer. Queries and saves use `networkMode: 'always'`, because with `npm run dev` the backend is on the same computer, and the browser reporting it's offline would otherwise pause them (C2). Signing out empties the cache.
- **Today:** the date in the team's time zone, which comes with `GET /me`, so the shell waits for that reply before it draws a page. The page can stay open for days, so anything on screen that depends on the date uses `useToday`, which checks the clock every minute and whenever the window is used again. The dashboard reads its figures again when the day changes.
- **Instant updates:** only the pipeline move and the follow-up tick update the screen before the server replies, and both roll back on failure. Moves share one mutation scope and ticks another, so each kind is sent one at a time and in order. Reads they would affect are cancelled first, so an older reply can't overwrite them. The board shows what the server has confirmed plus the moves still on their way, so a failed move or tick puts back only its own change.
