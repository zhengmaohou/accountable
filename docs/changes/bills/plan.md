# Plan: bills

This plan turns the bills intent, and the spec already updated on this branch (BL1 to BL24), into build work. The intent wins over the spec, and the spec wins over this plan. If the build shows the spec is wrong, fix the spec in the same change and say so in `docs/STATUS.md`.

The plan ends with the build. ui-check, the review, `docs/IMPROVE.md` and the walk on Supabase come after it.

There's no new dependency. lucide-react 1.66 has `Receipt`, `CircleCheck` and `Undo2`, Recharts 3.10 stacks bars, and a Sonner message can carry a button, as the product's archived message does (checked in `node_modules` and `products/queries.ts`).

## Files that change

### What the parts agree on

**API**

- `GET /api/bills` gives every bill as `{id, organization_id, organization_name, number, bill_date, due_date, amount_cents, tax_cents, total_cents, category, notes, paid_on}`, by due date, then id. `?organization_id=7` gives one supplier's.
- `POST /api/bills` takes `organization_id`, `number`, `bill_date`, `amount_cents`, `category`, and optionally `due_date`, `tax_cents` and `notes`. It answers 201 with the detail: the row plus who added and changed it.
- `GET /api/bills/{id}` gives the detail or a 404. `PATCH` takes any of those fields and `paid_on`, a date, never null. `DELETE` answers 204.
- `POST /api/bills/{id}/mark-paid` and `/mark-unpaid` take no body and give the detail.
- `GET /api/bills/summary` gives `{today, owed, overdue, due_soon, due, months}`. The first three are `{total_cents, count}`. `due` lists the bills due in the next 30 days. Each month has `month`, `label`, `total_cents` and an amount for each of the six categories.
- A bad field gets a 422 with BL14's message beside it, as `{"detail": "Check the form.", "fields": {...}}`.

**Backend, between files**

