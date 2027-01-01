# Plan: aged balances

Builds J1 to J15 in [accounting.md](../../specs/accounting.md), with the intent's decisions. The specs already describe the result. There are no new dependencies, tables or migrations.

## Files that change

**Backend**

| File | Change |
|---|---|
| `backend/accountable/aged.py` (new) | `OpenItem` (id, number, organization id and name, issue or bill date, due date, owed cents), `Aged` (a side, and a function giving its items open on a day), `days_past_due`, the five part keys and `late_group`, moved here from `invoices/figures.py` |
| `backend/accountable/invoices/figures.py`, `routers/money.py`, `sample_data.py` | Use `late_group` from `aged.py` |
| `backend/accountable/invoices/aged.py` (new) | Issued invoices with `issue_date` up to the day, less payments dated up to it, where more than zero is owed (J4). One query |
| `backend/accountable/bills/aged.py` (new) | Bills with `bill_date` up to the day, unpaid or paid after it (J5). One query |
| `backend/accountable/accounting/__init__.py`, `router.py`, `schemas.py` (new) | `GET /accounting/aged-balances?side=&on=`: parts, totals and order (J9 to J11), sums as strings of digits, a later day refused beside `on`, and messages for both fields |
| `backend/accountable/main.py` | `Area.aged`, put on `app.state.aged`, and the accounting area |
| `backend/accountable/bills/sample_data.py` | Also leave the trips of 104 and 152 days ago unpaid, which puts them 74 and 122 days past due. Update the module's docstring |

**Frontend**

| File | Change |
|---|---|
| `frontend/src/accounting/queries.ts`, `AgedBalances.tsx`, `AgedBar.tsx` (new) | The reply's types and read, reading again on a new day; the page with its switch, date, table, rows that open, totals and empty states; the stacked Recharts bar and its tooltip |
| `frontend/src/components/charts/lateParts.ts` (new) | The five parts' keys, names and colors, used by the page and by How late |
| `frontend/src/invoices/charts/HowLate.tsx` | Take names and colors from `lateParts.ts` |
| `frontend/src/styles.css` | `--color-late-1` to `--color-late-3`, light and dark |
| `frontend/src/components/UserMenu.tsx` | The Accounting label and Aged balances item, above Theme |
| `frontend/src/App.tsx` | The `/accounting/aged-balances` route |

**Tests**

| File | Change |
|---|---|
| `backend/tests/test_aged_balances.py`, `frontend/src/accounting/AgedBalances.test.tsx`, `e2e/aged-balances.spec.ts` (new) | See Proof |
| `backend/tests/test_layout.py`, `frontend/src/layout.test.ts` | `accounting` joins the areas, it imports no other area, and `aged.py` names none |
| `backend/tests/test_every_route.py` | A sample `side` for the new route's required query |
| `backend/tests/test_sample_data.py` | Money in every part on both sides |
| `backend/tests/test_invoice_figures.py` | `late_group`'s new home |
| `frontend/src/components/UserMenu.test.tsx`, `e2e/menu.spec.ts` | The menu's items, and the keyboard order: Aged balances now takes focus first, ahead of Light. The dark mode walk also visits the new page |
| `frontend/src/invoices/MoneySection.test.tsx` | How late's new bar colors |
| `e2e/stress.spec.ts`, `e2e/failures.spec.ts` | The new route's speed and failed read |
| Any other unit test over a second | Made faster, with what it proves unchanged |

**Docs:** `docs/STATUS.md`, and `docs/specs/architecture.md` and `testing.md` wherever the build differs from what they list, such as `lateParts.ts` and the further test files.

## Order of work

