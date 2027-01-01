# Plan: balance sheet

**Since the merge of main:** main has its own books ([accounting.md](../../specs/accounting.md)), which replaced the ones this plan and its review and ui-check were written against. The balance sheet now reads them through `accounting/`, names entries by their own words instead of `record_names.py`, and sits under main's Accounting section instead of links in the user's menu. The paths below are the earlier ones.

The design is [docs/specs/balance-sheet.md](../../specs/balance-sheet.md) (Z1 to Z21), and the intent beside this plan has the decisions behind it.

**Before the build:** this branch must hold `origin/week2day4-books`, which has the books, the Accounting pages and `docs/specs/books.md`. It doesn't yet. A trial merge conflicts in `.prettierignore`, `eslint.config.js`, `backend/tests/test_layout.py`, `docs/STATUS.md` and `docs/specs/testing.md`, keeping both sides' intent in each. If `backend/accountable/books/` isn't there, the build stops and says so, rather than rebuilding the books. The files below are as that branch has them.

## Files that change

**Backend**

| File | Change |
|---|---|
| `backend/accountable/books/router.py` | `GET /books/balance-sheet` (Z17). `account` on `GET /books/entries` can repeat, and each entry gets its `name` (Z18) |
| `backend/accountable/books/schemas.py` | The balance sheet's reply, with every sum a `CentsSum`, and `name` on an entry |
| `backend/accountable/books/accounts.py` | Which accounts make up each of the six figures, and profit to date |
| `backend/accountable/record_names.py` (new) | How an area names its records from their pages' addresses, as `holds.py` does for holds, so `books/` imports no area |
| `backend/accountable/invoices/tables.py` | Names `/invoices/{id}` by the invoice's number, in one query for a page of entries |
| `backend/accountable/bills/tables.py` | Names `/bills/{id}` by supplier and bill number, or "Deleted bill", in one query |
| `backend/accountable/main.py` | `Area` gains its namers, put on `app.state` |
| `backend/accountable/bills/sample_data.py`, `invoices/sample_data.py` | Only if the Z21 test fails on some seeding day |

`books/` names "Opening balance" itself. There's no migration and no new table.

**Frontend**

| File | Change |
|---|---|
| `frontend/src/books/queries.ts` (new) | The two reads, sums read as BigInt, keyed by the day. Entries load 100 at a time |
| `frontend/src/books/pages/BalanceSheet.tsx` | Replaces the placeholder: title, slider's state, bars, columns and dialog |
| `frontend/src/books/StopSlider.tsx` (new) | The native range input, "As of" and the month labels (Z7, Z8) |
| `frontend/src/books/BalanceBars.tsx` (new) | The two stacked bars with Recharts, the fixed axis and the tooltip (Z10 to Z13) |
| `frontend/src/books/BalanceColumns.tsx` (new) | The columns, totals and mark (Z2 to Z5) |
| `frontend/src/books/EntriesDialog.tsx` (new) | The entries behind a figure (Z14 to Z16) |
| `frontend/src/books/figures.ts` (new) | The six figures' names, colors and accounts, which side each segment stacks on, and what an entry adds to a figure |
| `frontend/src/books/test-balance-sheet.ts` (new) | The tests' replies |
| `frontend/src/components/charts/StackSegment.tsx` | Moved from `bills/charts/` with `mv`, because `books/` can't import `bills/`. Gives the 4px least segment (Z12) |
| `frontend/src/bills/charts/SpendingChart.tsx`, `DueTimeline.tsx`, any other importer | The new import path |
| `frontend/src/styles.css` | The slider's track, knob and focus ring, from the existing color tokens |

**Tests**

| File | Change |
|---|---|
| `backend/tests/test_balance_sheet.py` (new) | See Proof |
| `backend/tests/test_books_reads.py` | Several accounts, and names |
| `backend/tests/test_sample_data.py` | Z21 |
| `backend/tests/test_every_route.py` | The new route in the reads |
| `backend/tests/test_limits.py` | The new route in the timing and read-count lists |
| `backend/tests/test_layout.py` | `record_names.py` never names an area |
| `frontend/src/books/BalanceSheet.test.tsx`, `EntriesDialog.test.tsx`, `figures.test.ts` (new) | See Proof |
| `frontend/src/books/AccountingPage.test.tsx`, `frontend/src/App.test.tsx` | Balance sheet is no longer a placeholder |
| `frontend/src/layout.test.ts` | The books now have queries, so the comment and special case go |
| `e2e/balance-sheet.spec.ts` (new) | See Proof |
| `e2e/accounting.spec.ts` | The placeholder loop covers three pages, and the menu test still opens Balance sheet |
| `e2e/stress.spec.ts` | The balance sheet and a page of entries at Q1's limits |

`backend/tests/test_books_checks.py` doesn't change (J11). The top bar gains no section, so the link counts stay.

**Docs**

| File | Change |
|---|---|
| `docs/specs/books.md` | J12 (repeated `account`, `name`), J15 and J16 (three placeholders), and its screen |
| `docs/spec.md` | The summary, Q1, and "Not in Accountable yet" |
| `docs/specs/backend.md` | The entries route's row and the naming rule |
| `docs/specs/architecture.md` | The new files and the moved one |
| `docs/specs/testing.md` | The new tests |
| `docs/STATUS.md` | What's done |

