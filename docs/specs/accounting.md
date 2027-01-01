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
- **J15.** The Balance sheet page is built ([Z1 to Z21](balance-sheet.md#balance-sheet)). Profit and loss is designed in [profit-and-loss.md](profit-and-loss.md#profit-and-loss), not built. Until its report is built, each of the other three pages says it's coming and what it will show, and reads nothing from the backend.

| Page | Says |
|---|---|
| Profit and loss | This report is coming soon. It will show revenue, expenses by category, and the profit or loss, month by month. |
| Journal | This report is coming soon. It will list every journal entry, with its debits and credits and the invoice, payment or bill it came from. |
| Aged balances | This report is coming soon. It will show what customers owe and what the business owes suppliers, grouped by how overdue it is. |

## Screens

### Accounting pages

The page title, "Accounting", sits at the top left, with links to the four pages after it, in the order in J14. The current page's link is a semibold pill in the panel color, and the others are plain ink, with the panel color under the pointer. They're links, so the keyboard reaches them and each has its own address (N2). The top bar's Accounting stays marked as current on all four.

On the Balance sheet, its [own screen](balance-sheet.md#screens) follows. On the other three, below is one panel across the page, with the report's name as its section heading and J15's sentence under it in muted ink. The browser's tab names the page, such as "Journal | Accountable". Everything uses the color tokens, so the pages follow light and dark mode.
