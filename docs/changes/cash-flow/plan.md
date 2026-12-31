# Plan: cash flow

This plan turns the cash flow intent, and the spec already updated on this branch (CF1 to CF18 in `docs/specs/cash-flow.md`, B22 in `docs/specs/settings.md`), into build work. The intent wins over the spec, and the spec wins over this plan. If the build shows the spec is wrong, fix the spec in the same change and say so in `docs/STATUS.md`.

The plan ends with the build. ui-check, the review and `docs/IMPROVE.md` come after it.

There's no new dependency. Recharts 3.10.1 draws bars on a numeric axis, one band to each tick (read in its source, not yet drawn), and the dialog, the tooltip and the money box are parts the app already has.

## Files that change

One agent works through the phases in order. The two sides meet at the reply below and at `shared/settings-cases.json`.

### What the parts agree on

**`GET /api/cash-flow`** gives everything the panel draws. Money is whole cents and dates are plain dates.

```json
{
  "today": "2026-10-31",
  "balance_cents": 6124018,
  "months": [
    {
      "key": "2026-12", "label": "Dec",
      "in_cents": 0, "out_cents": 0,
      "expected_in_cents": 820000, "expected_out_cents": 385000, "likely_cents": 1050000,
      "balance_cents": 6559018, "likely_balance_cents": 7609018,
      "expected": {
        "invoices": [{ "id": 38, "number": "INV-0038", "organization": "Harbor & Pine", "due_on": "2026-11-20", "expected_on": "2026-12-04", "cents": 820000 }],
        "bills": [{ "id": 9, "number": "RENT-0412", "organization": "Orchard Row Properties", "due_on": "2026-12-11", "expected_on": "2026-12-11", "cents": 385000 }],
        "likely": [
          { "kind": "deal", "id": 7, "name": "Press line", "organization": "Redwood Print", "close_date": "2026-11-15", "expected_on": "2026-12-15", "value": 20000, "probability": 40, "cents": 800000 },
          { "kind": "draft", "id": 41, "name": "Annual support", "organization": null, "expected_on": "2026-12-20", "cents": 250000 }
        ]
      }
    }
  ]
}
```

- `months` is always 15, oldest first. `expected` is null for the 11 finished months, whose expected and likely figures are 0.
- A month's `balance_cents` is the balance at its end, so for the current month it's the forecast. The top-level one is today's. Both are null where there's no balance (CF5, CF6), and `likely_balance_cents` is null in finished months too.
- `likely` is one list. A draft's `name` is its deal's. Every list is in CF16's order, then by id.
- Each month's expected and likely figures are the sums of its own lists.
- With no opening balance, the likely money is still sent and the panel leaves it out (CF13).

**The settings' reply and save** gain `opening_balance_cents`, a whole number or null, and `opening_balance_on`, a date or null. A save that changes one is checked against the other as saved.

**Backend, between files**

- `cash_flow/queries.py`: `read(conn, today) -> Records`. It makes seven reads: the settings, payments by month, paid bills by month, every invoice that isn't void with what's been paid and when last, the drafts' lines, the unpaid bills, and the open deals with no invoice that isn't void. Each by-month read gives two sums, all of the money and the part on or after the balance date, so one read serves the bars and the balance.
- `cash_flow/forecast.py`: `cash_flow(records, today) -> schemas.CashFlow`, with no database and no clock. Inside it, `average_days(total, count)` is `(2 * total + count) // (2 * count)`, which sends halves to the later day on both sides of zero. `expected_on(day, days_after, today)` works in day numbers and stops at the last date Python has, so a deal closing in the year 9999 can't crash the panel.
- `months.py` gains `next_months(today, count=3)`, and `Month` gains `first_day` and `last_day`.
- `company/sample_data.fill(conn, now)` becomes `fill(conn, today, now)`, because the sample balance date counts back from the seeding day.

**Frontend, between files**

