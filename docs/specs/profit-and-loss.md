# Spec: Profit and loss

Part of the [spec](../spec.md), which has the summary, the terms, the quality rules and the index of every area file.

## Profit and loss

**Designed, not built yet.** Until it is, its page says "This report is coming soon. It will show revenue, expenses by category, and the profit or loss, month by month."

The Profit and loss page under Accounting says whether the business is making a profit, and where its money goes. It replaces that page's "This report is coming soon" placeholder ([J15](accounting.md#the-accounting-section)). The section's links and the address, `/accounting/profit-and-loss`, are as [J14](accounting.md#the-accounting-section) says. The section's other pages are the [Journal](journal.md#the-journal), the [Balance sheet](balance-sheet.md#balance-sheet) and [Aged balances](accounting.md#aged-balances).

### Figures

- **O1.** Every figure comes from the books' journal entries ([The books](accounting.md#the-books)), never worked out from the invoices and bills. **Revenue** is the Revenue account's credits less its debits, over the entries dated in the period. Each **category's expenses** are that expense account's debits less its credits. **Total expenses** is the six categories added up, and **profit** is revenue less total expenses, below zero for a loss. The opening balance, payments and bills marked paid touch none of these accounts, so they change nothing here.
- **O2.** Revenue is before sales tax, dated by the invoice's issue date. An expense includes the bill's tax, dated by the bill date (J3). A voided invoice and a deleted or changed bill are cancelled by reversing entries with the same date (J5), so they net to nothing in the period they were in.
- **O3.** The **profit margin** is profit as a percentage of revenue, to one decimal place, such as 23.4%, or -12.0% for a loss. With no revenue it shows a dash, and nothing divides by zero.
- **O4.** Every figure is exact to the cent however large it gets, past the 2^53 cents a browser's numbers hold exactly, as the books' sums are. The backend works out every figure, change and percentage from its own today, and stores none of them. The page adds nothing up itself. The figures are read again when the day changes, and after any save.
- **O5.** The page says in one line, under its title: "Revenue counts when an invoice is issued and expenses on the bill date, so profit isn't the same as cash."

### Periods

- **O6.** A switch picks **Month**, **Quarter** or **Year**. They're calendar months, quarters and years. The page opens on the current month. A period that isn't over yet is marked "so far".
- **O7.** Arrows step back to the period before and forward again. Forward stops at the current period. Back stops at the period holding the first revenue or expense entry. With no such entry, both arrows are off.
- **O8.** A period counts every entry dated in it, including one dated later than today, such as a bill entered ahead. An entry dated after the current period shows once its period arrives.
- **O9.** Changing the switch shows the period of the new size that holds the last month of the one on screen, or this month if that's later than today. So Quarter, from December 2026, shows October to December 2026, and Month, from April to June 2026, shows June 2026.
- **O10.** The period is kept in the address, such as `?period=quarter&start=2026-10`, so refresh, back and forward keep it (N2). An address whose period can't be read, or is outside O7's range, shows the current month.

### Changes

- **O11.** Each figure on the statement shows the same figure for the whole period before, and the change between them. The period before a period so far is the whole one before it, not the same number of days.
- **O12.** The change in revenue, a category, total expenses or profit is the difference as a percentage of the earlier figure's size, rounded to a whole percent, halves away from zero, with its sign: +12%, -8%, 0%. Because it's the size, a loss of $100 after a loss of $200 is +50%. From $0.00 to anything else is "New", never a percentage. From $0.00 to $0.00 shows a dash.
- **O13.** The margin's change is in percentage points, to one decimal place, such as +3.2 points. It's "New" when the period before had no revenue and this one has, and a dash when this one has none.

### The chart

- **O14.** The chart shows the last 12 months, the current one included, whatever period the statement shows. Each month has a bar for revenue and, beside it, a column of expenses stacked by category, Software at the bottom to Other at the top, in the category colors of the Money section's spending chart ([E6](bills.md#bills)). A bold line joins each month's profit, and goes below zero for a loss. Months with nothing show as zero, and the current month is marked "so far".
- **O15.** Pointing at a month shows its profit, revenue, each category's expenses and total expenses, in the same tooltip the dashboard's charts use. A table behind the chart gives screen readers every month's figures.

### The entries behind a figure

- **O16.** Clicking any figure opens the entries behind it: a revenue bar, an expense segment or a profit point in the chart, and any amount or margin in the statement, including the period before's. A change isn't clickable. Revenue lists the entries on the Revenue account, a category those on its account, total expenses those on all six, and profit and margin those on Revenue and all six.
- **O17.** The list holds every entry that adds up to the figure, cancelled ones and the reversing entries that cancel them included, so its amounts add up to it exactly. In a profit or margin list, revenue adds and expenses take away. Entries are newest first, then in the order they were posted, 100 at a time, with Show more for the rest. The figure shown at the top is the whole sum, however many are listed.
- **O18.** Each entry shows its date, its record, what happened, its account and its amount. The record is the invoice's number and the organization it was issued to, or the bill's number and supplier, as they are now, and it links to the invoice's or bill's page. A deleted bill's entries say "Deleted bill", with no link. What happened is Issued, Voided, Added, Changed or Deleted, and an entry that has since been cancelled has a Cancelled chip.
- **O19.** The statement's amounts are buttons, so the keyboard reaches every figure. The chart's shapes are for the pointer only, and every month in the chart can be chosen in the statement with the switch and arrows.

### States and speed

- **O20.** With no revenue or expense entry at all, the chart's place says "Profit and loss will show here once you issue an invoice or add a bill." The statement still shows, at $0.00 with dashes. A list with no entries says so, such as "No entries for Travel in March 2026."
- **O21.** A read that fails says so, with Try again, and never shows zeros as if they were real (N6).
- **O22.** At the limits in Q1, the page's figures and a list's first 100 entries each arrive in under 200ms.

## Screens

### Profit and loss page

The page has the [Accounting pages](accounting.md#accounting-pages)' title and links, with Accounting marked as current in the top bar. Under them is the line in O5, in muted ink. Then come two panels, 12px apart, and the page scrolls.

```
Accounting   [Profit and loss]  Balance sheet  Journal  Aged balances
Revenue counts when an invoice is issued and expenses on the bill date, so profit isn't the same as cash.
+--------------------------------------------------------------------------------------------+
| Last 12 months          (o) Revenue  (o) Software ... (o) Other  -o- Profit                |
|   each month: a revenue bar, a stacked expense column, and the profit line           $60k  |
|                                                                               so far       |
|   Feb   Mar   Apr   May   Jun   Jul   Aug   Sep   Oct   Nov   Dec   Jan                    |
+--------------------------------------------------------------------------------------------+
+--------------------------------------------------------------------------------------------+
| [Month | Quarter | Year]                        (<)  December 2026  (>)                    |
|                                    December 2026     November 2026     Change              |
| Revenue                               $48,200.00        $41,900.00       +15%              |
| Expenses                                                                                   |
|   o Software                           $1,690.00         $1,660.00        +2%              |
|   o Contractors                        $9,037.50         $8,575.00        +5%              |
|   ... the other four categories                                                            |
| Total expenses                        $24,310.00        $22,800.00        +7%              |
| Profit                                $23,890.00        $19,100.00       +25%              |
| Profit margin                              49.6%             45.6%   +4.0 points           |
+--------------------------------------------------------------------------------------------+
```

- **Chart panel:** about 380px tall, headed "Last 12 months", with the legend at the top right. It follows the [chart rules](visual-design.md#charts).
- **Statement panel:** 820px wide at most. The switch is a row of three joined buttons, the chosen one in Sea Green with Midnight text. The arrows are round icon buttons, labeled for screen readers such as "Previous month" and "Next month", either side of the period's name: "December 2026", "October to December 2026" or "2026", with "so far" after it in muted ink.
- **Statement:** a table, with the columns named for the two periods. Amounts and percentages are right aligned in JetBrains Mono. Each category has its round swatch before its name, indented under "Expenses". Total expenses, Profit and Profit margin are semibold. Changes are in muted ink with their sign, never colored, because a rise is good for revenue and bad for expenses. A loss shows with a minus sign, such as -$4,250.00. An amount is underlined when pointed at and shows the focus ring.
- **Entries dialog:** titled with the figure and the period, such as "Travel, December 2026", with the figure's sum under it in JetBrains Mono, or for a margin the percentage and the profit and revenue it comes from. Then one row an entry, as in O18, with the account beside what happened, and the amount on the right, with a minus sign when it takes away. The list scrolls inside the dialog. Close and Escape close it, and focus goes back to the figure that opened it, or, from the chart, to nothing in particular.
