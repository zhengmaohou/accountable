# Spec: Architecture and libraries

Part of the [spec](../spec.md), which has the summary, the terms, the quality rules and the index of every area file.

## Architecture

The local copy, from `npm run dev`:

```
Browser                       http://localhost:5173
  React app  ---- /api ---->  Vite dev server (proxies /api)
                                    |
                              FastAPI on 127.0.0.1:8765
                              signs and checks the made-up teammates' tokens
                                    |
                              SQLAlchemy Core + Alembic
                                    |
                              data/accountable.db (SQLite)
```

The shared app, on Render or from `npm start`:

```
Browser  ---- sign-in ---->  Supabase Auth
  React app
     |
     +---- pages and /api, with the token ---->  FastAPI on Render, https://<service name>.onrender.com
                                                 (npm start: 127.0.0.1:8000)
                                                 serves frontend/dist and /api
                                                 checks each token with Supabase's public keys
                                                       |
                                                 SQLAlchemy Core + Alembic
                                                       |
                                                 Postgres on Supabase, through the session pooler
```

In both, the browser talks to one address for pages and data, so the backend needs no cross-origin setup. In the shared app it also talks to Supabase Auth, to sign in and renew its token.

```
package.json, package-lock.json   root scripts, npm workspace for frontend/
pyproject.toml, uv.lock           backend/accountable/ as an installable package, and the ruff, ty and coverage settings
render.yaml                       the shared app's Render web service, with no secret values
docs/INDEPENDENT_REVIEW.md        independent review of multi-user against week1day5-end, including code quality findings
playwright.config.ts
eslint.config.js, .prettierrc.json, .prettierignore, .gitleaks.toml   settings for npm run check
.gitattributes                    Unix line endings in every checkout, so the checks read the same files on Windows
lefthook.yml                      the git pre-commit hook
.github/workflows/ci.yml          CI: gitleaks, then npm run check:quick, on every push
.claude/settings.json             the coding agent's permissions and hooks
.claude/agents/                   reviewer.md and ui-check.md, the coding agent's two subagents
.claude/skills/brand/SKILL.md     the brand skill: fonts, colors and tone
.mcp.json                         the Playwright MCP server, which ui-check uses
shared/                           expected-revenue-cases.json, website-cases.json, settings-cases.json, which holds
                                  the accent colors' cases too, and totals-cases.json, read by both unit test suites,
                                  and paper-cases.json, a page with one item of each kind, which the PDF's tests and
                                  the preview's both draw
scripts/
  setup.mjs                       shared setup, used by the scripts below that start things, Node built-ins only. It also
                                  gives the local commands an environment without the Supabase settings (C9)
  dev.mjs                         npm run dev
  start.mjs                       npm start: reads .env, builds the frontend, runs the shared app on this computer
  test.mjs                        npm test
  check.mjs                       npm run check and npm run check:quick
  e2e.mjs                         npm run e2e: chosen end-to-end tests only
  checks.mjs                      runs the layers behind all three, side by side where it can, and prints one summary
  data.mjs                        npm run seed and npm run empty
  test-plan.mjs                   how npm test shares out the machine, and which ports each run's slot, its workers and the turns use
  test-runs.mjs                   lets the test runs on one computer share it: slots, the two turns to go and their queue,
                                  who's busy, the speed tests' turn, and the end-to-end tests' turn that Windows uses
  test-servers.mjs                starts one backend and one Vite server for each Playwright worker
  test-report.mjs                 turns what each test runner wrote into the summary that ends npm test
  spec-index.mjs                  finds where the index of area files in docs/spec.md has fallen behind docs/specs/
  agent-check-on-stop.mjs         the coding agent's hook that runs npm run check:quick when it finishes a turn
  checked-files.mjs               remembers which files a check last passed on or is checking now, so that hook can leave out a run
  agent-guard-env.mjs             the coding agent's hook that stops any edit to .env
  agent-guard-uv.mjs              the coding agent's hook that stops python and pip run without uv
  agent-guard-read-only.mjs       the reviewer's hook that lets its shell run only commands that read
  agent-guard-playwright-folder.mjs   ui-check's hook that keeps it to its listed tools, and its files in .playwright-mcp/
  agent-hooks.mjs                 what those five hooks decide
  setup.test.mjs, start.test.mjs, test-plan.test.mjs, test-runs.test.mjs, test-report.test.mjs, agent-hooks.test.mjs, checked-files.test.mjs
  spec-index.test.mjs
backend/accountable/
  main.py                         app, trusted hosts, the sign-in check, JSON-only check, startup, the list of areas
                                  with each one's routes, messages, search kinds and holds, and the built frontend in
                                  the shared app
  settings.py                     which copy runs, from DATABASE_URL, SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (C8)
  db.py                           engine for SQLite or Postgres, metadata, foreign keys, write lock, migrations on start
  auth.py                         the token check, the signed-in person and GET /me, and the local copy's sign-in routes
  users.py                        the users table, names and initials, and the made-up teammates (U13)
  who.py                          who added and last changed, for every area: the columns a record's table keeps, the
                                  values a save writes, and the names and times in replies (U10)
  api.py                          what every area's API shares: the base request model and its checks on what's sent,
                                  the field types and request parameters, the longest a line and notes can be, the
                                  errors shown beside a field, and a route that reads JSON numbers with every digit sent
  search.py                       the top bar's search, GET /search: the check on the text, one query over the kinds
                                  each area gives it, the order, the limit of 5 and the counts (K1 to K8)
  sample.py                       what every area's sample data shares: the time a sample record was put down at,
                                  which made-up teammate added it and which last changed it (U14), and counting in
                                  months from the day of seeding (M2)
  holds.py                        what holds a deal or an organization from being deleted: the Hold each area gives,
                                  the counts for the delete dialog and the refusal (D4)
  months.py                       the last 12 months, which every area's charts by month show, and the months after
                                  this one, which the cash flow forecast shows
  cli.py                          seed and empty commands, for the local copy only, across every area: each area's
                                  sample data in order, its records counted, and every table but the people's and
                                  the settings' wiped, in the order their foreign keys allow
  migrations/                     Alembic, with batch mode on. 0006 adds number_counters, 0007 bills, 0008 quotes
                                  and quote_lines, 0009 the invoices' three tables and the settings' design,
                                  accent color and logo, and 0010 the settings' opening balance and its date
  crm/
    tables.py                     SQLAlchemy Core tables, and RECORDS, the ones seed and empty count
    schemas.py                    the CRM's Pydantic request and reply models, and the messages for its fields
    rules.py                      stage-change rules, usual probabilities, expected revenue
    timeline.py                   merged timelines and last-activity queries
    search.py                     what the top bar's search looks for in the CRM: organizations, contacts and deals
    sample_data.py                sample records, dated from a given day
    routers/                      meta, organizations, contacts, deals, activities, dashboard
  products/                       the price list (G1 to G12), which never imports crm/
    tables.py                     the products table, and RECORDS
    schemas.py                    its request and reply models, and the messages for its fields
    router.py                     the products routes and their queries
    search.py                     what the top bar's search looks for among products: active ones only
    sample_data.py                the sample products, dated from a given day
  company/                        the company settings (B1), the one area every other can import
    tables.py                     the company_settings and number_counters tables
    schemas.py                    the settings' request and reply models, their checks, the accent color's contrast
                                  against white (B19), and the messages for their fields
    router.py                     GET and PATCH /settings and GET /settings/logo, and their queries
    logo.py                       the checks on an uploaded logo: its size, and that it really is a PNG or a JPEG (B20)
    documents.py                  for quotes and invoices: the settings as saved without the logo's bytes, the look
                                  they're drawn in, the logo, and the next number (B15)
    lines.py                      for quotes and invoices: the most lines there can be, reading them in order, each
                                  one's amount, the check on the subtotal, and how money and the tax's label read
    tax.py                        for quotes and invoices: a line's amount, the subtotal, the tax and the total, and
                                  the quantity's type and limits (B16, B17)
    layout.py                     the paper: a quote or an invoice laid out in each of the three designs, as pages of
                                  text, fills, rules, the logo's box and the status mark (QT27, IN19 to IN22, IN24)
    pdf.py                        draws a layout as a PDF, and sends it as a file (QT26, IN23)
    fonts.py                      registers the font files once, and measures a piece of text in one of them
    fonts/                        Instrument Sans, Instrument Serif and JetBrains Mono as TrueType files, with their
                                  licenses, for measuring text and for the PDF to carry
    sample_data.py                the sample company, with its design and accent color (B12)
    sample_logo.png               the sample company's made-up logo
  bills/                          the bills the business receives (BL1 to BL24), the first area built on the CRM. Of
                                  another area's, it imports only crm/tables.py
    tables.py                     the bills table, the key that keeps one supplier's bill numbers apart, the six
                                  categories, the hold on a bill's supplier (BL17), and RECORDS
    schemas.py                    its request and reply models, the Money section's reply, and the messages for its fields
    router.py                     the bills routes and their queries, the Money section's figures among them
    sample_data.py                the sample suppliers and their bills, dated from a given day (M3)
  quotes/                         quotes (QT1 to QT33), which imports only crm/tables.py, crm/rules.py,
                                  products/tables.py and company/
    tables.py                     the quotes and quote_lines tables, RECORDS, and the hold a quote has on its deal
    schemas.py                    its request and reply models, and the messages for its fields
    router.py                     the quotes routes and their queries: adding, saving, sending, accepting, declining
                                  and copying, and the PDF's route
    document.py                   a quote as its page and its PDF show it, which router.py and paper.py both use
    paper.py                      what a quote's PDF says (QT26 to QT28), for company/layout.py to lay out
    sample_data.py                the sample quotes, built from the sample products and deals, dated from a given day
  invoices/                       invoices and payments (IN1 to IN37), which build on the CRM's deals, the price
                                  list and the company settings
    tables.py                     the invoices, invoice_lines and invoice_payments tables, RECORDS, and the hold on a deal
    schemas.py                    its request and reply models, and the messages for its fields
    rules.py                      what can happen to an invoice: saving a draft, issuing, payments and voiding, and
                                  what it shows as (IN2)
    router.py                     the invoice routes
    queries.py                    what the routes read: an invoice with its lines and payments, the list, the Money
                                  section's figures, and what goes on an invoice's paper. The one place that chooses
                                  between the settings as they are, for a draft, and what an issued invoice kept (IN13)
    paper.py                      what an invoice's paper says (IN19, IN22), for company/layout.py to lay out
    sample_data.py                the sample invoices and payments (IN35 to IN37), and the made-up invoice the
                                  Company settings page previews (IN33)
  cash_flow/                      the cash flow and its forecast (CF1 to CF18), worked out on each read from other
                                  areas' records. It has no tables and no sample data of its own
    schemas.py                    the reply: the months, the balances and what's behind each month
    forecast.py                   the figures from what was read, with today as an argument: days late, expected
                                  dates, likely money and the balances (CF5 to CF12)
    queries.py                    what the figures are worked out from: payments, bills, invoices, deals and settings
    router.py                     GET /cash-flow
backend/tests/                    the backend's tests, flat, with conftest.py's fixtures and invoice_helpers.py
  characterization.py             what the characterization tests share: quotes and invoices made and read only through
                                  the API, and their PDFs read back
  pdfs_characterized/             everything a quote's PDF and an invoice's in each design draw, one text file each, which
                                  test_pdfs_characterized.py compares with
frontend/index.html               the page, with a short script that applies the saved theme before anything draws
frontend/src/
  main.tsx, App.tsx, styles.css   styles.css holds every color, as light and dark tokens
  test-utils.tsx, test-setup.ts   the unit tests' helpers, and test-supabase.ts, which stands in for Supabase's client
  lib/                            fetch client, session, query defaults, money in dollars and in cents, reading a typed
                                  price, date formatting, useToday, validation,
                                  the saved theme, and for every area's records and forms: records.ts, with who added and
                                  changed a record and the hooks that save and delete one, saveErrors.ts, which shows a
                                  save's errors beside its fields, useCloseIfUnreadable.ts, useRecheck.ts, which
                                  checks a message again when another box it depends on changes, and notify.ts,
                                  which shows messages and keeps each to its session
  components/                     Shell, SignIn, UserMenu, DataTable, RecordPicker, ConfirmDelete, Confirm, which asks
                                  before a step that isn't a delete, such as sending a quote or issuing an invoice,
                                  LoadFailed, Chip and
                                  others, RecordLayout: a record page's header, panels, the panels other areas add and
                                  who added and changed it, MoneyInput: a box for dollars and cents with its $,
                                  MoneyPanels: what the two sides of the dashboard's Money section are built from, and
                                  Search: the top bar's search box, which knows nothing about any area's records
    charts/                       what any area's chart can use: ChartTooltip, useSize, MonthlyBars: the last
                                  12 months and a money axis for a chart's bars, and the axes' text and the top of a
                                  money axis
  crm/
    queries.ts, deals.ts, Timeline.tsx, searchGroups.tsx and others
    forms/                        organization, contact, deal and activity forms
    board/                        Board, Column, DealCard
    charts/                       RevenueChart, DealsWonChart, SalesFunnel, PipelineBand, and their geometry
    pages/                        one file per screen
  products/                       the price list, which never imports crm/
    queries.ts, ProductForm.tsx, searchGroups.tsx
    pages/                        Products and Product
  company/
    SettingsPage.tsx              the Company settings page and its form, with the Documents panel and the preview
                                  App.tsx hands it
    settings.ts                   the settings' type, reading and saving them and the logo, the form's checks, and
                                  the accent color's contrast against white
    tax.ts                        the sums on quotes and invoices, as tax.py does them, and reading a quantity
    lines.ts                      for the forms of both: the most lines there can be, a price's message, the subtotal
                                  and the tax's label
    ProductPicker.tsx             for the forms of both: a searchable list of the active products with their prices,
                                  which adds a line
  bills/                          the bills area, which imports only crm/queries.ts of another area's files
    queries.ts                    a bill's type, reading, saving and marking bills, and the Money section's reply
    bills.ts                      a bill's status on a given day, the six categories with their colors, and the due
                                  date 30 days on
    BillForm.tsx, DeleteBill.tsx  the form and the delete dialog
    BillMarks.tsx                 the status chip, a category's dot and name, and Mark paid and Mark unpaid
    OrganizationBills.tsx         the Bills panel on an organization's page (BL19)
    MoneySection.tsx              the suppliers' side of the dashboard's Money section (BL20)
    charts/                       DueTimeline and SpendingChart
    pages/                        Bills and Bill
  quotes/                         quotes, which imports only crm/queries.ts, crm/deals.ts, products/queries.ts and
                                  company/
    queries.ts                    the quotes' types, reads and saves
    status.tsx                    the statuses, a sent quote's expiry from today, their chips, the figures above
                                  the Quotes table, and whether a quote can be accepted
    QuoteDocument.tsx             the quote document, as the preview draws it
    QuoteForm.tsx                 a draft's form and its lines
    panels.tsx                    the Quotes panels on a deal's and an organization's page
    pages/                        Quotes and Quote
  invoices/                       invoices and payments, which import crm/ and products/ only for their types and reads
    queries.ts                    the invoices' types, reads and saves
    StatusChip.tsx                the chip for what an invoice shows as
    InvoiceForm.tsx               a draft's form: the deal, Bill to, the lines and their sums
    draft.ts                      the form's values and checks, its sums as typed, and what a save and a preview send
    Paper.tsx                     draws the pages the backend lays out, for every preview
    usePreview.ts                 asks for a preview once the typing pauses, and keeps the last pages meanwhile (IN20)
    PaymentDialog.tsx             the Record payment dialog
    panels.tsx                    the Invoices panels on a deal's and an organization's page
    MoneySection.tsx              the customers' side of the dashboard's Money section (IN29)
    charts/                       LateColumns and PaymentsChart
    SamplePreview.tsx             the sample invoice on the Company settings page
    pages/                        Invoices and Invoice, the second showing a draft's form or an issued invoice
    test-utils.tsx                what the invoices' unit tests share: made-up settings, deals, products and invoices
  cash-flow/                      the cash flow panel, which imports no other area
    queries.ts                    the reply's type and its read
    scale.ts                      the chart's arithmetic: its money axis, below zero included, and today's place in
                                  its month
    CashFlow.tsx                  the panel: its figures, the tick box, its legend and its empty states
    CashFlowChart.tsx             the bars, the balance line, the forecast, the band and the buttons for the months
    ExpectedDialog.tsx            what's expected in a month (CF16)
    test-flow.ts                  the replies its unit tests share
frontend/dist/                    the built frontend, from npm start and Render, git-ignored
e2e/
data/                             the local copy's database and what it needs to sign its own tokens, created on first
                                  run and git-ignored
```

