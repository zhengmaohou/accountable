# Plan: profit and loss

This turns the [intent](intent.md) and [profit-and-loss.md](../../specs/profit-and-loss.md) (Z1 to Z22) into build work. The intent wins over the spec, and the spec over this plan. The plan ends with the build.

**Before the build starts:** the books have to be on this branch. They're on `origin/week2day4-books`, not here. Merging them makes a commit, so it's the owner's step. If `backend/accountable/books/` isn't there, stop and say so. Don't build a second ledger, and don't add up invoices and bills.

No new dependencies: Recharts, Radix Dialog and TanStack Query do it all. No new tables and no migration.

## Files that change

This plan corrects one thing in the spec. It put profit and loss in a new `profitloss/` area, but the books' layout rules let another area import only `books/post`, and `backend/tests/test_layout.py` enforces that. So the code goes inside `books/` on both sides, and the routes start with `/books`.

### What the parts agree on

- `GET /api/books/profit-and-loss?period=&start=`. `period` is `month` (default), `quarter` or `year`. `start` is the first month, such as `2026-10`. A `start` that isn't the first month of such a period, or is outside Z7's range, gives the current period. The reply has:
  - `chart`: the last 12 months, each with revenue, the six categories, total expenses, profit, and whether it's so far
  - `current` and `previous`: first and last month, so far or not, revenue, categories, total expenses, profit, and the margin in tenths of a percent or null
  - `changes`: for each figure, `{kind: "percent" | "new" | "none", value}`, and for the margin `points`, `new` or `none`
  - `back` and `forward` (a start, or null), and `switch_to` with the start for each period size (Z9)
- `GET /api/books/profit-and-loss/entries?figure=&from=&to=&offset=`. `figure` is `revenue`, a category's key, `expenses` or `profit`. The reply has the whole sum, the count and 100 entries, each with its date, record name, link or null, event, cancelled, account and signed amount.
- Sums are `api.CentsSum` strings. Percentages round halves away from zero, in whole-number arithmetic. The margin's change is the difference of the two rounded margins, so what's on screen adds up.
- Names: a top-level `record_names.py` defines what an area gives: its kind (`invoice` or `bill`) and a function from a connection and ids to each record's name. `main.py` puts them on `app.state`, as it does `cash`. An id not found is a deleted record: "Deleted bill", with no link.

### Backend

| File | Change |
|---|---|
| `record_names.py` (new) | The type above, and the dependency that reads it from the app |
| `invoices/names.py`, `bills/names.py` (new) | Number and organization, in one query for the page's ids |
| `books/profit_and_loss.py` (new) | Periods, sums by account and month, margin, changes, with today passed in. No routes |
| `books/router.py` | The two routes. One grouped query by day and account over both the chart's and the statement's months, one for the first revenue or expense date. Entries: sum, count and page, with a flag for a reversed entry |
| `books/schemas.py` | The two replies and the fields' messages |
| `main.py` | Each of invoices' and bills' `Area` gives its names |

### Frontend

| File | Change |
|---|---|
| `components/categories.tsx` (moved from `bills/categories.tsx`) | Now defines `Category`, which `bills/queries.ts` imports from it |
| `components/charts/StackSegment.tsx` (moved from `bills/charts/`) | Shared by both stacked charts |
| `bills/BillForm.tsx`, `bills/pages/Bill.tsx`, `bills/pages/Bills.tsx`, `bills/charts/SpendingChart.tsx`, `bills/charts/DueTimeline.tsx` | Import paths only |
| `books/queries.ts` (new) | Types and the two reads, keyed by the day. Entries with `useInfiniteQuery` |
| `books/pages/ProfitAndLoss.tsx` | Replaces the placeholder: title, the line in Z5, the two panels, period from the address through `useAddress` |
| `books/ProfitChart.tsx`, `books/Statement.tsx`, `books/EntriesDialog.tsx` (new) | The chart with its legend, tooltip and screen-reader table; the switch, arrows and table; the dialog |

### Tests

| File | Change |
|---|---|
| `frontend/src/bills/charts/MoneySection.test.tsx` | It imports `StackSegment`, so its import path changes with the move |
| `backend/tests/test_profit_and_loss.py`, `frontend/src/books/ProfitAndLoss.test.tsx`, `ProfitChart.test.tsx`, `EntriesDialog.test.tsx`, `test-profit-and-loss.ts` (the replies), `e2e/profit-and-loss.spec.ts` (new) | See Proof |
| `frontend/src/books/AccountingPage.test.tsx`, `frontend/src/App.test.tsx`, `e2e/accounting.spec.ts` | They expect Profit and loss to be a placeholder. Take it out of their placeholder cases, keep the menu and address checks |
| `backend/tests/test_layout.py` | Add `record_names.py` to the top-level files that name no area |
| `backend/tests/test_every_route.py` | A sample query for the entries route, if its checks need one |
| `backend/tests/test_limits.py` | Both routes under 200ms (Z22), and their number of queries |
| `backend/tests/test_sample_data.py` | Revenue or expenses in each of the last 12 months |

`backend/tests/test_books_checks.py` is never edited.

### Docs