- `cash-flow/queries.ts` gives the reply's types and `useCashFlow()`, under the key `["cash-flow"]`, read again when `useToday`'s day changes, as `bills/queries.ts` does.
- `cash-flow/scale.ts` gives `moneyAxis(lowest, highest)`, which returns the bottom, the top and the round steps between, and `todayAt(today)`, today's place along the 15 months. Month `n` covers `n` to `n + 1`, so its bars are at `n + 0.5` and its balance at `n + 1`.
- `CashFlowChart.tsx` lays a strip over each month: a plain box over the finished ones and a button over the last four. The strips show the tooltip for pointer and keyboard alike, in the shared `ChartTooltip`, because buttons over the chart would stop Recharts' own tooltip from seeing the pointer.
- `lib/money.ts`: `price`, `priceText` and `shortMoney` put a minus sign first below zero, and `parseSignedPrice` reads one. `parsePrice` still refuses a minus, so no other form changes.

### Docs

- `docs/spec.md`, `docs/specs/*.md` and `.claude/agents/ui-check.md`: already updated. The build corrects what it finds. Known now: `architecture.md` and `testing.md` need `scale.ts` and its test, and `testing.md` the two `test_layout.py` changes below.
- `docs/STATUS.md`: what's done, and the two new columns set to `default` in the SQL that clears the sample data.

### Backend

- New: `cash_flow/__init__.py`, `schemas.py`, `queries.py`, `forecast.py` and `router.py`, and `migrations/versions/0010_opening_balance.py`. The migration adds two nullable columns to `company_settings`, a 64-bit integer and a date, one by one as `0009` does, and fills in neither.
- Changed: `months.py`, `main.py` (one `Area` at the end, with no messages), `cli.py`, `company/tables.py`, `company/schemas.py`, `company/router.py`, `company/sample_data.py`, `invoices/sample_data.py` and `bills/sample_data.py`.

### Frontend

- New in `frontend/src/cash-flow/`: `queries.ts`, `scale.ts`, `CashFlow.tsx`, `CashFlowChart.tsx` and `ExpectedDialog.tsx`.
- Changed: `App.tsx` (Cash flow first in `DASHBOARD_SECTIONS`), `styles.css` (three soft tokens in both modes), `lib/money.ts`, `company/settings.ts` and `company/SettingsPage.tsx`.

### Tests

- New: `backend/tests/test_cash_flow.py`, `test_cash_flow_forecast.py`, a test file beside each new frontend file, and `e2e/cash-flow.spec.ts`.
- Changed, backend: `test_company_settings.py`, `test_migrations.py`, `test_months.py`, `test_layout.py`, `test_sample_data.py`, `test_cli.py`, `test_limits.py` and `limits_data.py`. `test_every_route.py` finds the new route by itself.
- Changed, frontend: `money.test.ts`, `settings.test.ts`, `SettingsPage.test.tsx`, `App.test.tsx`, `main.test.tsx`, `layout.test.ts` and `invoices/test-utils.tsx`, with cases added to `shared/settings-cases.json`.
- Changed, end to end: `dashboard.spec.ts`, `settings.spec.ts`, `quality.spec.ts`, `menu.spec.ts`, `failures.spec.ts`, `data.spec.ts` and `stress.spec.ts`.

`test_layout.py` changes in two ways. It finds areas by their `tables.py`, which `cash_flow/` doesn't have, so it would never check the new area: it will find them by `router.py` or `routers/` instead. And the one agreed exception goes in by name: `cash_flow/` may also import `bills/tables.py` and `invoices/tables.py`.

### Sample data

Tried with a throwaway script, since deleted, on temporary databases for 252 seeding days: the 1st, 2nd, 8th, 15th, 22nd and last two days of every month from 2026 to 2028. Every rule in CF18 held on all of them, and the lowest balance was $44,118.07.

- **Three customers pay late:** Brightwater Solar by 45 days, Ironwood Joinery by 24 and Juniper Health by 12. The last payment on each of their paid invoices moves to that many days after its due date, or to the seeding day if that's sooner. This happens in `_plan_payments`, before the step that makes sure every month has a payment.
- **Two bills are due further out:** Signal Yard, $5,200.00 before tax, dated 11 days ago and due on the 12th two months on. Lumen Stack, $6,400.00 before tax, dated 5 days ago and due on the 8th three months on.
- **The opening balance:** $45,000.00 on the first day of the 12 months.

