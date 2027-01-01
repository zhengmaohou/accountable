# Intent: the journal

## Problem

The books are hidden. Nobody can see the entries an invoice or a bill made, or follow an account's balance over time.

## Proposed outcome

Every invoice, payment and bill shows an Accounting panel with the entries it made: each line's account, debit and credit, with reversals marked. The Journal page under Accounting lists every entry, newest first, with filters for the account and the dates, and a search by description or document number, each entry linking to the record it came from. Clicking an account anywhere opens its ledger: a chart of its balance over the last 12 months, and every line that touched it with a running balance.

## Constraints

- Everything here is read only. Entries can't be changed from these pages.
- Debits and credits are shown the way an accountant expects: in two columns, with each entry's totals equal.
- The Journal and each ledger stay quick with every entry in the sample data, and load more as you scroll or page.
- The chart matches the dashboard's other charts: the same chart library, the brand's colors in light and dark mode, and the same tooltips.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Entering or editing journal entries.
- Exporting the journal.

## Success criteria

1. npm run check passes.
2. The Accounting panel on an invoice, a payment or a bill shows exactly the entries it made, reversals included.
3. Each ledger's running balance ends at the account's balance in the books.
4. The filters and search find the right entries.
5. On a fresh copy with the sample data, the Journal, the ledgers and the panels are full and look like they belong in the app.

## Decisions

- This change reads the books made by the books change (`origin/week2day4-books`) and doesn't build its own. They weren't merged when Design ran, so the spec links to their `books.md` without copying it, and Build must not start until they're in `main` and `main` is in this branch.
- Payments have no page, so the invoice page's one Accounting panel shows the invoice's entries and each payment's, labelled by payment, including deleted payments and their reversals.
- Each record's document number and name are kept in a table of their own, `journal_documents`, not on the entries: a bill's number and supplier can change without posting anything, and search has to find the current ones. Bills deleted before then have none.
- A ledger is at `/accounting/accounts/<account>`, newest first with balances running in date order; the balance in the books means today's, so future-dated lines sit above it and the chart stops at today.
- The Journal and ledgers load 50 rows at a time, the next 50 as you scroll, with a Load more button for the keyboard.
- When the books are merged in, `books.md` changes with this one: J12 lists one date's entries latest posted first, and J15 and J16 no longer make the Journal a placeholder. The clearing steps in `docs/STATUS.md` clear `journal_documents` too.