- `bills/tables.py` gives `bills`, `number_key()`, `CATEGORIES`, `HOLDS` and `RECORDS`. `number_key` is two lines of its own, as the product's is, so `bills/` imports only `crm/tables.py`.
- `main.py` adds one `Area` at the end of `AREAS`, with the router, the messages and the hold.
- `cli.py` adds bills to `RECORDS` and fills the sample bills last, after the CRM's organizations.
- The summary makes two reads: the unpaid bills with their suppliers' names, and the 12 months' bills, grouped by month in Python with `months.last_months`. No SQL date function, so SQLite and Postgres agree.
- Rules that need the saved bill (due date before bill date, a date paid in the future, a number taken, a supplier that doesn't exist) are checked in the router, under the write lock, as `api.FieldError`.

**Frontend, between files**

- `bills/bills.ts` gives the six categories with their color tokens, `statusOf(bill, today)`, the due date 30 days on, and the $1 billion limit.
- `DataTable` gains an optional `rowExtra(row)`, a button before Edit, and `RecordHeader` an optional `extra`. With neither, both behave as today.
- `App.tsx` adds the Bills section, the two routes, the Bills panel to `ORGANIZATION_PANELS` and Money to `DASHBOARD_SECTIONS`. It hands the CRM's `OrganizationForm` to the Bills pages and panel, for the supplier picker's "Add".
- The form's field names are the API's, so a 422 lands beside its box. `/bills` keeps `status` and `supplier` in the address, with the search, sort and page.
- Query keys are `["bills"]`, `["bills", id]` and `["bills", "summary"]`.

### Docs

- `docs/spec.md` and `docs/specs/*.md`: already updated. The build corrects anything it finds.
- `docs/STATUS.md`: bills in what's done, the run instructions, and `bills` in the SQL that clears the sample data.

### Backend

- New: `bills/__init__.py`, `tables.py`, `schemas.py`, `router.py`, `sample_data.py`, and `migrations/versions/0007_bills.py`.
- `0007` creates `bills` with its who columns, the unique index on `(organization_id, number_key)`, ids never reused, and row-level security on Postgres. It adds no rows.
- Changed: `main.py`, `cli.py` and `migrations/env.py`, each by the few lines above.

### Frontend

- New in `frontend/src/bills/`: `queries.ts`, `bills.ts`, `BillForm.tsx`, `DeleteBill.tsx`, `BillMarks.tsx`, `OrganizationBills.tsx`, `MoneySection.tsx`, `charts/DueTimeline.tsx`, `charts/SpendingChart.tsx`, `pages/Bills.tsx` and `pages/Bill.tsx`.
- Changed: `App.tsx`, `components/DataTable.tsx` and `components/RecordLayout.tsx`. No color token is new, and nothing in `crm/` changes.

### Tests

- New: `backend/tests/test_bills.py`, `test_bills_summary.py`, a test file beside each new frontend file, and `e2e/bills.spec.ts`.
- Changed, backend: `conftest.py` (`Make.bill()`), `test_sample_data.py`, `test_cli.py`, `test_delete.py`, `test_migrations.py`, `limits_data.py`, `test_limits.py`, `test_every_route.py`, `test_search.py` and `test_layout.py`.
- Changed, frontend: `App.test.tsx`, `main.test.tsx`, `DataTable.test.tsx` and a `RecordHeader` test.
- Changed, end to end: `helpers.ts` (`SECTIONS`, `addBill`), `dashboard.spec.ts`, `quality.spec.ts`, `data.spec.ts`, `failures.spec.ts`, `menu.spec.ts` and `stress.spec.ts`.

### Sample bills

- Five suppliers go into `organizations`: Lumen Stack (software), Tern & Co Design (contractor), Orchard Row Properties (landlord), Wayfarer Travel Desk and Signal Yard (marketing). None matches the text the search tests type.
- Stonebridge Accounting, a sample customer, bills us each quarter under Other, so one organization is both.
- About 70 bills: four suppliers bill every month on a set day, travel is occasional, and four large bills are several times the usual.
- A regular bill is unpaid if its due date is today or later. Three more are overdue, by 4, 12 and 27 days. Every other bill is paid, between its bill date and today.
- Rent has no tax, and two suppliers charge tax at different rates.

## Order of work

Four phases. Each ends with `npm run check:quick` passing, and Phase 4 with `npm run check`. Each new test is seen to fail once, by breaking a copy of the code it covers and putting the copy back, never through git. Any look at the app runs on a temporary database through `ACCOUNTABLE_DB`.

### Phase 1: the shared table and header, with no visible change

1. `rowExtra` in `DataTable` and `extra` in `RecordHeader`, with their tests.

Done when the check passes and no existing test changed what it expects.

### Phase 2: bills on the backend

1. `bills/tables.py`, migration `0007` and `env.py`, with the `test_migrations.py` changes.
2. `schemas.py` and the routes for adding, reading, editing, deleting and marking, the area in `main.py`, `Make.bill()` and `test_bills.py`.
3. The hold, with the `test_delete.py` changes.
4. `GET /bills/summary` and `test_bills_summary.py`.
5. `sample_data.py` and `cli.py`, with `test_sample_data.py` and `test_cli.py`.
6. `limits_data.py`, `test_limits.py`, `test_every_route.py`, `test_search.py` and `test_layout.py`.

### Phase 3: bills on the frontend

1. `bills.ts` and `queries.ts`, with their tests.
2. `BillMarks.tsx`, `BillForm.tsx` and `DeleteBill.tsx`.
3. The Bills table and the bill's page, the section and routes in `App.tsx`, and the App and main tests.
4. The organization's Bills panel.
5. The Money section: the three figures, then the timeline, then the spending chart.

### Phase 4: end to end, and finish

1. `addBill` and `SECTIONS` in `e2e/helpers.ts`, then `e2e/bills.spec.ts`.
2. The other end-to-end specs listed above.
3. The spec, for anything the build found, then `docs/STATUS.md`.
4. `npm run check` until it passes, reading its list of unit tests at a second or more.

## Risks

Most damaging first.

1. **The owner's records, or the team's.** `0007` runs on whatever database the app starts on, and nothing takes it back. No agent starts the app on `data/accountable.db`. On Supabase, a table without row-level security stops the shared app at its next start, so the offline Postgres test checks the statement is there. Phases 2 and 4.
2. **Three branches at once.** `quotes` and `invoices` will each add a migration `0007` and touch `main.py`, `cli.py`, `App.tsx`, `DataTable`, `RecordHeader` and `e2e/helpers.ts`. Changes to those stay small and additive, so the merge is a matter of keeping both. The one-head test fails the merge until the later migration is renumbered. All phases.
3. **The dashboard no longer fits one screen.** `dashboard.spec.ts` checks the page doesn't scroll at 1440 by 900, and the Money section makes it scroll. The test changes to what H10 says: the dashboard's own part still ends at the window's foot, and Money starts below it. Phases 3 and 4.
4. **A bill's money drifts by a cent.** The form reads each box with `parsePrice` and adds whole cents. The backend takes strict whole numbers and works out every total itself. The $1 billion limit keeps the dashboard's sums exact in the browser. Phases 2 and 3.
5. **A day out.** Overdue, due in 30 days and the month a bill counts in all turn on a date. Due today isn't overdue, and 30 days on is counted in days, not as a month. Tests fix today and try each edge, a month's end and a leap day. The browser reads dates with `parseISO` only. Phases 2 and 3.
6. **One supplier gets two bills with a number.** The check runs under the write lock and the unique index backs it. Postgres aborts the transaction on the index's refusal, so the router catches it outside `db.writing()`, as products do. A test takes the check out to reach the index and expects a 422. Phase 2.
7. **Five more organizations.** `test_sample_data.py` counts 24, and the end-to-end tests search the sample data by name. The supplier names avoid the text those tests type, and each test that counts organizations is found and changed. Phases 2 and 4.
8. **Charts in jsdom.** jsdom lays nothing out. The timeline is a CSS grid of 31 columns with each block's height as a percentage, so a test can read both. The spending chart is tested as the other Recharts charts are. Phase 3.
9. **Unit tests over a second.** Seeding now adds 70 bills, and the limits file 2,000. Table tests use a handful of rows and `fill`, and the summary tests build their own few bills, not the sample data. All phases.
10. **Tab stops and the top bar.** `quality.spec.ts` counts Tab presses, and a seventh section moves each count by one. The same file checks the bar stays on one line at 1280px. Phase 4.
11. **A row that leaves under a filter.** Marking a bill paid under Unpaid takes its row out. The table already moves focus to its search box when a row leaves with focus, built for archived products. A test proves it does for a filter too. Phase 3.
12. **An area reaches into another.** The bill form can't import the CRM's organization form, so `App.tsx` hands it over. The layout tests, now with a real later area to check, fail on any import across. Phases 2 and 3.
13. **Spec claims that no test tries.** Each line of BL1 to BL24 has a test below, and the review checks for claims without one. All phases.

## Proof

`npm run check` runs everything below. The existing tests still pass, with only the changes listed under Tests.

The intent's success criteria:

1. `npm run check` passes, at the end of Phase 4.
2. A bill can be added, edited, marked paid and marked unpaid: the first test in `e2e/bills.spec.ts`, over `test_bills.py` and the form and table tests.
3. The dashboard's figures and chart match the bills: `test_bills_summary.py`, `MoneySection.test.tsx`, and the Money test in `e2e/bills.spec.ts`.
4. A bill number used twice for one supplier is refused: `test_bills.py` through the API, `BillForm.test.tsx` and `e2e/bills.spec.ts` through the page.
5. An overdue bill shows as overdue in the list and on the dashboard: `bills.test.ts`, `Bills.test.tsx`, `test_bills_summary.py` and `e2e/bills.spec.ts`.
6. A fresh copy is full of realistic figures: `test_sample_data.py` and `e2e/data.spec.ts`.

### Unit tests: backend (pytest)

- `test_bills.py`: add, read, edit and delete through the API, with who added and changed each. A save that alters nothing writes nothing. A missing id is a 404.
- `test_bills.py`: each rule and message in BL14, at and past each limit. `49.5`, `"4950"`, `true` and a negative amount are refused. No request can set the total.
- `test_bills.py`: the due date 30 days on when none is sent, across a month's end and a leap day. An edit is checked against what's saved.
- `test_bills.py`: numbers unique for one supplier in any case and either form of an accented letter, the same number for two suppliers, a bill's own number in capitals, a move to a supplier that has the number, and the index's refusal as a 422.
- `test_bills.py`: mark paid sets the backend's today, a second mark changes nothing, mark unpaid clears it, and `paid_on` can't be null or in the future.
- `test_bills.py`: one supplier's bills alone, and a bad field getting the bills area's message.
- `test_bills_summary.py`: with today fixed, a bill due today, 30 days on and 31, one overdue by a day, and paid bills left out.
- `test_bills_summary.py`: spending by bill date at a month's and a year's turn, bills outside the 12 months left off, every category in every month, and no bills at all.
- `test_delete.py`: an organization with bills gets the 409 in the dialog's words, and deletes once its bills are gone or moved. The bills area's hold is the only one.
- `test_migrations.py`: `0007` builds what `bills/tables.py` declares, keeps an older database's rows and adds no bills. On Postgres the two amounts are `bigint`s and row-level security is on.
- `test_sample_data.py`: each line of M3 for bills and suppliers, on the 1st, the last day of a month and February 29. 29 organizations.
- `test_cli.py`: seed and empty name the bills, seed gives 70 and empty leaves none.
- `test_limits.py`: 2,000 bills. `/api/bills` and `/api/bills/summary` are quick, and each makes no more than two queries.
- `test_every_route.py`, `test_search.py`, `test_layout.py`: the bills routes get every security check, a bill's number finds nothing in the search, and `bills/` imports only `crm/tables.py`.

### Unit tests: frontend (Vitest)

- `bills/bills.test.ts`: the status on the due date, the day after and once paid, the due date 30 days on, and the six categories in order.
- `bills/BillForm.test.tsx`: each message beside its field, the due date following the bill date until typed over, and staying put in an edit.
- `bills/BillForm.test.tsx`: the total as it's typed, a taken number from the API, a supplier added from the picker, Date paid only for a paid bill, and a save sent once.
- `bills/pages/Bills.test.tsx`: the columns, chips and dots, the default order, the filter's counts, one supplier's view and each empty state.
- `bills/pages/Bills.test.tsx`: Mark paid sent once, its message asking for 10 seconds with Mark unpaid on it, and focus moving when the row leaves.
- `bills/pages/Bill.test.tsx`: unpaid, overdue and paid, the delete dialog's words, a bill turning overdue as the day changes, and "This bill no longer exists".
- `bills/OrganizationBills.test.tsx`: the order, 10 at most with "See all", none, and Add bill with the supplier filled in.
- `bills/MoneySection.test.tsx`: the three figures and their links, each empty state, a failed read with Try again, and a new read when the day changes.
- `bills/charts/*.test.tsx`: the timeline's blocks as links in due date order with their names for screen readers, and the chart's bars, legend and table.
- `DataTable.test.tsx`, `RecordLayout` test, `App.test.tsx`, `main.test.tsx`: the extra buttons, seven sections with Bills last, and the two routes.

### End-to-end tests (Playwright Test)

- `bills.spec.ts`: a bill is added from the Bills page, edited, marked paid, put back with the message's Mark unpaid, and deleted, and each step survives a refresh.
- `bills.spec.ts`: a number can't be used twice for one supplier, through the page and the API, and can for another.
- `bills.spec.ts`: a bill dated 31 days ago shows Overdue in the table, under the Overdue filter and in the dashboard's figure. Paying it clears all three.
- `bills.spec.ts`: the Money section's figures, timeline and chart match a small known set of bills, and each figure opens the table it names.
- `bills.spec.ts`: an organization's panel lists its bills, adds one, and the organization can't be deleted until they're gone.
- `bills.spec.ts`: the table keeps its filter, search and sort after opening a bill, and a supplier added from the form's picker is chosen.
- `bills.spec.ts`: who added and last changed a bill, as two teammates.
- `dashboard.spec.ts`: the dashboard's own part fills 1440 by 900, with Money below it.
- `data.spec.ts`: seed brings back the sample bills, empty leaves the Bills screen inviting the first one, and the first bill can be added.
- `failures.spec.ts`: a failed read on Bills, a bill's page and the Money section, `/bills/abc`, a failed mark, and a double click on Mark paid.
- `menu.spec.ts`: both modes pass the contrast sweep on Bills, a bill's page and the Money section.
- `quality.spec.ts`: Tab reaches the Bills link, the filter, a row's Mark paid and the timeline's blocks. The top bar stays on one line at 1280px.
- `stress.spec.ts`: Bills opens in under a second with 2,000 bills, and the Money section's data arrives in under 200ms.
