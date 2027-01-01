# Spec: Accounting

Part of the [spec](../spec.md), which has the summary, the terms, the quality rules and the index of every area file.

## The books

- **J1.** Accountable keeps double-entry books in the background. Every event that moves money posts a journal entry by itself, with nothing to fill in or switch on. Nobody can enter, change or delete an entry.
- **J2.** The chart of accounts is fixed. There's no way to add, rename or remove an account.

| Account | Kind | A balance above zero is |
|---|---|---|
| Cash | Asset | Debit |
| Receivable | Asset | Debit |
| Payable | Liability | Credit |
| Tax payable | Liability | Credit |
| Owner's equity | Equity | Credit |
| Revenue | Revenue | Credit |
| Software, Contractors, Travel, Office, Marketing and Other expense, one for each bill category | Expense | Debit |

- **J3.** These events post these entries:

| Event | Debit | Credit | Dated |
|---|---|---|---|
| An invoice is issued | Receivable, its total | Revenue, its subtotal. Tax payable, its tax | Its issue date |
| A payment is recorded | Cash | Receivable | The payment's date |
| A bill is added | Its category's expense, its total, tax included | Payable | Its bill date |
| A bill is marked paid, or added already paid | Payable, its total | Cash | The date it was paid |
| An opening balance is saved | Cash | Owner's equity | The opening balance's date |

  Tax on a bill is part of the expense, because Accountable doesn't claim tax back. A bill added already paid posts both of a bill's entries. A draft invoice and a quote post nothing.

- **J4.** Every entry balances: its debits equal its credits, to the cent. Amounts are whole cents, and each line is a debit or a credit of more than zero. A line that would be zero is left out, such as Tax payable on an invoice with no tax, and an event whose total is zero, such as a bill of $0.00 or an opening balance of $0.00, posts no entry. An opening balance below zero, for an overdrawn account, credits Cash and debits Owner's equity.

### Reversing

- **J5.** An entry is never changed or deleted. What it recorded is cancelled by a reversing entry: the same lines with debit and credit swapped, on the same date, which names the entry it reverses. An entry is reversed at most once. So each month's figures match the records as they are now.

| Change | Entries |
|---|---|
| An invoice is voided | Reverses the issue entry, on the issue date |
| A payment is deleted | Reverses the payment's entry |
| A bill's amount, tax, category or bill date is changed | Reverses the bill's entry and posts a new one |
| A paid bill's amount, tax or paid date is changed | Reverses the paid entry and posts a new one |
| A bill is marked unpaid | Reverses the paid entry. The Undo that marks it paid again posts a new one |
| A bill is deleted | Reverses the bill's entry, and the paid entry if it's paid |
| The opening balance's amount or date is changed | Reverses its entry and posts a new one |
| The opening balance is removed | Reverses its entry |

  Only what an entry holds counts as a change. Editing a bill's supplier, bill number, due date or notes posts nothing, and nor does a save that alters nothing, or a change to the company settings that leaves the opening balance as it was.

### What each entry records

