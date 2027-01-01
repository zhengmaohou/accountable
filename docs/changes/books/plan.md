# Plan: the books

This plan turns the books intent, and the spec already updated on this branch, into build work: which files change, in what order, what could go wrong and how we'll know it works. Ids such as J5 and J10 are the spec's requirements. The intent wins over the spec, and the spec wins over this plan. If the build shows the spec is wrong, fix the spec in the same change and say so in `docs/STATUS.md`.

The plan ends with the build. ui-check, the review and `docs/IMPROVE.md` come after it, and so do the end-to-end and speed tests, which the lead runs on their own computer. The build runs `npm run check:quick`, never `npm run check`.

There's no new dependency. The entries are two more tables through SQLAlchemy Core, the pages are React Router routes, and the Accounting icon is lucide-react's.

## Files that change

### What the parts agree on

**Posting, in `backend/accountable/books.py`**

- The chart of accounts as constants: each account's key, name and kind, in J2's order.
- An entry to post is a plain value: `kind`, `record_id`, `invoice_id` or none, `event`, `entry_date`, `label`, its lines, who and when. A line is an account with a debit or a credit.
- `post(conn, entries)` takes many at once and inserts them in bulk. It leaves out zero lines, skips an entry with none left, and raises on one that doesn't balance.
- `reverse(conn, kind, record_id, event, user, now)` reverses the entry in force for that record, and does nothing if there's none.
- Each area's `books.py` only builds entries from its records, and decides what changed. Routes and sample data both use it, so a sample entry is the same as one made in the app.
- A change is found by building the entry from the record before and after, and comparing the date and lines, never the label. So a supplier or bill number edit posts nothing (J5), with no list of fields to keep up.

**API, between the backend and its readers** (`backend.md` has the routes)

- `GET /accounting/balances?on=` gives `{on, accounts: [{account, name, kind, balance_cents}]}`.
- `GET /accounting/months?from=&to=` gives `{months: [{month, accounts: [{account, debit_cents, credit_cents, balance_cents}]}]}`, with every account in every month.
- `GET /accounting/entries?account=&from=&to=` gives `{entries: [{id, entry_date, kind, event, label, lines: [{account, debit_cents, credit_cents}], reverses_id, reversed_by_id, record: {type, id}, created_by, created_at}]}`. `type` is `invoice`, `bill` or `settings`, and `id` is null for `settings`.
- Sums and balances are `api.CentsSum`. A line's amounts are numbers.

The frontend's pages call none of these until the reports are built (J15).

### Backend: new files

| File | What it holds |
|---|---|
| `backend/accountable/books.py` | The chart, `journal_entries` and `journal_lines` with their constraints and indexes, `post` and `reverse`, as above. It imports no area |
| `backend/accountable/invoices/books.py` | The entries for an issued invoice and a payment, with their labels |
| `backend/accountable/bills/books.py` | The entries for a bill and its payment, and `repost`, which reverses and posts only what changed (J5) |
| `backend/accountable/company/books.py` | The opening balance's entry, the other way round below zero, and reposting it |
| `backend/accountable/accounting/__init__.py` | Empty |
| `backend/accountable/accounting/router.py` | The three reads. Balances and months come from one grouped query by account and date, folded in Python. The Cash rule (J10) is in one function that balances, month ends and the entries behind a balance all use. Entries take two reads, and the lines' read filters by a subquery, never by a list of thousands of ids |
| `backend/accountable/accounting/schemas.py` | The reply models and `FIELD_MESSAGES` for `on`, `from`, `to` and `account` |
| `backend/accountable/migrations/versions/0012_books.py` | The two tables, indexes, checks and row-level security, then the entries for the records already there (J8). They're written as `INSERT ... SELECT` through SQLAlchemy Core, which also works in Alembic's offline mode, where no row can be read back, and takes a few statements however many records there are. It imports nothing from the app's posting code. Downgrade drops the tables |

### Backend: existing files

