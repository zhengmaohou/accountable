# Intent: cash flow

## Problem

The dashboard shows what customers owe us and what we owe suppliers, but not the question a small business asks every week: how much cash will we have, and when?

## Proposed outcome

A cash flow chart at the top of the dashboard's Money section. For each of the last 12 months it shows the money that came in from customers' payments and the money that went out on paid bills, and a line for the cash balance at the end of each month. From today, the line continues as a dashed forecast for the next 3 months, built from the open invoices and the unpaid bills. A switch adds the likely deals as a lighter band on top of the forecast. Hovering a month shows its figures, and clicking a forecast month lists the invoices, bills and deals behind it.

## Constraints

- The balance starts from an opening cash balance and the date it applies to, entered once in Settings. Without one, the chart shows money in and out with no balance line.
- Money in is the payments received, by payment date. Money out is the paid bills, by the date they were paid.
- In the forecast, each open invoice's unpaid balance is expected on its due date plus that customer's average days late on the invoices they've paid before, or the average for all customers if they have no history, and never before tomorrow. Each unpaid bill is expected on its due date, and never before tomorrow.
- Likely deals are the open deals' value times their probability, expected on the close date plus the payment terms in Settings. They're off by default and drawn apart from the forecast, so the forecast stays what the invoices and bills say.
- The backend works out every figure when the dashboard loads. Nothing is stored, and the chart only draws what the backend sends.
- The chart matches the dashboard's other charts: the same chart library, the brand's colors in light and dark mode, and the same tooltips.
- The sample company has an opening balance, so the chart shows a full year of history and three months of forecast from the first visit.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Decisions

- **Sample data:** it changes so that all three forecast months have something in them. Some sample customers pay late, and a few unpaid bills are due two and three months out. Some figures in the Money section's existing panels change with it.
- **Draft invoices:** they join the likely deals' band, never the forecast line. Each counts at its full total with tax, expected as if it were issued today: today plus the payment terms, plus the customer's average days late as for an open invoice. A won deal with no invoice at all counts nowhere, because it may have been billed elsewhere.
- **Early payers:** days paid early count as negative days late, so a customer who usually pays early is expected to pay early again, though never before tomorrow.
- **Months:** the last 12 months include the current one, which shows the money so far and what's expected by the end of the month. The forecast then runs for the next three full months.
- **Opening balance:** it's the cash at the start of its date, before that day's money in and out, and it can be negative. Months that ended before that date show no balance line.
- **Late deals:** an open deal's money is never expected before tomorrow, as with invoices and bills.
- **Tax:** likely deals carry no tax, because a deal's value is before tax. Invoices, drafts included, count with their tax.
- **Layout:** with this chart on top, the Money section no longer fits in one 1440 by 900 window, as the spec says it does now. The spec changes to match.

## Not in this change

- Bank feeds or reconciling with a bank statement.
- Scenarios, such as what happens if a big customer pays late.
- Predicting recurring bills that haven't arrived yet.

## Success criteria

1. npm run check passes.
2. Each past month's money in and money out match the payments and paid bills exactly.
3. Tests with fixed dates prove where each open invoice and unpaid bill lands in the forecast, including overdue ones and customers with and without a payment history.
4. The balance line starts from the opening balance in Settings, and turning likely deals on or off doesn't change the forecast line.
5. On a fresh copy with the sample data, the chart shows a year of history and three months of forecast, and looks like it belongs on the dashboard.