## Order of work

Five phases. Each ends with `npm run check:quick` passing, and Phase 5 with `npm run check`. In each step the tests come first and are seen to fail. A test that passes at once is seen to fail by breaking a copy of the code it covers and putting the copy back, never through git. Any look at the app runs on a temporary database through `ACCOUNTABLE_DB`.

### Phase 1: the opening balance on the backend

1. Migration `0010` and the two columns, with `test_migrations.py`.
2. The two fields' rules and messages (B4, B22), the shared cases, and `test_company_settings.py`. The limits and the date are checked field by field, and the pair in the router, under the write lock.

Done when a balance can be saved, changed and cleared through the API.

### Phase 2: the figures

1. `months.py`, with `test_months.py`.
2. `test_layout.py`'s two changes, seen to fail on a deliberate wrong import in `cash_flow/`.
3. `schemas.py` and `forecast.py`, with `test_cash_flow_forecast.py`: days late, expected dates, balances, then likely money.
4. `queries.py`, `router.py` and the area in `main.py`, with `test_cash_flow.py`.
5. The speed and the number of reads at the limits, in `test_limits.py`.

Done when the reply is right for fixed dates, before anything is drawn.

### Phase 3: the sample data

1. The late payers, the two bills and the opening balance, with `test_sample_data.py`, `test_cli.py` and `limits_data.py`.

Done when CF18 holds on that file's 10 seeding days.

### Phase 4: the page

Bring in `main` first if `money` has merged by then (risk 2).

1. `lib/money.ts` below zero, with its tests.
2. The Cash panel in Company settings. Measure it at 1280 by 720 before going on (risk 7).
3. `queries.ts` and `scale.ts`, with their tests.
4. The three tokens and the chart: bars, line and band. Look at it in Chrome in both modes before writing its tests, because no chart here has put bars on a numeric axis.
5. The strips, the tooltip and the table for screen readers.
6. The panel: figures, legend, tick box and empty states, then its place in `App.tsx`.
7. `ExpectedDialog.tsx`.

### Phase 5: end to end, and finish

1. `e2e/cash-flow.spec.ts`, then the other end-to-end specs listed above.
2. The spec, for anything the build found, then `docs/STATUS.md`.
3. `npm run check` until it passes, reading its list of unit tests at a second or more.

## Risks

Most damaging first. The first two need the owner's say. Each has a pick.

1. **Ticking the box shrinks the bars.** The band shares the money axis. Seeded for January 15, 2027, the forecast ends near $285,000 and the band near $686,000, so the axis goes from $300k to $800k, and a $30,000 bar from about 20px to 8px by my estimate. CF11 says ticking the box changes no bar and no point on the line. The figures never change, but their heights would. **Pick:** let the axis grow, and say in CF11 that the figures stay the same while the scale may change. Keeping one axis for both would leave the bars at 8px all the time. Phase 4.
2. **Three unmerged branches touch the same places.** **Pick:** merge `money` and `sample-story` before Phase 4, and bring `main` in here. Phases 1 to 3 don't depend on it.
   - `money` puts the Money section's parts side by side in two columns, so Cash flow needs a way to take the full width. It also changes the section's tests and the same spec files.
   - `sample-story` changes the sample invoices' lines and `cli.fill_sample`. The late payers change only payment dates, in a different function.
   - `refactor` changes the settings page, `company/settings.ts` and `company/tables.py`. `company/tax.py`, which this change uses, isn't among its changed files.