No new dependencies: Recharts and Radix's dialog are already here, and the slider is the browser's own.

## Order of work

1. Check the books are on the branch. Run `npm run check:quick`, and note any failure and any unit test listed as taking a second or more.
2. Bring each slow unit test under a second, old or new, without weakening what it checks. Add any such file to the list above.
3. The balance sheet read, with its tests first: figures, stops, totals and difference. Two grouped queries, the totals up to the first stop and the days after it, folded into the 12 stops.
4. The entries read: repeated `account`, then names, with their tests.
5. The sample data test for Z21, and fix the records only if it fails.
6. Move `StackSegment`, and see the bills' tests still pass.
7. The page: queries and `figures.ts`, then columns and mark, slider, bars, and dialog, each with its tests.
8. Update the old tests for the placeholder, and write the end-to-end tests.
9. Update the docs.
10. `npm run format`, then `npm run check:quick` until it passes with no slow unit test. The end-to-end and speed tests are the lead's to run, on their own computer, so success criterion 1 isn't met until `npm run check` passes there.

## Risks

- **The books aren't merged.** Nothing can be built without them, and the conflicts are the owner's to settle.
- **A bad `account` may change its error.** As a list, FastAPI places the error at `account.0`. Validate so it stays keyed `account`, which `test_every_route.py` and J12's messages expect.
- **The current month isn't a month end.** `GET /books/months` would count entries dated after today, so the stops are worked out by day and end at today (Z1).
- **The two bars' heights.** A 4px least segment adds height to one side only. Both bars must stay level when the totals are equal, so the smallest segments' extra is evened out or taken from the larger ones in the same bar, and a test covers it.
- **Range inputs in jsdom** don't respond to arrow keys. Unit tests change the value, and the keyboard is proved end to end.
- **Sample data depends on the seeding day.** Z21 is tested on the 1st, the 15th, month ends, Feb 28 and 29 and around New Year. Changing sample records can move figures other tests expect, such as the cash flow's and J13.
- **The day changes while the page is open.** The chosen stop is held as a date, not a position, so it can't silently move to another month (Z9).
- **Slow unit tests.** This computer is slow, and chart and dialog tests are the likeliest to pass a second. Keep their replies small, and test sums and sides in `figures.test.ts` with no rendering.
- **End-to-end tests go unrun during the build,** so their waits are written for the exact thing each step needs, and they may need fixes after the lead's run.

## Proof

### Backend unit tests (pytest)

- 12 stops, oldest first, on the 1st, mid-month, a month's last day and across a year's turn (Z7)
- Each stop's figures equal `GET /books/balances` on that date, and Cash, Receivable, Payable, Tax payable and equity match the records (success criterion 2)
- An entry dated after today counts nowhere. One dated on a stop counts there. A later void changes the earlier stops (Z1)
- Profit to date takes in every revenue and expense entry, from before the 12 months too (Z2)
- Totals are equal after each kind of event, and with unbalanced lines written straight to the database the difference is sent, per stop (Z3, Z4)
- Overdraft and loss below zero, empty books all zero, and a sum past 2^53 exact as a string (Z5, Z6)
- Entries with several accounts, each entry once, with the total and paging, and a bad account refused (Z18)
- Names: invoice, payment, bill, bill payment, deleted bill, bill with no supplier, opening balance (Z15)
- For every figure at every stop, the entries' amounts add up to the figure (success criterion 3)
- The same number of database reads however many stops or entries, and each read under 200ms at the limits (Z19)
- No figure is $0.00 at any stop of the sample data, on each seeding day in Risks (Z21)

### Frontend unit tests (Vitest)

- Opens at today with the six figures, totals and "Balanced" (Z2, Z4, Z7)
- Changing the slider changes figures, totals, date and bars with no new request, and sets the date as its spoken value (Z8, Z9)
- An unbalanced stop shows the sentence and the difference, each way round
- A negative figure keeps its minus sign in its column and stacks on the other side, and equal totals give equal bar heights, small segments included (Z5, Z11, Z12)
- The axis is the same at every stop, and a stop with nothing says so (Z12)
- The tooltip's rows, total and moved-segment words (Z13)
- Each figure and total opens the dialog asking for its accounts and date, with each row's words, link, name, person and signed amount (Z14, Z15)
- Show more adds the next 100, no entries says so, and closing returns focus to the figure (Z16)
- A failed read says so (Z20)
- A new day keeps the chosen date, or goes to today when it's gone (Z9)

### End-to-end tests (Playwright, `e2e/balance-sheet.spec.ts`)

- From the menu on the sample data: at every stop the figures match `GET /books/balances` for that date, the totals are equal and nothing is $0.00 (success criteria 2 and 4)
- By keyboard: Left, Right, Home and End move the stops, with the focus ring on the knob, and clicking the track moves it too (Z8)
- The two bars are the same height at each stop, in the brand's colors in light and dark mode, and the tooltip shows on hover (Z10, Z13)
- A figure and a total open their entries, whose count and amounts match the API up to that date, with Show more to the last, and a link opens its record (success criterion 3)
- A payment recorded through the API shows after the page is read again, with Cash up and Receivable down by the same amount
- At 1440 by 900 the page fits without scrolling, and the console has no errors
- In `stress.spec.ts`, the two reads at Q1's limits
