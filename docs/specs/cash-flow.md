# Spec: Cash flow

Part of the [spec](../spec.md), which has the summary, the terms, the quality rules and the index of every area file.

## Cash flow

- **CF1.** Cash flow answers the question a small business asks every week: how much cash will we have, and when? It's a panel at the top of the dashboard's Money section ([H10](dashboard.md#dashboard)), across its full width, above what customers owe us and what we owe suppliers. It shows the money that came in and went out in each of the last 12 months with the cash balance at the end of each, then a forecast of the next three months from the open invoices and the unpaid bills. It has no section in the top bar and no records of its own.
- **CF2.** The backend works out every figure each time the dashboard is read, from the payments, bills, invoices, deals and company settings as they stand. Nothing is stored, and the panel only draws what the backend sends. Everything arrives in one reply from the area's own route, worked out with the backend's today. It's read again when the day changes, and after any save, as everything is. If it can't be read, the panel says so in its place and offers Try again (N6), and the rest of the dashboard still shows.
- **CF3.** The chart has 15 months. The first 12 are the last 12 months, ending with the current one, as on the other charts by month (H4). The three after it are the forecast months, each a whole calendar month. The current month is both: it shows its money so far and what's still expected by its last day. There's no date filter.

### What happened

- **CF4.** **Money in** is the payments received ([IN16](invoices.md#payments)), each in the month of its payment date. **Money out** is the paid bills, each at its total with tax, in the month it was paid ([BL8](bills.md#bills)). A month with neither shows as zero. Deleting a payment, or marking a bill unpaid, takes it off.
- **CF5.** The **cash balance** starts from the opening balance in Company settings ([B22](settings.md#cash)), which is the cash at the start of its date. The balance at the end of a day is the opening balance, plus the money in and less the money out from that date to that day, both days included, however long before the 12 months the date is. Money that moved before the date is already in the opening balance, so it isn't counted again, though it still shows in its month's money in and out. A month that ended before the date has no balance. The balance can be below zero.
- **CF6.** With no opening balance, the chart shows money in and out, expected money included, with no balance line and no balance figures. In the figures' place, the panel says "To see your cash balance, enter an opening balance in Company settings.", with Company settings as a link.

### What's expected

- **CF7.** The forecast is what the open invoices and the unpaid bills say, and nothing else. Each counts once, on one expected date:

| What | Amount | Expected on |
|---|---|---|
| An issued invoice with a balance, part paid and overdue ones included | Its balance | Its due date plus the customer's days late (CF8), and never before tomorrow |
| An unpaid bill, overdue ones included | Its total with tax | Its due date, and never before tomorrow |

Tomorrow is the earliest because money expected today or before hasn't come, and the balance already shows what has. So on the last day of a month, everything overdue is expected in the next one, and nothing more is expected in the current month. Anything expected after the third forecast month isn't on the chart.

- **CF8.** A **customer's days late** is the average, over that customer's paid invoices, of the days from each one's due date to its last payment. An invoice's customer is its deal's organization, as the deal has it today (IN3). Days paid early count as negative, so a customer who usually pays 10 days early is expected 10 days before the due date. Each paid invoice counts once, whatever its amount or age. An invoice with payments and a balance left isn't paid yet, so it doesn't count. A customer with no paid invoice, or an invoice with no organization, takes the average over every paid invoice, and with none anywhere it's 0. The average is rounded to the nearest whole day, with halves going to the later day, in whole-number arithmetic.
- **CF9.** The **forecast balance** runs on from today's balance: at the end of the current month and of each forecast month, it's the balance today plus everything expected in by then, less everything expected out.

### Likely deals and drafts

- **CF10.** **Show likely deals and drafts** is a tick box on the panel. It's off each time the dashboard is opened, and nothing remembers it. Ticked, it adds money that's likely but not yet owed, as a lighter band above the forecast balance:

| What | Amount | Expected on |
|---|---|---|
| An open deal | Its value times its probability, to the nearest dollar, as its expected revenue is. It has no tax, because a deal's value is before tax | Its close date plus the payment terms in Settings, and never before tomorrow |
| A draft invoice | Its total with tax, at the settings' rate today (IN9) | As if it were issued today: today plus the payment terms and the customer's days late (CF8), and never before tomorrow |

- **CF11.** The likely money is never part of the forecast. Ticking the box changes no bar's figure, no point on the balance line and neither balance figure. The money axis may go up to fit the band, and then the same figures are drawn shorter. The top of the band is the forecast balance plus all the likely money expected by then, so the band starts at nothing today and can only widen.
- **CF12.** No money is in the band twice. An open deal that has an invoice, as one moved back from Won can, is left out unless every invoice it has is void, because its invoices speak for it. A deal that's Won with no invoice counts nowhere, because it may have been billed somewhere else. Creating a draft for it puts it in the band, and issuing the draft moves it into the forecast. A deal at 0% adds nothing and isn't listed.
- **CF13.** The band sits on the balance line, so with no opening balance (CF6) there's no tick box either.

### Reading the chart

- **CF14.** With an opening balance, two figures head the panel, each with its cents: the balance today, and the balance expected at the end of the third forecast month, such as "Expected by Jan 31, 2027". With the box ticked, the second has the balance with likely deals and drafts under it.
- **CF15.** Pointing anywhere in a month shows its figures in a tooltip: the month and its year, the balance at its end, the money in and the money out. The current month gives its balance today, its money in and out so far, and then what's expected by its end. A forecast month's figures are all marked as expected. With the box ticked, the current month and the forecast months also give the likely money expected in that month, and the balance with it. A month with no balance leaves the balance out.
- **CF16.** The current month and the three forecast months are each a button, reached by keyboard in order. Pressing one opens a dialog that lists what's expected in that month: the invoices, then the bills, then, only while the box is ticked, the likely deals and drafts. Each group has its total, which is exactly the figure on the chart, and lists its items by expected date, earliest first, then by due date. The dialog changes nothing, and closes with Close or Escape.

| Item | What its row says |
|---|---|
| Invoice | Its number, linking to it, its customer, its due date, the date it's expected and its balance |
| Bill | Its number, linking to it, its supplier, its due date, the date it's expected and its total |
| Deal | Its name, linking to it, its organization, its close date, the date its money is expected, its value and probability, and the two multiplied |
| Draft invoice | "Draft invoice", linking to it, its deal and customer, the date it's expected and its total |

A month with nothing expected still opens, and says so.

- **CF17.** With no payments and no paid bills in the 12 months, nothing expected and no opening balance, the chart's place says "Cash flow will show here once you record a payment or mark a bill paid." With an opening balance alone, the line is level. Nothing divides by zero (H8).

## Sample data

- **CF18.** On a fresh copy the chart is full from the first visit, whatever day the database is made, the 1st and the last day of a month included. The sample company's opening balance ([B12](settings.md#starting-values)) is dated the first day of the first of the 12 months, so every month has a balance, and the balance never falls below zero, forecast included. Every finished month has money in and money out. All three forecast months have money expected out, and at least two of them have money expected in and at least two have likely money. The sample customers who pay late are in [IN36](invoices.md#sample-data), and the bills due after the next 30 days in [M3](running.md#sample-data).

## Screens

### Cash flow panel

One panel across the full width of the Money section, straight under its heading, 380px tall. At 1440 by 900 the heading and the whole panel are in the window together once scrolled to, and at 1280 by 720 too.

```
Money

+-------------------------------------------------------------------------------------------------------------+
| Cash flow                                                              [ ] Show likely deals and drafts     |
| Balance today       Expected by Jan 31, 2027                                                                |
| $61,240.18          $84,915.60                                                                              |
| Money in   Money out   Balance   Expected                                                                   |
|                                                                                      _ _ _ _ _ _ _     $80k |
|                                                              ____________Today o- - -                  $60k |
|            ______________________________________-----------                                          $40k |
|   ________/                                                                                            $20k |
|   []   []   []   []   []   []   []   []   []   []   []   [] : ::   ::   ::                                  |
|  Nov  Dec  Jan  Feb  Mar  Apr  May  Jun  Jul  Aug  Sep  Oct  Nov  Dec  Jan                                  |
|  2025      2026                                                        2027                                 |
+-------------------------------------------------------------------------------------------------------------+
```

- **Top:** the panel's name as a section heading, with the tick box at the right, in the style of Products' Show archived box. Under it are the two figures, each laid out like the dashboard's Open pipeline figure: its label, then its money in JetBrains Mono at the headline figure size. The balance with likely deals and drafts, when it shows, is under the second in muted ink. With no opening balance, CF6's line takes the figures' place, in ink.
- **Legend:** under the figures, as on the spending chart: Money in, Money out, Balance and Expected, each with a mark drawn as the chart draws it, and its name in ink. Likely deals and drafts joins them while the box is ticked.
- **Chart:** built with Recharts, as the other charts are, and drawn as [Charts](visual-design.md#charts) says. Each month has a bar for money in and one for money out, side by side, on the one money axis the balance shares. A point on the line sits at the right-hand edge of its month, because it's the balance at the month's end. Today's balance sits part way along the current month, at today's place in it, as a dot labeled "Today". The line is solid up to it and dashed from it.
- **Months:** named along the bottom as on the other charts. The chart is longer than a year, so three month names come twice. The year is under the first month and under each January, and the tooltip and the dialog always give it.
- **Pressing a month:** the current month's column and the three after it take the page color behind them under the pointer, and the usual focus ring by keyboard. Each is named for screen readers, such as "See what's expected in December 2026". Reached by keyboard, a month shows its tooltip too. Closing its dialog gives it the focus back.
- **For screen readers:** a table of the same figures, as the other charts by month have, with a column for the likely money and the balance with it while the box is ticked.

### What's expected in a month

A dialog like the app's others, on the raised surface, titled "Expected in December 2026", or "Expected in the rest of October 2026" for the current month.

```
Expected in December 2026

Money in                                                 $12,480.50
INV-0038   Harbor & Pine                                  $8,200.00
           Due Nov 20, 2026. Expected Dec 4, 2026.
INV-0041   Juniper Health                                 $4,280.50
           Due Dec 9, 2026. Expected Dec 9, 2026.

Money out                                                 $3,850.00
RENT-0412  Orchard Row Properties                         $3,850.00
           Due Dec 11, 2026. Expected Dec 11, 2026.

                                                            [Close]
```

Each group's name is a section heading with its total at the right. Under it, each item has its link and its organization on the first line, with its amount at the right, and its dates below in muted ink. The organizations and the amounts line up from one group to the next. Money, numbers and dates are in JetBrains Mono. A deal's second line also gives its sum, such as "$20,000 at 40%". A group with nothing in it says "None expected." With nothing at all, the dialog says "Nothing is expected in December 2026." A long list scrolls inside the dialog, with the title and Close staying put.
