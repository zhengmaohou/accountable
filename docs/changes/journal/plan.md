# Plan: the journal

The behavior is in [journal.md](../../specs/journal.md) (X1 to X16), with the data and API in [backend.md](../../specs/backend.md). This plan was written against the books as they are on `origin/week2day4-books`, which this branch doesn't have yet.

## Files that change

**Backend**

| File | Change |
|---|---|
| `books/tables.py` | The `book_documents` table (link unique, number, party, organization_id), added to the tables empty wipes. Not to `RECORDS`, so seed and empty's question counts entries only |
| `books/post.py` | `name_document(conn, link, number, party, organization_id, now)`, which inserts or updates a record's row, `rename_supplier(conn, organization_id, name, now)`, and `freeze_document(conn, link, now)`, which blanks a deleted bill's `organization_id` so no later rename reaches it. Areas write through `post` alone, as the layout test requires |
| `migrations/versions/0013_book_documents.py` | New. Makes the table, turns on row-level security, and fills it from issued and void invoices and from bills joined to organizations, with bulk inserts |
| `books/journal.py` | New. The description as a SQL expression (X4), the filter conditions and the ledger's queries |
| `books/router.py` | `GET /books/entries` takes `q`, `invoice_id`, `bill_id`, gives `description` and `number`, and orders by date, then id, both descending. New `GET /books/ledger` |
| `books/schemas.py` | The new reply models, parameters and messages |
| `search.py` | `_holding` becomes `holding`, so the journal's search matches as the top bar's does (K2) |
| `invoices/routers/invoices.py` | Issuing names the document: the number, and the first line of Bill to |
| `bills/router.py` | Adding names the document, and so does a save that changes the number or supplier. Deleting freezes it |
| `crm/routers/organizations.py` | A changed name calls `post.rename_supplier` in the same transaction |
| `invoices/sample_data.py`, `bills/sample_data.py` | Name each record they post |

**Frontend**

| File | Change |
|---|---|
| `books/queries.ts` | New. Types, the entries and ledger infinite queries, a record's entries, the accounts for the filter. When a later page's total differs from the first's, the infinite queries read every loaded page again and leave out rows already shown, and a record's entries are read again from the first page (X15). Keys start `books`, and reads that depend on today are keyed by it |
| `books/EntryRows.tsx` | New. An entry's lines, totals and chips, with account links (X1 to X3) |
| `books/AccountingPanel.tsx` | New. Takes `{ invoiceId }` or `{ billId }`, reads every page, shows oldest first (X6 to X9) |
| `books/LoadMore.tsx` | New. `IntersectionObserver`, the button and the count (X15) |
| `books/BalanceChart.tsx` | New. The ledger's columns and its screen reader table (X14) |
| `books/pages/Journal.tsx` | Replaces the placeholder: filters in the address with `useAddress` (X10, X16) |
| `books/pages/Ledger.tsx` | New (X11 to X13) |
| `App.tsx` | The ledger route, and the panel handed to the invoice and bill pages |
| `invoices/pages/Invoice.tsx` | A `panel` prop, shown in the left column of both the draft and the issued page |
| `bills/pages/Bill.tsx` | A `panel` prop, shown under Notes |
| `test-setup.ts` | An `IntersectionObserver` stand-in, which jsdom lacks |

No new dependencies. `LoadMore` uses the browser's own observer, and the chart uses Recharts with `components/charts/`.

**Existing tests that change**

| File | Why |
|---|---|
| `backend/tests/test_books_reads.py` | One date's entries now come latest first |
| `backend/tests/test_every_route.py` | The ledger joins the reads, with a sample `account`, and `q` and `account` join the text parameters |
| `backend/tests/test_migrations.py` | 0013, and any check of the head or the table list |
| `backend/tests/limits_data.py`, `test_limits.py` | Documents for the filled records, and timings for a searched page and a ledger |
| `frontend/src/books/AccountingPage.test.tsx`, `frontend/src/App.test.tsx` | The Journal is no longer a placeholder that reads nothing. Invoice and bill pages now read entries |
| `frontend/src/layout.test.ts` | Its comment says the books have no queries |
| `e2e/accounting.spec.ts` | Same, for the Journal's title and words |
| `e2e/stress.spec.ts` | The Journal and a ledger open in under a second |
| `e2e/failures.spec.ts`, `e2e/problem.spec.ts` | Only if a failed read on an invoice or bill page now finds a second Try again |

`backend/tests/test_books_checks.py` doesn't change.

