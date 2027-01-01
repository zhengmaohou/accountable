# Spec: The journal and ledgers

Part of the [spec](../spec.md), which has the summary, the terms, the quality rules and the index of every area file.

## The journal and ledgers

**Designed, not built yet.** It was designed against another version of the books than the one in [accounting.md](accounting.md), so the names here and in the files that link here, such as the `/books` routes and the `books/` folders, aren't in the code. [STATUS.md](../STATUS.md) lists what its build has to settle.

The [books](accounting.md#the-books) post an entry whenever money moves. The journal is where people see them: an Accounting panel on each invoice and bill, the Journal page with every entry, and a ledger for each account. All of it is read only. Nothing here adds, changes or deletes an entry, and nothing is worked out again from the invoices and bills: every figure comes from the entries (J12).

### What an entry shows

- **X1.** Wherever an entry shows, it has its date, its description, and its lines in two money columns, Debit and Credit. Each line names its account and has its amount in one of the two, with the other left empty. Debit lines come before credit lines. Under them, a Total row gives the sum of each column, and the two are equal (J3).
- **X2.** Reversals are marked. An entry that cancels an earlier one has a Reversal chip, and the entry it cancels has a Reversed chip. Both stay listed, with their own lines and totals.
- **X3.** Every account name in a panel or on the Journal is a link to that account's ledger (X11).
- **X4.** An entry's description says what happened, then the record's number and who it's with:

| Event | Description |
|---|---|
| `invoice_issued` | Invoice INV-0042 issued, Northwind Traders |
| `invoice_voided` | Invoice INV-0042 voided, Northwind Traders |
| `payment_recorded` | Payment on INV-0042, Northwind Traders |
| `payment_deleted` | Payment on INV-0042 deleted, Northwind Traders |
| `bill_added`, `bill_paid` | Bill AC-118 added, Acme Software. Bill AC-118 paid, Acme Software |
| `bill_changed`, `bill_unpaid`, `bill_deleted` | Bill AC-118 changed, Acme Software. The others end "marked unpaid" and "deleted" in the same place |
| `opening_balance_set`, `opening_balance_changed`, `opening_balance_cleared` | Opening balance set. Opening balance changed. Opening balance cleared |

  The **document number** is the invoice's number, for its payments too, or the supplier's bill number. The opening balance has none. An invoice's number and Bill to never change once it's issued. A bill's are the ones it has now: correcting its number or supplier, or renaming the supplier, changes what its entries' descriptions say, though the entries themselves don't change (J6). A deleted bill's entries keep the number and supplier it had when it was deleted.
- **X5.** A bill deleted before this change left no number or supplier behind, so its entries say "Bill added", "Bill deleted" and so on, and a search for its number doesn't find them.

### The Accounting panel

- **X6.** Every invoice's page and every bill's page has an Accounting panel with exactly the entries that record made, reversals included, oldest first, in the order they were posted.
- **X7.** An invoice's panel has the invoice's own entries and those of every payment recorded against it, together. Payments have no page of their own, so this is where a payment's entries are seen, each named as a payment by its description (X4). A deleted payment's entry and its reversal stay in the panel.
- **X8.** A bill's panel has the bill's entries and its paid entries.
- **X9.** A record that has posted nothing still has the panel. A draft invoice's says "No entries yet. Issuing this invoice posts the first." An issued invoice or a bill with no money in it says "No entries. Nothing here has moved money." The panel follows every save on the page, such as a payment recorded or a bill marked paid, without a refresh.

### The Journal

- **X10.** The Journal, at `/accounting/journal`, lists every entry, newest first: by date, and on one date the latest posted first. Each entry's description links to the record it came from (J4): the invoice, a payment's invoice, the bill, or Company settings for the opening balance. A deleted record's link opens its "no longer exists" page (N4). Above the entries are:
  - **Account:** All accounts, or one of the twelve (J1). An account keeps the entries with a line in it, each still showing all its lines, so its totals stay equal.
  - **From** and **To:** dates, either or both, with both days included. If From is after To, the page says "From can't be after To." and keeps the list it had.
  - **Search:** matches the description, which holds the document number and the name (X4), ignoring case (K2), over every entry, not only those loaded. It updates as you type.

  The filters and the search work together, and stay in the address, so coming back from a record returns to the same list (T4).

### Ledgers

- **X11.** Each account has a ledger, at `/accounting/accounts/<account>`, such as `/accounting/accounts/cash` or `/accounting/accounts/expense_travel`. It's opened by clicking the account's name (X3). An address naming no account shows "This page no longer exists" (N4). A ledger shows the account's name, its balance today (J2), a chart and every line that touched it.
- **X12.** The lines are newest first, each with its date, its entry's description, linking to the record as on the Journal, its debit or credit, its Reversal or Reversed chip, and the running balance: the account's balance after that line, counting every line before it in date order, and on one date in the order posted. The running balance follows the account's usual side (J2), so it shows a minus sign when the account has gone the other way.
- **X13.** The balance today counts every entry dated up to and including today, and the running balance of the newest line dated today or earlier equals it. A line dated after today, such as a bill dated next month, sits above that, says "After today" beside its date, and carries the running balance on.
- **X14.** The chart shows the balance at the end of each of the last 12 months, including this one, whose figure is the balance today and is marked "so far". Lines dated after today aren't in it. With nothing but zeros to show, it says "No balance in the last 12 months."

### Loading and empty lists

- **X15.** The Journal loads 50 entries at a time, and a ledger 50 lines. Scrolling near the end loads the next 50, and a Load more button under the list does the same, for the keyboard. Under the list it says how many are showing, such as "50 of 231 entries". No row shows twice or is skipped, even when a teammate's save adds entries between one load and the next: if the total has changed, everything loaded is read again. A new filter or search starts again from the top. A panel shows all its record's entries at once.
- **X16.** With no entries at all, the Journal says "No entries yet. Issuing an invoice or adding a bill posts the first." With filters or a search that match none, it says "No entries match." with Clear filters. A ledger with no lines says "Nothing has touched this account yet." A read that fails says so with Try again (N6), and what's already showing stays.

At the limits in Q1, a page of the Journal, searched or not, and a ledger each arrive in under 200ms, and each page opens in under a second.

## Screens

Every figure, date and document number is in JetBrains Mono. Money has its currency and cents, such as $1,250.00. The chips are the quiet chip for Reversed and the small Information chip for Reversal. The panels and the pages use the tokens only, in light and dark mode.

### Accounting panel

A panel headed "Accounting". Each entry has its date and description on its first line, with its chip, then a small table with the columns Account, Debit and Credit, the money right-aligned, and the Total row in semibold. Entries are separated by space. On the invoice's page it's at the foot of the 480px left column, under Payments, or under the Lines panel on a draft. On the bill's page it's in the right column, under the notes.

### Journal page

The page title, "Journal", then one row with the search box, Account, From and To. Below, one panel holds the entries, with the column headings Date, Description and account, Debit and Credit once, at the top. An entry's first row has its date, its description as a link and its chip. Its lines follow, each with the account's name indented under the description, credit lines indented further, as in a written journal, then the Total row. Entries are separated by space, not lines, and every entry keeps the same columns, so debits and credits line up down the page.

### Ledger page

The title is the account's name, with "Balance today" and the figure at the headline figure size under it, and a link back to the Journal. Then the chart on a full-width panel, headed "Balance, last 12 months", and under it the lines on a panel, with the columns Date, Description, Debit, Credit and Balance.

The chart follows [Charts](visual-design.md#charts) and is drawn like the payments chart on the dashboard: a column for each month in ink with 4px rounded tops, every month named, the current month in the soft bar color with "so far" above it, a money axis on the right shortened as `$40k`, and the shared tooltip with the month and its balance. A balance below zero draws its column downwards from zero. A table behind the chart gives screen readers each month's balance.