| File | Change |
|---|---|
| `backend/accountable/main.py` | The accounting area, with its router and messages |
| `backend/accountable/migrations/env.py` | Imports `books`, so autogenerate sees its tables |
| `backend/accountable/cli.py` | Imports `books`, so the wipe reaches its tables. `empty` posts the opening balance's entry again, in the same transaction |
| `backend/accountable/invoices/routers/invoices.py` | Issuing and voiding post, as the last step inside their transaction. Deleting a draft posts nothing |
| `backend/accountable/invoices/routers/payments.py` | Recording posts, with the new payment's id. Deleting reverses, and takes `CurrentUser` and `api.Now` |
| `backend/accountable/bills/router.py` | Adding, editing and deleting post through `bills/books.py`. Delete takes `CurrentUser` and `api.Now` |
| `backend/accountable/company/router.py` | A save that changes the opening balance's amount or date reposts it |
| `backend/accountable/invoices/sample_data.py` | Posts each issue, void and payment, in one bulk `post` |
| `backend/accountable/bills/sample_data.py` | Takes the ids back from its bulk insert and posts each bill and payment, in one `post` |
| `backend/accountable/company/sample_data.py` | Posts the opening balance, put down to Dana Whitfield |
| `backend/accountable/company/logo.py` | Only if Phase 0 finds the slow refusal is in the app's code rather than the test |

### Frontend

| File | Change |
|---|---|
| `frontend/src/accounting/pages/Accounting.tsx` (new) | The shared layout: the "Accounting" title, the four links, and a panel with the report's name and J15's sentence. The tab's title names the page |
| `frontend/src/accounting/pages/Accounting.test.tsx` (new) | Under Proof |
| `frontend/src/App.tsx` | The tenth section with lucide-react's `BookOpen`, the four routes, and `/accounting` redirecting to the first. The section's link is current on all four |
| `frontend/src/components/Shell.tsx` | The breakpoint moves to 1680px. Below it, 6px beside each link and 16px gaps. Its comment says ten |
| `frontend/src/components/Search.tsx` | The box is 160px below 1680px and 180px from there |

### Docs

| File | Change |
|---|---|
| `docs/spec.md`, `docs/specs/*.md` | Already updated on this branch. The build adds whatever else it settles |
| `docs/STATUS.md` | The books added to what's done. The SQL under Clear the sample data adds `journal_lines` and `journal_entries` to its `truncate`, and its words say the books are cleared. A note to deploy while nobody is using the shared app (Risks). That the end-to-end and speed tests weren't run in the build |

### Tests: existing files

These state something this change alters, found by searching every test:

| File | Change |
|---|---|
| `backend/tests/test_layout.py` | `AREAS` gains `accounting` |
| `backend/tests/test_every_route.py` | `test_the_routes_were_found` names the three routes, and `QUERY_TEXT` gains their query parameters |
| `backend/tests/test_migrations.py` | The tables match `books.py`, `env.py` imports it, Postgres gets `bigint` cents and row-level security on both tables, and the upgrade from `0011` under Proof |
| `backend/tests/test_cli.py` | The wiped tables include the two new ones, and `cli.py` imports `books` |
| `backend/tests/limits_data.py` | A separate `post_books` step that gives the filled records their entries. Run on its own for the stress tests, it does both |
| `backend/tests/test_limits.py` | The three reads join the 200ms reads, on a copy with the books posted. The fill is split (Phase 0) |
| `frontend/src/App.test.tsx` | Nine links become ten in five places, the list of sections gains Accounting, and the four pages' routes |
| `frontend/src/layout.test.ts` | `accounting/` imports no area. It has no `queries.ts`, so the list of areas doesn't find it |
| `e2e/start.spec.ts`, `e2e/menu.spec.ts`, `e2e/settings.spec.ts` | Ten links, and Accounting in the list of names and the Tab loop |
| `e2e/quality.spec.ts` | Icons from 1680px and hidden at 1679 and below, ten links on one line at 1280, the four pages in `SECTIONS`, and one more Tab in each walk that passes the top bar |
| `backend/tests/test_logo.py`, `frontend/src/components/DataTable.test.tsx`, `frontend/src/quotes/QuoteForm.test.tsx` | Slow before this change, by `docs/STATUS.md` (Phase 0) |

New test files are under Proof.