### Layout rules

Accountable will grow from a sales CRM into a Business OS, including ERP, so the layout leaves room for the next business area and adds nothing else. `backend/tests/test_layout.py` and `frontend/src/layout.test.ts` enforce the rules a test can check.

- **Each business area has a folder of its own, on both sides.** `crm/` holds everything specific to the sales CRM, and `products/` the price list. A later area gets a folder beside them with its own tables, routes and pages. Bills, quotes and invoices are three, in `bills/`, `quotes/` and `invoices/` on both sides. Cash flow is the fourth, in `cash_flow/` on the backend, where a Python package can't have a hyphen, and `cash-flow/` on the frontend. What areas share comes from the top level.
- **Imports between areas go one way.** `crm/`, `products/` and `company/` are the first areas, and import no other area but `company/`, so `crm/` never imports `products/`, and neither ever imports a later area. A later area builds on them, and may import only these of theirs: on the backend, `crm/tables.py` and `products/tables.py`, for foreign keys and reads, and `crm/rules.py`, so a deal changes stage the one way however it's asked for, such as when a quote is accepted; on the frontend, `crm/queries.ts` and `products/queries.ts`, for their types and reads, and `crm/deals.ts`, such as which stages are open. Any area may import `company/`. Later areas never import each other, with one exception: `cash_flow/` is worked out from what bills and invoices record, so on the backend it may import `bills/tables.py` and `invoices/tables.py` too, for reads alone. It never writes, and no area ever imports it, so imports still go one way. On the frontend it needs no exception, because its own reply holds everything it draws. `bills/` imports `crm/tables.py`, for a bill's supplier, and `crm/queries.ts`, for the list of organizations and an organization's type, and nothing else of another area's, `company/` included. Its sample data adds the supplier organizations its sample bills need to the CRM's `organizations` table, the one place a later area writes to a first area's table, so the CRM's own sample data never names a supplier.
- **A later area shows its records on the CRM's pages through `App.tsx`,** never by changing the CRM's queries or replies. A deal's quotes come from the quotes area's own route, such as `/api/quotes?deal_id=7`, in a panel the quotes area gives `App.tsx`, which hands it to the deal's page (R7). The dashboard takes what areas add the same way (H10): each gives the name of a section and its own part of it, and the dashboard puts parts with one name under one heading, one that takes the full width on a row of its own and the rest side by side, so several areas can share a section and still never import each other. What makes the two sides of Money match is in `components/`, which both may import. So an organization's bills come from `/api/bills?organization_id=7` in the Bills panel, and the Money section's three parts from `/api/cash-flow`, `/api/invoices/money` and `/api/bills/summary`. The Company settings page takes its sample invoice the same way, because `company/` imports no other area (B21). Invoices uses all three: its panels on a deal's and an organization's page, its part of the Money section, and its preview in the Documents panel. What a later area needs of the CRM's that it may not import reaches it through `App.tsx` too: the bill form's supplier picker offers to add an organization (F3) with the CRM's own organization form, which `App.tsx` hands to the Bills pages and panel. Every area's routes start with words of their own after `/api`, which `backend/tests/test_layout.py` checks, so `main.py` can give a field error the right area's messages.
- **A later area's record can hold a deal or an organization** (D4). The area says which of its columns hold one, as a `Hold`, and `main.py` hands every area's holds to the CRM's delete routes through the app, so the CRM never names the area. There are three holds: a bill's supplier, a quote's deal and an invoice's deal.
- **`company/` holds the company settings, on both sides.** It's an area beside `crm/` and `products/`, called `company/` because the backend's `settings.py` already decides which copy runs. It imports only the top level, and never another area. It isn't at the top level because not every area needs it: the CRM and products don't. It's the one area every other can import: later areas that need the company's details, such as quotes and invoices, can import it. `company/documents.py` gives them the settings as saved and each document's next number, `company/lines.py` and `company/lines.ts` the rules both have for their lines, and `company/tax.py` and `company/tax.ts` the sums on them. What only one of them has stays in its own area, such as which words a line can hold, and what each form's line looks like. The look of the company's documents is a company setting too, so the design, the accent color and the logo are kept, checked and saved in `company/`, where any later area can read them, and so is the code that draws with them, `company/layout.py` and `company/pdf.py`. The sample company is in `company/sample_data.py`, and the function that fills a new database fills it too.
- **The paper is laid out once, in the backend.** `company/layout.py` decides where everything on a quote or an invoice goes. It knows neither by name: `quotes/paper.py` and `invoices/paper.py` each give it a document that says what goes on theirs. `company/pdf.py` and, for an invoice, the frontend's `invoices/Paper.tsx` each only draw what it decided. Neither has a design of its own, so there's one copy of each design to keep, and an invoice's preview can't differ from its PDF ([IN20](invoices.md#the-paper)). A quote's preview is drawn by `quotes/QuoteDocument.tsx`, in a design of its own, so it doesn't show the look its PDF has ([QT27](quotes.md#the-pdf)).
- **The top level holds only what every area needs.** Signing in and people are needed by every area, so `auth.py` and `users.py` sit there, and `users.py` holds the made-up teammates that any area's sample records are put down to. `sample.py` gives every area's sample data the same times of day and the same rule for which teammate added and last changed each record. `who.py` gives every area's record tables the same four columns, `created_at`, `updated_at`, `created_by` and `updated_by`, and what saves and replies do with them. `api.py` has the base request model and its checks, the field types such as names, emails, websites, ids, dollars and cents, the longest a line and notes can be, and the errors shown beside a field. Each area keeps the messages for its own fields, and `main.py` hands the error handler the messages of the area whose route a request reached, from the words the route starts with. Two areas can each have a field of one name with different rules: the CRM's activities need a description, and a product's is optional. The top bar's search spans every area, so `search.py` sits at the top level too: it runs the one query and puts the results in order, and each area's own `search.py` says what to look for in its tables. `holds.py` lets any area's records hold a deal or an organization (D4), and `months.py` gives every area's charts by month the same 12 months, and the forecast the months after them. An area can import any of these, but they never import an area, so `main.py` passes `db.py` the function that fills a new database, passes `search.py` each area's kinds and puts each area's holds on the app. `main.py` keeps one list of areas, each with its routers, its fields' messages, its search kinds and its holds, so a later area joins with one entry. Only `main.py`, `cli.py` and the migrations name an area's folder.
- **One database setup.** All tables share one `metadata` and one migration history, and anything specific to SQLite or Postgres stays in `db.py` and the migrations. There's no raw SQL, check constraints included, apart from turning on row-level security in the migrations, which SQLAlchemy can't say.
- **A router file holds its routes and their queries.** The dashboard's figures and funnel live in its router. `products/`, `company/` and `quotes/` each have one router, so it's `router.py` in their folder, with no folder around it. In `crm/`, a module outside `routers/` exists only because several files use it, as `quotes/document.py` does, which the router and `quotes/paper.py` both use, and each area's `search.py` exists because the top-level `search.py` needs it.
- **`components/` and `lib/` hold only what any area could use.** Anything that knows about deals or contacts goes in `crm/`, and anything that knows about products in `products/`. The search box is in `components/` and knows nothing about records: each area's `searchGroups.tsx` says what its results look like, and `App.tsx` hands them to the box and the box to the shell. `App.tsx` also gives the shell its sections, and the CRM's pages the panels and sections later areas add. What any area's chart needs, such as its tooltip and the axes' text, is in `components/charts/`, and the CRM's charts and their geometry stay in `crm/charts/`. A record page's layout, who added and last changed a record, the hooks that save and delete records, the checks on a form's fields and a save's errors shown beside them are in `components/` and `lib/`, so `products/` and any later area's pages and forms use the same ones. A table's rows and a record page's header can each take a button of the area's own before Edit and Delete, such as a bill's Mark paid, without knowing what it does. Among the top-level files, `components/` and `lib/`, only `App.tsx` names an area's folder, `company/` included, which it names for the Company settings route. The menu opens the page by its address, so `components/` doesn't name `company/`.
- **Only `lib/api.ts` talks to the backend,** so every reply gets the same error handling, **and only `lib/session.ts` talks to Supabase.** **Messages go through `lib/notify.ts`,** so each stays with its session (U5). ESLint refuses `toast` from Sonner anywhere else but the tests.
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
| Dialogs and the menu | Radix UI |
| Searchable pickers | `cmdk` with Radix Popover, because Radix has no combobox |
| Styling | Tailwind CSS 4, with the brand as theme tokens |
| Forms | React Hook Form 7, Zod 4, `@hookform/resolvers` to connect them |
| Dates | date-fns |
| Messages | Sonner 2 |
| Icons | The design reference's own icons in `components/Icon.tsx`, and lucide-react for any it doesn't show |
| Fonts | `@fontsource-variable/instrument-sans`, `@fontsource/instrument-serif`, `@fontsource-variable/jetbrains-mono` (OFL-1.1, the font files ship in the packages) |
| Running both servers | concurrently |
| Signing in, in the browser | `@supabase/supabase-js` 2, in the shared app only |
| Backend | FastAPI, Uvicorn, SQLAlchemy Core, Alembic, Pydantic |
| Postgres | psycopg 3, SQLAlchemy's driver for it |
| Checking tokens | PyJWT, with `cryptography` for Supabase's signing keys |
| A quote's and an invoice's PDF, and checking an uploaded logo | ReportLab 5, with Pillow, which it needs for pictures |
| Frontend tools | `typescript`, `@vitejs/plugin-react`, `@tailwindcss/vite` |
| Test tools | Vitest, `@vitest/coverage-v8`, `@testing-library/react`, `@testing-library/dom`, `@testing-library/user-event`, `jsdom`, `pytest`, `pytest-cov`, `httpx`, `pypdf`, `@playwright/test` |
| Code checks | Prettier, ESLint 9 with `typescript-eslint`, `eslint-plugin-react-hooks` and `eslint-plugin-jsx-a11y`, ruff, ty, gitleaks, lefthook for the git hook, GitHub Actions for CI |

- **Fonts:** the brand skill says Google Fonts. The npm packages hold the same fonts, so they look the same and work offline (C2).
- **Drag and drop:** `@dnd-kit/core` was last released in December 2024, though it's still by far the most used, at about 40 million downloads a week. Its successor, `@dnd-kit/react`, is active but was still at 0.5.3 when checked. Accountable uses the stable package, whose React range covers React 19.
- **Two TypeScripts:** the type check uses TypeScript 7, from `frontend/`. `typescript-eslint` can't read TypeScript 7 yet, because it has no JavaScript API, so the root has TypeScript 6.0 for ESLint alone. When `typescript-eslint` supports 7, the root one goes.
- **ESLint 9:** `eslint-plugin-jsx-a11y` doesn't support ESLint 10 yet.
- **Migrations:** Alembic is here because people have real data in the database, and later features will change the tables. Without migrations, the only way to pick up a new column would be a reset that wipes that data. Migrations run by themselves when the backend starts, on both databases.
- **Sign-in and Postgres:** these three came with sign-in. `@supabase/supabase-js` is Supabase's own client, and handles signing in, keeping the session and renewing the token, which would otherwise be hand-written against Supabase Auth's API. psycopg is what SQLAlchemy needs to reach Postgres at all. PyJWT checks token signatures against Supabase's public keys, which isn't something to hand-roll.
- **Fonts in the shared app:** the same Fontsource files are built into `frontend/dist`, so the shared app loads nothing from outside its own address but Supabase.
- **A quote's and an invoice's PDF:** ReportLab draws both. Its canvas puts text, fills and pictures at exact places and measures text with the fonts' own figures, which is what drawing the preview and the PDF from one layout needs (IN20). Its drawing calls take plain text and read no markup (QT28, IN24). It's long established, BSD-licensed and pure Python, and the one compiled package it needs, Pillow, comes as a ready-made wheel for Render's Linux, so both install with uv and need no system packages: on 2026-12-30 uv resolved `reportlab` 5.2.0 for Linux with `pillow` 13.0.0 and `charset-normalizer`, and nothing else. Pillow also reads an uploaded logo, to check that it really is a PNG or a JPEG (B20), so that check adds no library of its own. These are the invoices change's only new dependencies, and its plan makes the case for them. Turning the preview's HTML into a PDF wasn't an option: the libraries that do that well need system packages or a browser, which Render's native runtime doesn't have. Quotes and invoices were built at the same time, each with the library its plan chose. Quotes used fpdf2 until 2026-12-31, when they moved to ReportLab and the invoices' designs, and fpdf2 and its fontTools went. `pypdf` is for the tests alone: it reads a PDF back, so the backend tests can check what's on it.
- **Fonts for the PDFs:** the Fontsource packages hold web fonts, which the PDF library can't read, so the same three typefaces are also in `backend/accountable/company/fonts/` as TrueType files: Instrument Sans in regular and semibold, Instrument Serif in regular, and JetBrains Mono in regular and medium. Their license, the SIL Open Font License, allows that, and sits beside them. They're files in the repo, not a dependency.