3. **A wrong forecast that looks right.** A day or a month out would still draw a neat line. `forecast.py` takes today as an argument, so its tests set each edge by hand: today as the 1st and the last day, February 29, an average ending in a half on each side of zero, and the last day of the third month. Phase 2.
4. **Money counted twice or missed.** Money before the balance date, an invoice moving from draft to issued to paid, and a deal that has an invoice each have a test that follows the same money through. A month's figures are the sums of its lists, so the dialog can't disagree with the chart. Phase 2.
5. **The owner's records, or the team's.** `0010` runs on whatever database the app starts on. It only adds two blank columns. No agent starts the app on `data/accountable.db`. Phase 1.
6. **Slow on the shared app.** Seven reads is more than any screen makes now, at 80ms or more each on the shared app. The panel reads by itself, so the rest of the dashboard doesn't wait. `test_limits.py` holds the count at seven. Phase 2.
7. **The Cash panel may not fit at 1280 by 720.** Adding up the CSS puts its foot near 706 of the 720px, which is too close to trust. If it doesn't fit, stop and bring the owner the measurement and a pick. Phase 4.
8. **jsdom lays nothing out.** `scale.ts` holds the arithmetic and is tested by itself. The chart's tests read the shapes Recharts draws at a set size, as the other charts' do, and the end-to-end tests measure the page. Phase 4.
9. **Existing tests that will break for good reasons.** Each changes to what the spec now says, and none is loosened:
   - `dashboard.spec.ts` expects all of Money to fit in one window.
   - `menu.spec.ts` looks for the one "Today" in Money, and there will be two.
   - `quality.spec.ts` counts Tab presses in the settings form, where a date box takes several.
   - `npm run empty` keeps the settings, so an emptied sample database shows a level line at $45,000.00, not the empty state.
10. **Unit tests over a second.** The forecast's tests use no database. The sample data's reuse the days `test_sample_data.py` already seeds. All phases.

## Proof

`npm run check` runs everything below. The existing tests still pass, with only the changes listed under Tests.

The intent's success criteria:

1. `npm run check` passes, at the end of Phase 5.
2. Each past month's money in and out match the payments and paid bills exactly: `test_cash_flow.py`, and `test_sample_data.py` on the sample data.
3. Fixed dates prove where each open invoice and unpaid bill lands: `test_cash_flow_forecast.py`.
4. The line starts from the opening balance, and likely deals don't change the forecast: `test_cash_flow_forecast.py`, `CashFlow.test.tsx` and `e2e/cash-flow.spec.ts`.
5. A fresh copy shows a year of history and three months of forecast: `test_sample_data.py` and `e2e/cash-flow.spec.ts`. Whether it looks like it belongs is for ui-check and the owner.

### Unit tests: backend (pytest)

- `test_cash_flow_forecast.py`, expected dates: an invoice not yet due, due today and long overdue, one part paid, and an unpaid bill in the same three states. None lands before tomorrow.
- `test_cash_flow_forecast.py`, days late: a late payer, an early one, one with only a part-paid invoice, one with no history, an invoice with no organization, and nobody with history. Averages of 1.5, 0.5, -0.5 and -1.5 days give 2, 1, 0 and -1.
- `test_cash_flow_forecast.py`, edges: today on the 1st, the last day of a month, and February 28 and 29. Something expected on the last day of the third month counts, and the day after doesn't. A deal closing on December 31, 9999 is left off.
- `test_cash_flow_forecast.py`, balances: opening before the 12 months, in the middle of one, today, and below zero. A month that ended before the balance date has none, and with no opening balance every one is null.
- `test_cash_flow_forecast.py`, likely money: deals at terms of 0 and 30 days, a late deal expected tomorrow, a deal at 0% left out, and a draft at today's tax rate. Taking every deal and draft away changes no forecast figure.
- `test_cash_flow.py`: payments and paid bills on a month's first and last day and across a year's turn, to the cent. Money the day before the balance date is left out of the balance and stays in its bar. Deleting a payment and marking a bill unpaid take each off.
- `test_cash_flow.py`: paid and void invoices, and an issued one for $0.00, aren't expected. Issuing a draft moves it from likely to expected, and paying it moves it to money in.
- `test_cash_flow.py`: an open deal with a draft or issued invoice is left out, one whose invoices are all void is kept, and a won deal with no invoice counts nowhere.
- `test_cash_flow.py`: every list's order, each list adding up to its month's figure, and an empty database giving 15 months of zeros.
- `test_company_settings.py`: each shared case, each half of the pair without the other, both limits and a cent past each, $0.00 kept apart from blank, a fraction of a cent, a date after today, clearing both, and who changed them.
- `test_migrations.py`: `0010` keeps an older database's saved settings and leaves both columns blank. On Postgres the balance is a `bigint`.
- `test_months.py`: the next three months across a year's turn, and each month's first and last day.
- `test_layout.py`: `cash_flow/` is found, imports only what's agreed and writes nothing, and no area imports it.
- `test_sample_data.py`: every line of CF18 on its 10 days, the three late payers, a bill due in each forecast month, and every existing rule for invoices and bills.
- `test_cli.py`: seed puts the opening balance back, and empty leaves it.
- `test_limits.py`: `/api/cash-flow` in under 200ms at the limits, in seven reads.

