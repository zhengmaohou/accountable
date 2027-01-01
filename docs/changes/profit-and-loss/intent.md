# Intent: profit and loss

## Problem

The dashboard shows sales and cash, but nobody can see whether the business is making a profit, or where its money goes.

## Proposed outcome

The Profit and loss page under Accounting opens with a chart of the last 12 months: revenue as one bar each month, expenses beside it stacked by category in each category's color, and a bold line for the profit. Below the chart, the statement for a chosen period: revenue, each expense category, total expenses, profit, and the profit margin as a percentage. A switch picks a month, a quarter or a year, with arrows to step back through earlier periods, and each figure shows its change from the period before. Clicking any figure, in the chart or the statement, opens the entries behind it, each linking to its invoice or bill.

## Constraints

- Every figure comes from the books, never worked out again from the invoices and bills.
- Revenue counts when an invoice is issued, and expenses on the bill date, so the page explains in one line that profit isn't the same as cash.
- The expense categories use the same colors as the spending chart in the dashboard's Money section.
- The chart matches the dashboard's other charts: the same chart library, the brand's colors in light and dark mode, and the same tooltips.
- A change from a period with nothing in it shows as new, never as a percentage, and nothing divides by zero.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Budgets, or comparing against a budget.
- A cash basis view.
- Exporting or printing the statement.

## Success criteria

1. npm run check passes.
2. Each month's revenue and expenses match the books' entries for that month exactly, and the statement adds up.
3. Clicking a figure lists exactly the entries behind it.
4. The month, quarter and year switches and the arrows show the right periods, with the right changes from the period before.
5. On a fresh copy with the sample data, the chart shows a full year and the page looks like it belongs in the app.

## Decisions

- The books and the Accounting pages come from the books change (`origin/week2day4-books`), which is in neither this branch nor `main`: merge it before Design and build on it, with no second ledger or sums from invoices and bills here.
- Periods are calendar months, quarters and years, starting on the current one marked "so far"; arrows go back as far as the first entry, never into the future, and each period counts all its entries and compares with the whole period before.
- A change is a percentage of the earlier figure's size (so a smaller loss reads as up), "new" from zero, nothing when both are zero, and points for the margin, which shows a dash when there's no revenue.
- Revenue is before sales tax and expenses include the bill's tax, as the books post them, and every category has a statement row, even at $0.00.
- A figure opens every entry that adds up to it, reversals and the entries they cancel included; total expenses opens all expense entries, and profit and margin open revenue and expense entries together.
- The books still weren't merged at Design, so the spec is written to sit on top of them: its links to `books.md` work once they're merged.
- When merging the books, keep both sides of the conflicts, with "Reports beyond the dashboard and the profit and loss", and drop Profit and loss from the wording that calls its report coming soon (`spec.md`, `books.md` J16, Words).
- The revenue bars and the profit line are both ink, the line cased in the panel color, since the six categories already use the other colors.
- The statement shows the period before beside each figure, its amounts open their entries too, and the chart's shapes are pointer only because the statement reaches the same figures by keyboard.
- Names for the entries come from the invoices and bills, through a function each area gives, while every amount comes from the books; the categories' colors move to `components/` so both pages share them.