- **J6.** An entry is posted in the same database transaction as the change that causes it. A save that fails leaves neither, so a record never exists without its entry, nor an entry without its record.
- **J7.** Each entry records its date; what it records (an invoice, a payment, a bill, a bill's payment or the opening balance) and which one; the event (issued, voided, recorded, added, paid, changed, unpaid, deleted, set or removed); who made the change, from their token (U7); and when it was posted. Both entries of a change, the reversal and the new one, say changed. It also keeps a few words that name the record as it was then, such as "INV-0042, Harbor & Pine", "Payment on INV-0042, Harbor & Pine", "Bill NS-10471, Northwind Software" or "Opening balance", so a deleted record's entries can still be read. A reversing entry keeps the words of the entry it reverses.
- **J8.** The records that already exist when the books come in get their entries in the same upgrade, as they stand then: each issued invoice, each void one with its reversal, each payment, each bill, each paid bill's payment, and the opening balance. Earlier versions of a record, and records deleted before then, can't be rebuilt. Each entry is put down to whoever the record names: who issued or voided the invoice, who recorded the payment, who added the bill, who last changed a paid bill or the settings. A record that names nobody gives an entry that names nobody.

## Balances and figures

These are what the reports are made from. The [balance sheet](balance-sheet.md#balance-sheet) is the only one that shows them so far. [Profit and loss](profit-and-loss.md#profit-and-loss), designed and not built, has its own reads.

- **J9.** Any account's balance on any date adds up its lines in the entries dated up to and including that date. It's above zero on the account's own side (J2), and below zero on the other, such as an overdrawn Cash.
- **J10.** The opening balance is the cash at the start of its day, so cash that moved before that day is already in it. In a balance as of that day or later, Cash leaves out its lines dated before it, and Owner's equity takes them in instead. So Cash on today is the dashboard's Cash today ([Y9](cash-flow.md#the-cash-balance)), and the books still balance. The entries themselves are as J3 says. A balance as of an earlier date, or with no opening balance, adds up every line.
- **J11.** Each account has totals month by month: each month's debits and credits, from the entries dated in it, and its balance at the month's end (J9, J10). Because of J10, Cash and Owner's equity in the opening balance's month can end somewhere other than the month before plus that month's debits and credits.
- **J12.** The entries behind any figure can be listed: behind a balance, or behind a month's totals. Each comes with its lines and the record it came from: an invoice for an invoice or a payment, a bill for a bill or its payment, and Company settings for the opening balance. A deleted bill's entries still name it, and its address says the bill no longer exists (N4). The balance sheet also asks for several accounts at once, a page at a time ([Z18](balance-sheet.md#the-reads)).
- **J13.** These always hold, on the sample data and after every kind of change:
  - every entry balances
  - the books as a whole balance: all debits equal all credits
  - Receivable equals what the issued invoices say is still owed
  - Payable equals the total of the unpaid bills

  The last two count every entry, whatever its date, so a bill dated in the future is in both. `backend/tests/test_books_checks.py` checks all four, and later changes don't edit that file.

## The Accounting section

- **J14.** Accounting is the last of the top bar's sections ([N1](shell.md#app-shell)). It has four pages: Profit and loss, at `/accounting/profit-and-loss`; Balance sheet, at `/accounting/balance-sheet`; Journal, at `/accounting/journal`; and Aged balances, at `/accounting/aged-balances`. The section's link opens Profit and loss, as does `/accounting`.
- **J15.** The Balance sheet page is built ([Z1 to Z21](balance-sheet.md#balance-sheet)), and so is Aged balances ([J16](#aged-balances)). Profit and loss is designed in [profit-and-loss.md](profit-and-loss.md#profit-and-loss), not built. Until its report is built, each of the other two pages says it's coming and what it will show, and reads nothing from the backend.

| Page | Says |
|---|---|
| Profit and loss | This report is coming soon. It will show revenue, expenses by category, and the profit or loss, month by month. |
| Journal | This report is coming soon. It will list every journal entry, with its debits and credits and the invoice, payment or bill it came from. |

## Aged balances

- **J16.** Aged balances shows who owes the business money and for how long, and whom the business owes. It's at `/accounting/aged-balances`, reached from its link in the Accounting section (J14), or from Accounting in the menu ([N7](shell.md#app-shell)). It only reads: nothing on it changes a record. It works from the invoices, their payments and the bills, not from the books, and on any day its two totals are the books' Receivable and Payable (J9, J13).
- **J17.** It has two views, chosen by a switch: **Customers owe us**, the open one to start with, and **We owe suppliers**.
- **J18.** A date picker, labeled **Balances on**, shows the balances as they stood at the end of that day. It starts on today, and takes no later day: one typed into it gives way to the day shown on leaving the box. The view and an earlier date are kept in the address, as `view=suppliers` and `date=2026-11-30`, so refresh, back and forward keep them (N2). With today chosen, the address has no date, so the page follows the day as it changes. A date in the address that isn't a real day, or is after today, shows today's balances and is dropped from the address. An emptied or half-typed date leaves the page as it was.

## What counts on a day

- **J19.** What a customer owes on a day is each invoice issued on or before that day, its total less the payments dated on or before it. Drafts never count, and nor does a void invoice, on any day, even one before it was voided.
- **J20.** What we owe a supplier on a day is each bill dated on or before that day that wasn't paid by then: unpaid now, or with a paid date after the day. A bill paid on the day no longer counts.
- **J21.** The records are read as they are now. A payment or a bill since deleted isn't there, an edited bill shows its new figures on every day, and a bill since marked unpaid is owed on every day from its bill date.
- **J22.** An invoice or a bill with nothing owed on the day isn't listed, nor is an organization with nothing owed. A customer's money is listed under the organization the invoice was issued to (V11). One organization can appear in both views, and its two amounts are never netted off.
- **J23.** With today chosen, what customers owe equals Owed to us on the dashboard (V29). What we owe equals the dashboard's What we owe (E21) less any unpaid bill dated after today, which isn't owed yet.

## The five parts

- **J24.** Money is aged by its due date. The days past due are the days from the due date to the chosen date, and each invoice or bill falls whole, at what's owed on it, in one part:

| Part | Days past due |
|---|---|
| Not yet due | 0 or less, so one due on the chosen date is here |
| 1 to 30 days | 1 to 30 |
| 31 to 60 days | 31 to 60 |
| 61 to 90 days | 61 to 90 |
| Over 90 days | 91 or more |

- **J25.** An organization's five parts add up to its total, and the totals row adds up the organizations, part by part. The backend works all of it out in whole cents, exact however large it gets.
- **J26.** The list starts with whoever has the oldest money outstanding: by the earliest due date among the organization's open invoices or bills, then the larger total, then the name, ignoring case.

## The page

- **J27.** Each organization's row has its name, a horizontal bar of its parts, the amount in each of the five parts, and its total. The bar runs from Not yet due at the left to Over 90 days at the right, in the [part colors](visual-design.md#stage-chip-and-chart-colors), and its length is its total against the largest total in the view. A part too small to see at that scale is drawn 4px long, and an empty part isn't drawn. A part with nothing in it shows $0.00 in muted ink. Pointing at a bar shows the organization's name, each part's name, swatch and amount, and the total.
- **J28.** Clicking an organization's row, or pressing Enter or Space on its name, opens its open invoices or bills under the row, and closes them again. Several can be open at once. They're listed with the earliest due date first, each with its number, which opens its page, its issue date or bill date, its due date, its days past due (left empty while it isn't yet due), its part, and what was owed on it on the chosen date. Above them is a link to the organization's page. Changing the view closes them all.
- **J29.** With nothing owed on the chosen date, there's no table or totals row. The page says "Nothing owed to us." or "We owe nothing.", and for an earlier date, "Nothing was owed to us on Nov 30, 2026." or "We owed nothing on Nov 30, 2026."
- **J30.** The page reads its figures again when the day changes, as the dashboard does. A read that fails is handled as in N6. At the limits in Q1, its data arrives in under 200ms and the page opens in under a second.

## Screens

### Accounting pages

The page title, "Accounting", sits at the top left, with links to the four pages after it, in the order in J14. The current page's link is a semibold pill in the panel color, and the others are plain ink, with the panel color under the pointer. They're links, so the keyboard reaches them and each has its own address (N2). The top bar's Accounting stays marked as current on all four.

On the Balance sheet, its [own screen](balance-sheet.md#screens) follows. On a page whose report is still to come, below is one panel across the page, with the report's name as its section heading and J15's sentence under it in muted ink. The browser's tab names the page, such as "Journal | Accountable". Everything uses the color tokens, so the pages follow light and dark mode.

### Aged balances page

The title and the links are the section's, as above, and the browser's tab says "Aged balances | Accountable". Under them, on one line, are the switch at the left and Balances on, with its date input, at the right. The switch is two buttons side by side, the chosen one in Sea Green with Midnight text and the other a secondary button, each saying whether it's pressed.

Below is one table on a panel. Its columns are Customer or Supplier, then the bar, with no visible heading, then Not yet due, 1 to 30 days, 31 to 60 days, 61 to 90 days, Over 90 days and Total. Each part's heading has its swatch beside its name, which is the chart's legend. Amounts are in JetBrains Mono at the right of their column, with their cents, and totals are semibold. All of it fits at 1280px wide. The totals row, labeled Total, sits at the bottom, set apart by the page color, with no bar and no line above it.

```
| Accounting  Profit and loss  Balance sheet  Journal  [Aged balances]            |
| [Customers owe us] [We owe suppliers]                  Balances on [12/31/2026] |
|---------------------------------------------------------------------------------|
| Customer      |          | Not yet due | 1 to 30 | 31 to 60 | ... | Total       |
| Ironwood      | ▇▇▇▇▇▇   |       $0.00 |   $0.00 |    $0.00 | ... |  $9,800.00  |
|   Organization's page                                                           |
|   INV-0012  Issued Aug 1  Due Aug 31  122 days  Over 90 days         $9,800.00  |
| Harbor & Pine | ▇▇▇      |   $4,200.00 |   $0.00 | $1,100.00| ... |  $5,300.00  |
| Total         |          |   $4,200.00 |   $0.00 | $1,100.00| ... | $15,100.00  |
```

Each bar is 10px tall with 4px rounded ends and 2px gaps in the panel color between parts, built with Recharts, as the dashboard's charts are, with the same tooltip. The bars are hidden from screen readers, because the row's cells say the same. A row that opens has a chevron before its name, which points down while it's open.