**Docs:** `docs/STATUS.md` (what's done, and `book_documents` in C11's clearing steps), `docs/specs/books.md` (J12's order, J15 and J16 without the Journal placeholder, links to journal.md), and `docs/specs/testing.md` if the tests land differently.

## Order of work

0. **Check the books are here.** `backend/accountable/books/` and migration `0012` must exist on this branch, with `main` merged in. If they don't, stop: nothing below can be built, and this change doesn't write its own books. Once they are, settle any spec conflicts by keeping both sides, and run `npm run check:quick` to start from green.
1. `book_documents`, `post.name_document`, `post.rename_supplier`, `post.freeze_document` and migration 0013, with their migration tests.
2. The saves and sample data that name documents, with tests for each.
3. `journal.py`, the entries parameters and order, and the ledger route, with `test_journal.py` and the changed backend tests.
4. `queries.ts`, `EntryRows`, then the panel and its place on the two pages, with tests.
5. `LoadMore` and the Journal page, with tests.
6. The chart and the ledger page, with tests.
7. `limits_data.py` and the timing tests.
8. `e2e/journal.spec.ts` and the changed end-to-end tests.
9. The docs, then `npm run check:quick` until it passes. The end-to-end and speed tests are left for the lead's computer, as CI leaves them out.

## Risks

- **The books aren't merged.** This is the blocker in step 0. The books may also differ by the time they land, so check the names used here against them first.
- **Merge conflicts in the spec**, where both changes edit `spec.md` and the area files.
- **A save that forgets to name its document** shows an entry with no number, and search misses it. A test takes every kind of save, and the sample data, and finds a row for every entry's link except `/settings`.
- **The books' own test that no function updates or deletes a `journal_` row.** The new table is updated, so its name mustn't start `journal_`. That's why it's `book_documents`. It holds no money, and entries still never change.
- **SQLite and Postgres differ** on joining text, `CASE` and window functions. Use SQLAlchemy Core only, with no raw SQL. The tests run on SQLite alone, so the owner's run against Supabase is the first proof on Postgres.
- **Speed at the limits.** Searching a composed description reads every entry, and a running balance sums every line of an account, Cash's being the longest. The limits tests measure both. If one is over 200ms, narrow the query before adding an index.
- **Unit tests under a second.** Build small datasets through the API, never the sample data, in `test_journal.py` and the frontend's page tests. Migration tests are the ones likely to be slow, so check their durations.
- **Paging while entries arrive.** Offsets shift if something is posted between pages. This browser's own saves invalidate all reads, but a teammate's don't. Entries are only ever added, so a changed total gives it away: the loaded pages are read again, and until then repeated rows are left out (X15).
- **Reading every page for a panel** is a loop over 500 at a time. It ends when the count reaches the total, and starts again if the total changes on the way.
- **The migration on the owner's database** upgrades it for good. Run the app on a temporary database while building.

## Proof

### Unit tests

**Backend, `backend/tests/test_journal.py`**

- Each event's description and document number, the opening balance's with none (X4).
- A bill's description after its number changes, its supplier changes and its supplier is renamed, after it's deleted, and after its supplier is renamed once it's deleted, which changes nothing. A save that changes none of those leaves its row alone.
- An issued invoice's party stays as issued after its organization is renamed.
- `invoice_id` gives the invoice's entries and its payments', a deleted payment and its reversal included, and no other invoice's. `bill_id` gives the bill's and its paid entries. A draft and an unknown id give none.
- Search by number and by name, in any capitals, with `%` taken as itself, alone and with account and date, over more than one page.
- Newest first, and on one date the latest posted first.
- The ledger: balance today equal to `GET /books/balances` for every account; running balances across pages, on a debit and a credit account and below zero; lines after today above the balance and left out of the months; 12 months, this one at today's balance; an account with no lines.
- Refused: a ledger with no account or an unknown one, a bad limit, offset or id, and a `q` over 100 characters. Both reads write nothing and take the same number of queries however many entries there are.
- On the sample data, every entry but the opening balance's has a number and a party, and each ledger's newest line up to today equals the account's balance.

**Backend, existing files**

- `test_migrations.py`: 0013 on a database at 0012 with invoices and bills fills one row each, none for drafts, and nothing on an empty one.
- `test_every_route.py`: the token and bad-input checks reach the ledger.
- `test_limits.py`: a page of entries, a searched page and the Cash ledger, each under 200ms.

**Frontend (Vitest), in `frontend/src/books/`**

- `EntryRows.test.tsx`: two columns, equal totals, both chips, account links.
- `AccountingPanel.test.tsx`: oldest first, both empty messages, more than one page, an entry added between two pages, a failed read with Try again.
- `LoadMore.test.tsx`: loads on scroll and by button, says the count, stops at the total.
- `Journal.test.tsx`: each filter goes to the address and the request, From after To says so and reads nothing new, both empty states, Clear filters, and an entry added between two pages, after which every entry shows once.
- `Ledger.test.tsx`: the title and balance, minus signs, "After today", the chart's table and its message for all zeros, an unknown account, and a line added between two pages, after which every line shows once with its new running balance.
- `Invoice.test.tsx` and `Bill.test.tsx`: the page shows the panel it's given.

### End-to-end tests, `e2e/journal.spec.ts`

- A fresh copy's Journal is full, with each entry's totals equal. An account name opens its ledger, whose last running balance equals the balance today, and an entry's description opens its record.
- Scrolling loads the next 50, and so does Load more from the keyboard.
- The account and date filters and a search by an invoice's number find exactly what the API says they should, and stay after going to a record and back.
- Recording a payment and then deleting it shows both entries and their chips in the invoice's panel without a refresh.
- Adding a bill and marking it paid fills the bill's panel.
- In light and dark mode, the ledger's chart takes its tokens and its tooltip shows a month's balance, the figures are in JetBrains Mono, and the console is clean.