1. **Time the tests as they are.** Run `npm run check:quick` with `PYTEST_ADDOPTS="--durations=30 --durations-min=0.5"`, and note every unit test over a second, counting its setup and teardown. Vitest's output names its slow ones. This is the list to fix in step 7.
2. **Parts.** Write the boundary tests, then `aged.py`, and move `late_group` to it.
3. **Items and route.** `invoices/aged.py`, `bills/aged.py`, `accounting/`, `main.py`, and the layout and every-route tests, with `test_aged_balances.py` written first.
4. **Sample data.** Write the every-part test, then change the bill trips. Search the tests for anything that counts the sample's unpaid or overdue bills.
5. **Shared colors.** The tokens, `lateParts.ts` and How late.
6. **Page.** Queries, page, bar, route and menu, with their unit tests. Measure the bar column's width once and hand it to every row, and turn the bars' animation off.
7. **Fast tests.** Fix each test on step 1's list and any new one over a second: share slow setup where tests only read it, wait on events rather than fixed times, and shrink data that's bigger than the test needs. No test is deleted, skipped or weakened. For any that can't get under a second that way, say so with its time.
8. **End to end.** Write `e2e/aged-balances.spec.ts` and update the other specs, running the chosen ones with `npm run e2e -- <files>`.
9. **Build.** Update the docs, then run `npm run check:quick` until it passes, and time the unit tests again as in step 1.

## Risks

- **No books.** Receivable and Payable are worked out from the records, so "agrees with the books" can only be proved against the invoices, payments and bills.
- **The one-second rule covers old tests.** Some may be slow by nature, such as the ones that build PDFs, seed a database, run migrations or start servers (`vite-watch.test.mjs` waits on a watcher). Seeding in a fixture can put the first test of a file over on its own. The size of this work is unknown until step 1. Times also vary with the load on this computer, so a test near the limit should be brought well under it.
- **Speed at the limits.** One Recharts chart per organization could take the page past a second with 120 organizations. The stress test shows it. If it does, draw the bars only for rows near the window.
- **Tooltips in a table.** A tooltip taller than its 10px chart can be clipped by the row or panel. It has to escape the chart's box and stay on screen.
- **Typing a date.** A date input reports years such as 0002 while a year is being typed. The page applies a date only once its year has four real digits (1000 or later), and back and forward must reset the input.
- **Sample bills.** Two more unpaid bills change the dashboard's figures, its Overdue count and the forecast's money out. The sample test that keeps the cash balance above zero has to stay green.
- **The menu's first item changes**, which moves keyboard focus for anyone used to Light being first.

## Proof

**Backend unit tests** (`test_aged_balances.py`, fixed today of Oct 31, 2026):

- Invoices and bills due 0, 1, 30, 31, 60, 61, 90 and 91 days before the chosen date, and one due after it, each land in the right part.
- On a past date: a payment and a paid date before, on and after it; an invoice issued and a bill dated after it; drafts and void invoices never.
- Part payments reduce what's owed, fully paid records and organizations with nothing owed are left out, and an organization on both sides isn't netted.
- Each organization's parts add up to its total, and the totals add up the organizations, exact past 2^53 cents.
- Totals equal the sum worked from the records on a past date, and on today equal Owed to us and What we owe, less bills dated after today.
- The order: oldest due date, then larger total, then name ignoring case. Items are earliest due first.
- A day after today, a value that isn't a day and an unknown side get a 422.
- `test_sample_data.py`: every part has money on both sides, whatever day it's seeded, the 1st of a month included.

**Frontend unit tests** (`AgedBalances.test.tsx` and the updated files):

- Both views, their columns, rows in the reply's order, the totals row and the bar's parts with their colors.
- A row opens and closes by click and keyboard, several at once, with links to the records and the organization, and changing view closes them.
- The view and date are read from and written to the address, today sends no `on`, a bad or future date is dropped, and a half-typed one changes nothing.
- Both empty states, for today and an earlier day, a failed read, and reading again on a new day.
- The menu's Aged balances item opens the page, and How late uses the shared colors.

**End-to-end tests**

- `aged-balances.spec.ts`, on the sample data: open the page from the menu; both views have money in every part; each row's parts add up to its total, and the totals match the dashboard's Owed to us and What we owe; open a row and follow an invoice and a bill; pick an earlier date, reload and go back; pointing at a bar shows the tooltip; the table fits at 1280px; it works in dark mode by keyboard with no console errors.
- `menu.spec.ts`: the new item and keyboard order, and the page in dark mode.
- `failures.spec.ts`: a failed read says so and offers Try again.
- `stress.spec.ts`: at the Q1 limits, the data arrives in under 200ms and the page opens in under a second.

**Success criteria:** 2 and 3 are the backend tests and `aged-balances.spec.ts`, and 4 is the sample-data test and that spec. For 1, the build ends with `npm run check:quick` passing; the lead runs the full `npm run check`. The one-second constraint is shown by step 9's timings.