| File | Change |
|---|---|
| `docs/specs/architecture.md`, `backend.md`, `frontend.md`, `testing.md` | The correction above: `books/` instead of `profitloss/`, the `/books` routes, the two moved files |
| `docs/specs/books.md`, `docs/spec.md`, `docs/specs/visual-design.md` | Profit and loss is no longer "coming soon" (J16, the intro, Not in Accountable yet, Words) |
| `docs/STATUS.md` | What's done |

## Order of work

1. Check the books are merged, and run `npm run check:quick` to start from green. Note any unit test already over a second.
2. Correct the spec's folder and route names.
3. Backend: `test_profit_and_loss.py` for the figures, then `books/profit_and_loss.py`, the schemas and the first route.
4. The entries route, `record_names.py`, the two `names.py` and `main.py`, with their tests.
5. Layout, every-route, limits and sample data tests.
6. Move the categories and `StackSegment`. Run the bills tests, which should pass unchanged apart from imports.
7. Frontend: queries, the statement and its tests, the dialog, then the chart, then the page and its route.
8. Update the three placeholder tests.
9. Write `e2e/profit-and-loss.spec.ts`.
10. Finish the docs, then `npm run check:quick` until it passes.

## Risks

- **The books aren't merged.** A trial merge conflicts in `.prettierignore`, `eslint.config.js`, `backend/tests/test_layout.py`, `docs/STATUS.md`, `docs/spec.md`, `architecture.md` and `testing.md`. Keep both sides. The books branch lacks some of `main`'s latest harness work, so check none of it is lost.
- **Merged books differ from what's described here.** Read `books/` first, and follow the code over this plan's names.
- **Figures drifting from the books.** Only `books/profit_and_loss.py` sums, and only from journal lines. A test compares it with `/books/months` and each figure with its entries' sum.
- **Periods across a year end, and today being January 1.** The current month can be nearly empty, and the quarter and year before reach into 2026. Test with today fixed at Jan 1 and Dec 31.
- **The chart is the fiddly part:** two stacks a month, a line below zero, clicks on small segments. Reuse `stackScale`, and draw the line as the cash flow draws its balance (solid, then dashed), over a wider line in the panel color.
- **Profit line hard to see over the ink revenue bars** in either mode. ui-check judges it later.
- **Unit tests over a second.** Charts and dialogs are slow to render on a slow machine. Render the smallest part that shows the behavior, build small datasets, and don't seed the sample data in a new test.
- **Moving the categories** touches bills. The existing bills tests cover it.

## Proof

### Unit tests, backend (`test_profit_and_loss.py`, today fixed, records made through the API)

- Each month's revenue and each category's expenses equal the journal's movement and `/books/months`, with entries on the first and last days of months (Z1, Z2)
- The statement adds up: categories to total expenses, revenue less that to profit; the opening balance, payments and paid bills change nothing
- A void, a deleted bill and a changed amount, date or category net to nothing where they were
- Month, quarter and year, the period before each, so far, across a year end; a future-dated bill counted in its month (Z6 to Z8)
- A `start` that's early, late or not a period's first month gives the current one; back stops at the first entry; no entries gives no arrows; `switch_to` (Z7, Z9, Z10)
- Changes: up, down, equal, a half, from zero, zero to zero, loss to smaller loss, profit to loss; margin with no revenue in either period (Z3, Z11 to Z13)
- A sum past 2^53 cents stays exact (Z4)
- For every figure, the entries add up to it and are the right ones, cancelled and reversing ones included; newest first; paging past 100 keeps the whole sum; names for an invoice, a bill and a deleted bill; a bad `figure` or month is refused (Z16 to Z18)

Also: sample data in all 12 months, including seeded on the 1st; timings and query counts at the limits; the layout and every-route checks.

### Unit tests, frontend

- `ProfitAndLoss.test.tsx`: the line in Z5; the statement's rows, amounts, loss sign, changes, "New", dashes and points; the switch and arrows change the address and the read; arrows off at the ends; a bad address shows the current month; "so far"; the empty state; a failed read shows Try again and no zeros
- `ProfitChart.test.tsx`: 12 months, the bars and line, category colors the same as bills', the screen-reader table, "so far", a loss below zero, clicking a bar, a segment and a point asks for that figure
- `EntriesDialog.test.tsx`: title and sum, links, "Deleted bill" with none, the Cancelled chip, Show more, "No entries", failed read, Close returns focus
- The existing bills tests, unchanged but for imports, cover the moved files

### End-to-end (`e2e/profit-and-loss.spec.ts`, sample data)

- From the menu: 12 months in the chart, each with expenses, and a statement that adds up, with no top bar section current
- Each month's chart figures equal `/api/books/months` (success criterion 2)
- Month, quarter and year, back and forward, with the right names, the previous column and changes; refresh keeps the period
- A figure from the statement and one from the chart open lists adding up to them; follow an entry to its invoice and another to its bill
- A bill added through the API shows in this month's figures
- Light and dark mode, keyboard to a figure and back, and no console errors

The lead runs these and the speed tests on their own computer, with `npm run check` (success criterion 1). The build runs only `npm run check:quick`.
