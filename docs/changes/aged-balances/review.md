## Review of aged-balances

Reviewed: the working tree against `main` (merge base `f739f88`), 5 commits, 53 files, with no uncommitted or untracked files. Plan: `/home/runner/work/accountable/accountable/docs/changes/aged-balances/plan.md`. No checks or tests were run, as you asked.

Not read: None.

### Important

1. **A failed read on a new day removes the balances already on screen.** `today` is part of the query key, so a new day starts a new query. The old figures show only as `placeholderData`, which TanStack drops once the new read fails (`status === 'pending'` only, `node_modules/@tanstack/query-core/src/queryObserver.ts:643-646`).
   - To trigger it, leave the page open on today, let the date change, and have that read fail.
   - The table and any open rows are replaced by "Couldn't load this."
   - If the failure is a lost connection, `LoadFailed` returns nothing, so only the title and controls are left under the connection message.
   - N6 says what's already showing stays, and J15 says a failed read is handled as in N6. The dashboard keeps its figures in this case.
   - The tests only fail the first read (`frontend/src/accounting/AgedBalances.test.tsx:320`). To confirm by test, load the page, move the date on, fail the second read and look for the table.

   `/home/runner/work/accountable/accountable/frontend/src/accounting/queries.ts:49-53`. (J15, N6) Pass: bugs, matches the spec.

2. **The API table in `backend.md` describes a different route from the one built.**
   - It says `side` is `receivable` or `payable`. The code takes `customers` or `suppliers`, so the documented values get a 422.
   - It says the reply has the backend's `today` as well as the day it's for. The reply has only `on`, `organizations`, `parts` and `total` (`backend/accountable/accounting/schemas.py:56-63`).
   - The Prices rule at line 243 also still says `CentsSum` serves only the bills, invoices and cash flow routes ("all three").

   `/home/runner/work/accountable/accountable/docs/specs/backend.md:373`. (J1, J2) Pass: described by the spec (AGENTS.md requires the spec to match).

### Nits

1. **No test would catch J7's "issued to" rule breaking.** Every test invoice has the same organization on the invoice and on its deal (`backend/tests/test_aged_balances.py:46-55`). Listing money under the deal's organization would still pass.
2. **Slow tests are left without their times.** Plan step 7 says to give the time of any test that can't get under a second. `docs/STATUS.md:1188` names only kinds of test, so the owner can't judge how far the intent's one-second constraint is missed.

### Checked

- **Bugs:** covered the parts and day boundaries, both queries, ordering and totals, date parsing, the address and date box, bar scaling, the tooltip and the sample bills. Found Important 1.
- **Security:** the new route only reads, takes checked values and uses no raw SQL, and names are drawn as plain text. Found nothing.
- **Matches the spec and plan.md:** checked J1 to J15 and the plan's file list and proof against the code and tests. Found Important 1 and both nits. STATUS.md also records that the full `npm run check`, speed tests included, is still to be run (success criterion 1).
- **Described by the spec:** checked the area files, the index and the file tree. Found Important 2.
- **Follows STANDARDS.md:** style left out as asked. Found nothing else.