### Unit tests: frontend (Vitest)

- `lib/money.test.ts`: `-$1,250.00`, `-$0.05` and `-$20k`, a typed minus before or after the $, and `parsePrice` still refusing one.
- `company/settings.test.ts` and `SettingsPage.test.tsx`: the shared cases, each message beside its box, both boxes saved and cleared, and a date after today refused.
- `cash-flow/scale.test.ts`: the axis for ordinary balances, one below zero and all zeros, and today's place on the 1st and the last day.
- `cash-flow/queries.test.tsx`: a new read when the day changes, and none before.
- `cash-flow/CashFlowChart.test.tsx`: bars and line where the reply says, solid to today and dashed after, the band only when asked for, the year under the first month and each January, the tooltip for a finished, the current and a forecast month, by pointer and by keyboard, and the table.
- `cash-flow/CashFlow.test.tsx`: both figures and the legend. The box is off to start with, and ticking it adds the band's figure and leaves the forecast's as it was, with nothing asked of the backend.
- `cash-flow/CashFlow.test.tsx`: no opening balance, with its link and no box, the empty state, and a failed read with Try again.
- `cash-flow/ExpectedDialog.test.tsx`: each kind of row with its link and dates, the groups' totals, likely money only while the box is ticked, an empty group, an empty month, and Close and Escape returning focus to the month.
- `App.test.tsx`, `main.test.tsx` and `layout.test.ts`: Cash flow first under Money, and `cash-flow/` importing no other area.

### End-to-end tests (Playwright Test)

- `cash-flow.spec.ts`: a fresh copy shows 15 months, both figures and a balance in every month.
- `cash-flow.spec.ts`: an opening balance entered in Company settings starts the line, and clearing it takes the line, the figures and the box away.
- `cash-flow.spec.ts`: a payment recorded and a bill marked paid each move from expected to what has happened, and survive a refresh.
- `cash-flow.spec.ts`: ticking the box adds the band and leaves the forecast's figure as it was, and the box is off again after a refresh.
- `cash-flow.spec.ts`: a forecast month opened by keyboard lists what's behind it, and a link in it opens that invoice.
- `cash-flow.spec.ts`: the heading and the whole panel fit the window at 1440 by 900 and 1280 by 720, with no figure cut short.
- `dashboard.spec.ts`: the dashboard's own part still fills the window. Cash flow fits with the heading, and the other parts of Money fit together below it.
- `settings.spec.ts`: the Cash panel fits with the others at 1280 by 720, and the API refuses what the page does.
- `quality.spec.ts`: Tab reaches the tick box, the four months and the two new boxes, each with a focus ring. The panel reads again past midnight.
- `menu.spec.ts`: both modes pass the contrast sweep on the panel with the box ticked, and on the dialog.
- `failures.spec.ts`: a failed read of the cash flow leaves the rest of the dashboard showing.
- `data.spec.ts`: seed brings the chart back, and empty leaves a level line.
- `stress.spec.ts`: the cash flow's data arrives in under 200ms at the limits.
