# Intent: balance sheet

## Problem

Nobody can see what the business owns and what it owes on a given day, or see for themselves that the books balance.

## Proposed outcome

The Balance sheet page under Accounting shows two columns side by side. On the left, what the business owns: Cash and Receivable. On the right, what it owes and what belongs to the owner: Payable, Tax payable, Owner's equity and the profit to date. Each column's total sits at the bottom, with a clear mark when the two are equal. Above the columns, two stacked bars of the same height, one for each side, are made of the accounts in their own colors. A slider runs across the last 12 months, stopping at each month's end and at today. Moving it redraws the bars and the figures for that date, so you can watch the business change month by month and stay balanced. Clicking any figure opens the entries behind it, up to that date.

## Constraints

- Every figure comes from the books, as they stood at the end of the chosen date.
- The profit to date is all revenue less all expenses up to that date, since the books are never closed.
- If the two sides ever differ, the page says so plainly, with the difference, rather than hiding it.
- The slider works with the keyboard as well as the mouse.
- The bars match the dashboard's charts: the same chart library, the brand's colors in light and dark mode, and the same tooltips.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Comparing two dates side by side.
- Financial ratios.
- Exporting or printing the statement.

## Success criteria

1. npm run check passes.
2. For every date on the slider, each account's figure matches its balance in the books on that date, and the two sides are equal.
3. Clicking a figure lists exactly the entries behind it up to that date.
4. On a fresh copy with the sample data, the bars and columns are full for every month and the page looks like it belongs in the app.

## Decisions

- "The books" and the Balance sheet placeholder page are the ones on `origin/week2day4-books` (`docs/specs/books.md`), which this branch lacks: merge it in before the design, and don't rebuild the books here.
- A date's figures count every entry dated on or before it, including reversals recorded later but dated back, so a later void or correction changes past month ends, as the books already work.
- The slider has 12 stops, the 11 previous month ends and then today, opens at today, and counts no entry dated after the chosen stop.
- A negative figure (an overdraft or a loss, say) keeps its column and minus sign, but its bar segment moves to the other side as a positive amount, so the bars stay the same height.
- Clicking a figure, totals included, lists every entry dated up to that date on the accounts behind it, reversed entries and reversals included, with profit to date using all revenue and expense accounts.
- The books still weren't merged at the design step, so the design is in `docs/specs/balance-sheet.md`, which links to `books.md`: merge `origin/week2day4-books` before the build.
- After that merge, the build also updates what only exists there: J12, J15 and J16 in `books.md`, and in `spec.md` the summary, Q1 and "Not in Accountable yet", which still calls the balance sheet coming soon.
- The two bars share one money axis fixed across all 12 stops, so moving the slider shows the business growing or shrinking, and they don't animate.
- An entry in the dialog is named by its invoice number or its supplier's bill number, which the books' entries reply gains, because "Payment recorded" alone doesn't say which one.
- The sample data must leave no figure at $0.00 at any stop, whatever day it's seeded, so the build adjusts the sample records if they do.
