# Intent: aged balances

## Problem

The dashboard shows how much is overdue in total, but not who owes it or for how long. The same goes for what we owe our suppliers.

## Proposed outcome

The Aged balances page under Accounting has two views: what customers owe us, and what we owe suppliers. Each lists the organizations with money outstanding, splitting what each owes into not yet due, 1 to 30, 31 to 60, 61 to 90 and over 90 days past due. Each organization has a horizontal bar made of those parts, in colors that go from calm to alarming, and the list starts with whoever has the oldest money outstanding. A totals row sits at the bottom. Clicking an organization shows its open invoices or bills, and a date picker shows the balances as they stood on an earlier day.

## Constraints

- Money is aged by its due date.
- The totals agree with the books: what customers owe equals Receivable, and what we owe equals Payable, on the chosen date.
- The parts use the same colors as the overdue chart in the dashboard's Money section.
- The bars match the dashboard's charts: the same chart library, the brand's colors in light and dark mode, and the same tooltips.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Sending statements or reminders.
- Exporting or printing the report.

## Success criteria

1. npm run check passes.
2. Each organization's parts add up to what it owes, and the totals equal Receivable and Payable in the books on the chosen date.
3. Tests with fixed dates prove which part each invoice and bill falls in, including on the boundary days.
4. On a fresh copy with the sample data, both views have customers and suppliers in every part and the page looks like it belongs in the app.

## Decisions

- The double-entry books and the Accounting section this intent assumes aren't on this branch or `main`, so this change doesn't build a ledger: Receivable is what issued invoices are still owed and Payable is the total of unpaid bills, worked out from those records.
- Accounting is a new section in the menu under the user's initials, and for now its only page is Aged balances.
- A chosen date, today by default and never later, counts invoices issued and bills dated by then, less payments and bills paid by then; void invoices never count, and deleted or edited records show as they are now.
- Days past due run from the due date to the chosen date (0 or fewer is not yet due), and the list goes by earliest open due date, then larger amount, then name.
- Not yet due is Cerulean and the four late parts are steadily stronger shades of Raspberry, used on both this page and the dashboard's How late chart so their colors stay the same.
- The page is at `/accounting/aged-balances` with the view and date in the address, and a clicked organization opens its invoices or bills in place, under its row.
- A bill dated after today isn't owed yet, so What we owe on this page can be less than the dashboard's by those bills.
- The sample bills gain unpaid overdue ones so every part has a supplier, which changes the dashboard's bill figures for the sample data.
