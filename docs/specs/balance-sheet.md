# Spec: Balance sheet

Part of the [spec](../spec.md), which has the summary, the terms, the quality rules and the index of every area file.

## Balance sheet

The Balance sheet page under Accounting shows what the business owns and what it owes on a day in the last 12 months, and that the two are equal. Every figure comes from the books ([The books](accounting.md#the-books)). The page keeps no records of its own. Of the other Accounting pages, [Aged balances](accounting.md#aged-balances) is built, and the other two still say their reports are coming soon ([J14, J15](accounting.md#the-accounting-section)).

### The figures

- **Z1.** A day's figures count every entry in the books dated on or before it, and none dated after it. An entry is counted by its date, not by when it was recorded. A reversal is dated the same as the entry it reverses (J5), so voiding, deleting or correcting something today also changes the earlier days it was counted in. Cash that moved before the opening balance's date counts as Owner's equity from that date on, as in any balance (J10).
- **Z2.** There are six figures, in two columns:

  | Column | Figure | What it is |
  |---|---|---|
  | What the business owns | Cash | The Cash account's balance (J2) |
  | What the business owns | Receivable | The Receivable account's balance |
  | What it owes and what belongs to the owner | Payable | The Payable account's balance |
  | What it owes and what belongs to the owner | Tax payable | The Tax payable account's balance |
  | What it owes and what belongs to the owner | Owner's equity | The Owner's equity account's balance |
  | What it owes and what belongs to the owner | Profit to date | All revenue less all expenses, over every entry up to the day. The books are never closed, so it runs from the first entry |

- **Z3.** Each column's total adds up its figures, below zero ones included. The two totals are equal to the cent. The backend works out each total from its own column, never one from the other, so a difference can't be hidden.
- **Z4.** When the totals are equal, a check mark and "Balanced" show between them. When they differ, "The two sides don't balance." shows in their place with the difference, and which side is larger, such as "What the business owns is $120.00 more than the other side." The figures still show as the books have them. Both come from the day shown, so the slider can move from a day that balances to one that doesn't.
- **Z5.** A figure below zero, such as an overdrawn Cash or a loss, stays in its column and shows with a minus sign, as in `-$4,250.00`. An account with nothing in it shows `$0.00`, never a blank.
- **Z6.** Every amount carries its cents and is exact however large it gets, as the books' sums are. The backend works out every figure, total and difference from its own today, and stores none of them.

### The slider

- **Z7.** The slider has a stop for the end of each of the 11 months before this one, then one for today: 12 stops over the last 12 months. It opens at today each time the page is opened. Today is the only stop in this month, including on the month's last day. A stop before the books' first entry shows `$0.00` throughout.
- **Z8.** It works with the mouse, by clicking or dragging, and with the keyboard: the left and down arrows go back a stop, the right and up arrows forward, and Home and End go to the first stop and to today. A screen reader hears the stop's date, such as "Nov 30, 2026".
- **Z9.** Moving it changes the bars, the figures, the totals and the mark at once, with no wait and no request, because one reply has every stop. When the day changes, or after any save, the page reads them again and stays on the stop with the same date, or goes to today if that date is no longer a stop. If that read fails, the figures already showing stay, with the date (N6).

### The bars

- **Z10.** Two stacked bars stand above the columns, one over each, each made of its column's figures, in the order the column lists them from the bottom up, each in its account's color.
- **Z11.** A figure below zero can't be drawn as a part of a bar, so its segment moves to the other side's bar, on top, as a positive amount in the same color. A loss, for example, stacks on the side of what the business owns. The columns don't change. So the two bars are the same height whenever the totals are equal, and differ by the difference when they aren't.
- **Z12.** Both bars share one money axis, which stays the same at every stop and fits the tallest bar of the 12, so the bars grow and shrink as the business does. A segment too small to see is drawn 4px tall, as in Spending by category, and the axis makes room for it. A figure of $0.00 has no segment. A day with every figure at $0.00 says "Nothing in the books on Nov 30, 2025." in the chart's place.
- **Z13.** Pointing at a bar shows a tooltip with the day, the swatch, name and amount of each figure in the column under it, leaving out any at $0.00, and the column's total as "Total", so the rows add up to it. A segment moved from the other side comes after the total. A figure below zero says so, such as "Profit to date (a loss)" or "Cash (below zero)". The bars are drawn with Recharts and the same tooltip surface as the dashboard's charts, and don't animate.

### Behind a figure

- **Z14.** Each of the six figures and the two totals is a button that opens a dialog of the entries behind it: every entry dated on or before the day shown that has a line counting toward one of the figure's accounts (J10, J12), newest first and then in the order posted. A figure's accounts are its own. Profit to date's are Revenue and the six expense accounts, and a total's are all those of its column. Reversed entries and their reversals are both listed, and so is an entry that leaves a total unchanged, such as a payment moving Receivable to Cash.
- **Z15.** Each row shows the entry's date, what happened in words, such as "Invoice issued" or "Payment deleted", the record it came from, as a link, the teammate who made the change, if one is recorded, and what the entry added to or took from the figure. The rows' amounts add up to the figure. The record is named by the words its entry keeps (J7), such as "INV-0042, Harbor & Pine", "Payment on INV-0042, Harbor & Pine", "Bill NS-10471, Northwind Software" or "Opening balance", and the link goes to the invoice, the bill or Company settings (J12). A record since deleted or renamed keeps those words.
- **Z16.** The dialog shows the newest 100 entries, with how many there are in all, and "Show more" adds the next 100 until all are listed. A figure with no entries says "No entries up to Nov 30, 2025." Close and Escape close it, and focus goes back to the figure.

### The reads

- **Z17.** `GET /api/accounting/balance-sheet` gives every stop in one reply, oldest first, each with its date, the six figures, the two totals and the difference, all as strings of digits.
- **Z18.** `GET /api/accounting/entries` takes `account` more than once, and then gives the entries with a line on any of them, each once. With `limit`, from 1 to 500, and `offset`, it gives that page of them, newest first. `total` is how many there are in all, and each line's `counted_in` is the account it counts toward (J10).
- **Z19.** At the limits in Q1, the balance sheet and a page of entries each arrive in under 200ms, without a read for each stop or entry.
- **Z20.** A page that can't load says so, as in N6.

### Sample data

- **Z21.** On a fresh copy, whatever day it's seeded, none of the six figures is $0.00 at any of the 12 stops.

## Screens

### Balance sheet page

The title "Accounting" and the links to the four pages sit at the top, as on the other Accounting pages ([Accounting pages](accounting.md#accounting-pages)). Under them is one panel in the panel color, up to 880px wide and left-aligned with the title, holding the heading "Balance sheet", the slider, the bars and the columns. The title and panel fit a 1440 by 900 window without scrolling.

```
Accounting   Profit and loss  [Balance sheet]  Journal  Aged balances

+--------------------------------------------------------------------------------+
|  Balance sheet                                                                 |
|  As of Dec 31, 2026 (today)                                                    |
|  o----o----o----o----o----o----o----o----o----o----o----(O)                    |
|  Jan  Feb  Mar  Apr  May  Jun  Jul  Aug  Sep  Oct  Nov  Today           $150k  |
|                                                                                |
|              [ Receivable ]                    [ Profit to date ]       $100k  |
|              [            ]                    [ Owner's equity ]              |
|              [    Cash    ]                    [ Tax, Payable   ]       $0     |
|                                                                                |
|  What the business owns                 What it owes and what belongs          |
|                                         to the owner                           |
|  o Cash                  $98,120.00     o Payable                 $24,310.00   |
|  o Receivable            $48,250.00     o Tax payable             $18,904.50   |
|                                         o Owner's equity          $40,000.00   |
|                                         o Profit to date          $63,155.50   |
|  Total                  $146,370.00     Total                    $146,370.00   |
|                            (check) Balanced                                    |
+--------------------------------------------------------------------------------+
```

- **Slider:** "As of" and the stop's date in semibold ink, with "(today)" at today. The track is the panel's width, in the line color, with the knob in Sea Green ringed in ink, and the focus ring on the knob. Under it, each stop's month in three letters, and "Today" for today's, in muted ink, clear of the knob's focus ring. Each is centered under its stop, but the first and last stay inside the track.
- **Bars:** about 220px tall, each centered over its column and about 160px wide, with 2px gaps in the panel color between segments and 4px rounded top corners. The money axis is on the right, as on the Money section's charts, with faint grid lines at $0, halfway and the top. The segments have no labels: the columns under them name each color.
- **Columns:** two of equal width, each under its heading. Each row has a round swatch in the account's color, its name in ink and its amount at the right in JetBrains Mono. A total sits at the bottom of its column, level with the other, at the headline size. The mark sits centered under both, the lucide-react check icon in Sea Green text before "Balanced" in ink. A difference shows there instead, in Raspberry text.
- **Figures as buttons:** an amount looks like the others until pointed at, when it's underlined in the line color. It has the focus ring, and its whole row can be clicked.

The account colors are the brand's five in order, then ink, and are the same in the swatches, the bars and the tooltip:

| Figure | Color |
|---|---|
| Cash | Sea Green `#06D6A0` |
| Receivable | Marigold `#FFC145` |
| Payable | Coral `#F78C6B` |
| Tax payable | Cerulean `#118AB2` |
| Owner's equity | Raspberry `#EF476F` |
| Profit to date | Ink |

Each color has the account's name beside it, so it never carries the meaning alone.

### Entries dialog

A dialog titled with the figure and the day, such as "Receivable up to Nov 30, 2026" or "Total owned up to Dec 31, 2026". At the top, the figure as the page shows it and "34 entries". Then one row each: the date, what happened, with the record's link under it and the teammate's name in muted ink, and the amount at the right in JetBrains Mono, with its minus sign when it took from the figure. The list scrolls inside the dialog, with a thin scrollbar in the line color and Show more at its end.

### Words

Balance sheet. As of. Today. What the business owns. What it owes and what belongs to the owner. Cash. Receivable. Payable. Tax payable. Owner's equity. Profit to date. Total. Total owned. Total owed and owner's. Balanced. The two sides don't balance. What the business owns is $120.00 more than the other side. The other side is $120.00 more than what the business owns. Invoice issued. Invoice voided. Payment recorded. Payment deleted. Bill added. Bill changed. Bill paid. Bill marked unpaid. Bill deleted. Opening balance set. Opening balance changed. Opening balance cleared. Show more. Couldn't load more. Close.