## Order of work

Each phase ends with `npm run check:quick` passing and no unit test in its list of tests that took a second or more. Each new test is seen to fail on a broken copy of the code it covers, then the copy is put back.

### Phase 0: every unit test under a second

Run `npm run check:quick` before changing anything, and note every slow test it names. This computer is slower than the one `docs/STATUS.md` timed, so expect more than the four known: the WEBP refusal, the limits' setup, the table's paging and the quote form's 101st line. For each, find where the time goes before changing it. A faster test checks what it checked before. The one-second line, the timeout and the way time is measured stay as they are.

The limits' setup is charged to the first test that uses the database. Split the fill into stages, each a fixture built on the one before and first used by a test that counts what that stage added.

### Phase 1: the books and posting

1. `books.py`, migration `0012` with the tables only, and `env.py` and `cli.py` importing it.
2. Each area's `books.py`, then the routes, each posting inside its own transaction.
3. The three sample fills and `empty`.
4. `test_books.py`, reading the tables directly.

### Phase 2: reading the books, and the checks

1. `accounting/` and its entry in `main.py`.
2. `test_accounting.py`.
3. `test_books_checks.py`, which no later change may edit, so write it to last: it makes changes and reads results only through the API and `cli.fill_sample`, never the tables, and it never counts entries or lists the accounts. A later account or event can then be added without touching it. It says at its top that later changes don't edit it.

### Phase 3: the records already there

The entries in `0012`, and their upgrade test. The test builds a database at `0011` with every kind of record, upgrades it, and compares its entries with what the app's own posting gives for the same records, so the migration's queries and the areas' `books.py` can't drift apart unnoticed.

### Phase 4: the frontend

The pages, the routes, the top bar and the search box, then their unit tests.

### Phase 5: limits, end to end, and finish

1. `post_books` and the speed checks on the reads, timing the entries read with no filter too.
2. Write `e2e/accounting.spec.ts` and the changes to the other specs. The build doesn't run them.
3. On a temporary database, start the app, sign in and read the three routes. Open the four pages if a browser is to hand. Stop the app and check its ports are free.
4. `docs/STATUS.md`, any spec fixes, and a last `npm run check:quick`.

## Risks

- **A record without its entry.** A write path that forgets to post breaks J13 for good, since entries can't be edited. The paths are the routes, the three sample fills, `empty` and the migration. `test_books.py` covers each, and the checks run after every kind of change.
- **The migration on the team's data.** It runs once, by itself, and a wrong entry stays. It runs in the migrations' one transaction, and Phase 3 compares it with the app's posting. No test runs it on a real Postgres, so the owner's `npm start` against an empty Supabase database proves only that it runs there, not what it posts from real rows. Labels are joined text, which the two databases could treat differently with a blank part, so no part may be blank.
- **Writes during a deploy.** Render keeps the old version serving while the new one starts and migrates. A record saved in that gap gets no entry, and going back to the old version would do the same for everything saved after. Nothing in this change closes the gap, so deploy when nobody is using the app.
- **The owner's local database.** A branch's migrations upgrade whatever database the app starts on, and nothing takes them back. The build uses temporary databases only.
- **The Cash rule.** It's the one place a balance isn't the plain sum of its lines. Reversals dated before the opening balance's date, a moved or removed opening balance and a balance on the day before all go through one function, and each has a test.
- **Slow tests.** Posting adds inserts to every sample fill, which many tests run. `post` inserts in bulk. The one-second rule is checked at every phase, on a computer slower than the developer's, though CI's is slower still.
- **The top bar at 1280px.** The fit is worked out from font widths, with about 18px to spare, and only `quality.spec.ts` measures it, which the build doesn't run. If it fails for the lead, narrow the search box further before touching the type.
- **The entries read at the limits.** With no filter it returns several thousand entries. Nothing shows them yet. If it passes 200ms, say so in `docs/STATUS.md`. The journal page's change is the place to page it.
- **A test file nobody may edit.** A fault found later in `test_books_checks.py` couldn't be fixed without the owner's say. The review of this branch is the last free chance, so ask it to read that file closely.

## Proof

Success criteria, and what shows each:

| Criterion | Shown by |
|---|---|
| 1. `npm run check` passes | `npm run check:quick` in the build, and the lead's `npm run check` |
| 2. Exactly the entries, and reversals cancel | `test_books.py`, the upgrade test |
| 3. Receivable, Payable and the books agree | `test_books_checks.py` |
| 4. The books' Cash today is the dashboard's | `test_accounting.py`, `e2e/accounting.spec.ts` |
| 5. The section and its four pages | `Accounting.test.tsx`, `App.test.tsx`, `e2e/accounting.spec.ts` |

### Unit tests: backend (pytest)

**`test_books_checks.py` (new).** Every entry balances, all debits equal all credits, Receivable equals the sum of what `GET /invoices` says is owed, and Payable the total of `GET /bills`' unpaid bills, both from the balances on Dec 31, 9999. Checked on the sample data, on an emptied copy, and after each of: issue, void, payment, payment deleted, bill added (unpaid, paid, dated in the future), bill changed, marked paid, marked unpaid and paid again, bill deleted (unpaid and paid), and the opening balance set, changed and removed.

**`test_books.py` (new).**

- Each event in J3: accounts, amounts, date, kind, event, label and who.
- Each change in J5: the reversal has the same date and the lines swapped, and the new entry is right. A changed category moves the expense. A paid bill's new amount reposts both entries.
- What posts nothing: notes, bill number, supplier, a save that alters nothing, other company settings, a draft, a quote accepted.
- A zero-tax invoice has no tax line, a zero bill and a zero opening balance post nothing, a bill changed to and from zero, and an overdrawn opening balance is the other way round.
- `post` refuses an entry that doesn't balance. A posting made to fail leaves the record unchanged, and a refused save leaves no entry. No entry is reversed twice.
- The sample data's entries match its records one for one, and after `empty` there's one entry, for the opening balance, or none without one.

**`test_accounting.py` (new).**

- Balances on a date, the day either side of an entry, and one on the other side of its account, such as overdrawn Cash.
- Month totals across the turn of a year, months with nothing, the default 12, and 121 months or `to` before `from` refused.
- J10: Cash and Owner's equity the day before the opening balance's date, on it and after, with no opening balance, a zero one, and one moved earlier and later. The books balance in each.
- Cash today equals `GET /cash-flow`'s on the sample data, seeded for Jan 1, 2027, when a bill is paid before the opening balance's date, and for an ordinary day.
- The entries behind a balance and behind a month add up to the figure.
- Each entry's record link, a deleted payment's and a deleted bill's included.
- Sums past 2^53 cents as exact digits, and each bad date, month and account a 422.

**The upgrade (`test_migrations.py`).** From `0011` with drafts, issued, paid and void invoices, payments, unpaid and paid bills, a record naming nobody and an opening balance, including an overdrawn one: the entries match the app's own posting, and J13 holds. From an empty database, none.

**Speed (`test_limits.py`).** Balances, the last 12 months' totals and one month's entries in under 200ms at Q1's limits.

### Unit tests: frontend (Vitest)

- `Accounting.test.tsx` (new): each page's title, sentence and tab title, the four links in order with the current one marked, and no read from the backend.
- `App.test.tsx`: ten sections in order, `/accounting` opening Profit and loss, Accounting marked current on all four pages, and each address opening after signing in.
- `layout.test.ts`: `accounting/` imports no area.

### End-to-end tests (Playwright Test)

**`e2e/accounting.spec.ts` (new).**

- The top bar's Accounting opens Profit and loss. Each of the four links shows its page and sentence, a refresh keeps it, and the keyboard reaches the links with a focus ring.
- The pages take their color tokens in light and dark mode.
- On a fresh copy, the balance of Cash from the API equals Cash today as the dashboard shows it, and again after recording a payment and marking a bill paid on screen.
- An invoice issued and then voided on screen leaves Receivable where it started, with both entries linking to it.

**Existing specs.** The changes under Tests: existing files, with the top bar's widths in `quality.spec.ts`. `stress.spec.ts` runs unchanged on the limits' data, which now has its books.
