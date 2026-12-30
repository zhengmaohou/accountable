# Plan: invoices and payments

This plan turns the invoices intent and the spec, already updated on this branch, into build work. IDs such as IN12 and B20 are the spec's requirements, most of them in `docs/specs/invoices.md` and `docs/specs/settings.md`. The intent wins over the spec and the spec wins over this plan. If the build shows the spec is wrong, fix the spec in the same change and say so in `docs/STATUS.md`.

The plan ends with the build. ui-check, the review and `docs/IMPROVE.md` come after it.

**Two new dependencies, and the case for each.** The intent allows one only if the plan makes the case.

- **ReportLab**, for the PDF. Nothing in the stack makes a PDF. The spec lays the paper out once, in the backend, and has the PDF and the preview each draw that (IN20). So the library has to put text, fills and a picture at exact places, measure text with the fonts' own figures before any page exists, carry the fonts inside the file, and take text as plain text (IN24). ReportLab's canvas does all four, and is BSD-licensed. `uv pip compile --only-binary :all:` on 2026-12-30, for Python 3.12 on Linux x86_64 and on Windows, gives reportlab 5.2.0, pillow 13.0.0 and charset-normalizer 3.5.3, all as wheels, so nothing compiles and nothing comes from the system, which is what Render's native runtime needs. WeasyPrint needs Pango from the system, so it's out. fpdf2 would do the job too, and is the fallback if Phase 1 goes badly. The spec names ReportLab.
- **Pillow**, for the logo. ReportLab brings it already. The logo's check imports it directly (B20), so it's a dependency of its own, `uv add reportlab pillow`, rather than something ReportLab happens to bring.
- **Nothing for the tests.** A stand-in for the canvas shows what's drawn, and the real PDF's pages and fonts are read from its bytes, so no PDF reader is added.
- **No npm packages.** The preview is SVG drawn by React, the color box is the browser's own, and the charts use what `components/charts/` has.
- **Font files, not packages.** Fontsource holds web fonts, which ReportLab can't read. Five TrueType files go in `backend/accountable/invoices/fonts/` with each family's OFL text: Instrument Sans Regular and SemiBold, Instrument Serif Regular, JetBrains Mono Regular and Medium, each from its own project's release.

**Two things need the owner's say before the build.** Each has a pick, so a yes is enough.

1. **Quotes picked fpdf2, and this branch's spec names ReportLab.** The quotes plan, in `../accountable-quotes`, adds fpdf2 and pypdf, and names ReportLab as its fallback. Once both merge, `main` has two PDF libraries and two copies of the fonts. My pick: build this branch on ReportLab, as its spec says, and let quotes finish on fpdf2. When quotes are later drawn in the invoice designs, they move onto `invoices/layout.py`, and fpdf2 and its fonts go then. If one library from the start matters more, the cheaper switch is here, before anything is built: say so and this plan and the spec move to fpdf2.
2. **One message quotes a color, and `colors.test.ts` refuses any color outside `styles.css`.** B4's message is "Enter a color such as #3B4CCA", and the page shows it before anything is sent, so the words have to be in `company/settings.ts`. My pick: `colors.test.ts` lets that one constant through by name, and still fails on any other color. `AGENTS.md` says to ask before a rule gets an exception, so this is the ask. Without a yes, the build stops at that step and brings it back.

## Files that change

One agent, working through the phases in [Order of work](#order-of-work). The two sides meet at the API below and at three files in `shared/`.

### What the two sides agree on

**An invoice in a list,** from `GET /api/invoices`, and the start of every invoice reply:

```json
{
  "id": 12,
  "number": "INV-0042",
  "status": "part_paid",
  "deal": { "id": 7, "name": "Annual support" },
  "organization": { "id": 3, "name": "Harbor & Pine" },
  "issued_on": "2026-10-31",
  "due_on": "2026-11-30",
  "total_cents": 200000,
  "paid_cents": 80000,
  "balance_cents": 120000
}
```

- Money is whole cents, and dates are plain dates. `status` is what the invoice shows as (IN2), worked out by the backend from its own today.
- A draft has `number`, `issued_on` and `due_on` null, and its total at the settings' rate. `balance_cents` is null on a draft and a void invoice, and 0 on a paid one (IN25). `organization` is null when the deal has none.
- `?deal_id=7` and `?organization_id=3` narrow the list. An id that matches nothing gives an empty list.

**One invoice,** from `GET /api/invoices/{id}`, adds:

```json
{
  "bill_to": "Harbor & Pine\nSam Carter",
  "lines": [
    { "id": 31, "product_id": 4, "description": "Annual support plan", "quantity": 1, "unit_price_cents": 183697, "amount_cents": 183697 }
  ],
  "subtotal_cents": 183697,
  "tax_cents": 16303,
  "tax_label": "Sales tax",
  "tax_rate": "8.875",
  "days_overdue": null,
  "payments": [
    { "id": 5, "paid_on": "2026-11-12", "amount_cents": 80000, "method": "bank_transfer", "reference": "Check 1042", "created_at": "2026-11-12T15:20:00Z", "created_by": { "id": "teammate-alex-rivera", "name": "Alex Rivera" } }
  ],
  "created_at": "2026-10-31T14:03:00Z",
  "created_by": { "id": "teammate-alex-rivera", "name": "Alex Rivera" },
  "updated_at": "2026-11-12T15:20:00Z",
  "updated_by": { "id": "teammate-alex-rivera", "name": "Alex Rivera" }
}
```

- `days_overdue` is a number only on an overdue invoice, so the page never works out lateness itself. Payments come newest first.
- `POST /api/invoices` takes `deal_id`, `bill_to` and `lines`, each line with `product_id`, `description`, `quantity` and `unit_price_cents`. `PATCH /api/invoices/{id}` takes `bill_to`, `lines` or both, with the lines whole and in order. Any amount, total or balance sent is ignored.
- An archived product is accepted on a line only if the saved draft already has a line picked from it (IN7).
- `issue` and `void` are POSTs with no body. A payment takes `paid_on`, `amount_cents`, `method` and `reference`.
- Refusals: a 409 with `{"detail": "..."}` in the words of [backend.md](../../specs/backend.md#api), and a 422 with `{"detail": "Check the form.", "fields": {"lines.2.quantity": "..."}}`. A line's field is named by its place, from 0. The quotes plan uses the same shape.

**The paper,** from the three preview routes, as `{"pages": [...]}`. `POST /api/invoices/preview` adds `subtotal_cents`, `tax_cents` and `total_cents`:

```json
{
  "width": 612,
  "height": 792,
  "items": [
    { "kind": "fill", "x": 0, "y": 0, "width": 612, "height": 792, "radius": 0, "color": "#FFFFFF" },
    { "kind": "text", "x": 558, "y": 82, "text": "Invoice", "font": "serif", "size": 28, "color": "#3B4CCA", "anchor": "end" },
    { "kind": "rule", "x1": 54, "y1": 300, "x2": 558, "y2": 300, "width": 0.5, "color": "#CDD8DB" },
    { "kind": "logo", "x": 54, "y": 54, "width": 144, "height": 48, "align": "left" },
    { "kind": "mark", "text": "PAID", "x": 486, "y": 212, "width": 112, "height": 36, "radius": 6, "degrees": -8, "font": "sans-semibold", "size": 16, "spacing": 2, "color": "#047A5B" }
  ]
}
```

- Places are in points from the page's top left, with y going down. A text's `y` is its baseline, and `anchor` is `start` or `end`, so text set from the right keeps its right edge.
- `font` is one of `sans`, `sans-semibold`, `serif`, `mono` and `mono-medium`. The backend maps each to a font file, and the frontend to the app's own font and weight.
- Every page starts with a white fill the size of the page, so neither drawer supplies a color of its own.
- `mark` is one item, drawn by both as a rounded outline with its text centered, turned about its center. The spec lists text, fills, rules and the logo's box, so `backend.md` gains the mark.
- `logo` is the box. Each drawer fits the picture inside it with its shape kept, at the side `align` says.
- `POST /api/invoices/preview` takes `bill_to` and `lines` as a draft's save does, checks them by the same rules, and saves nothing. `POST /api/invoices/sample-preview` takes `design`, `accent_color` and `logo`, true or false.

**The Money section,** from `GET /api/invoices/money`:

```json
{
  "owed_cents": 1874250,
  "overdue_cents": 648000,
  "overdue_count": 5,
  "late": [{ "block": "not_due", "cents": 1226250, "count": 4 }],
  "months": [{ "key": "2026-01", "label": "Jan", "cents": 1420550 }]
}
```

`late` always has the five blocks, `not_due`, `1_30`, `31_60`, `61_90` and `over_90`, in that order. `months` has the 12 that `months.py` gives, oldest first.

**The settings.** `GET /api/settings` gains `design`, `accent_color` and `logo`, which is null or `{"type": "image/png", "fingerprint": "..."}`. `PATCH /api/settings` takes `logo` as `{"data": "<base64>"}` or null. The form sends `logo` only when a file was chosen or Remove logo was pressed, so any other save leaves the logo alone.

**Shared files.** `shared/settings-cases.json` gains `accent_colors`: accepted and refused colors with the kind of refusal, just either side of 4.5:1. `shared/paper-cases.json` is new: one page holding an item of each kind, which the backend's PDF test and the frontend's `Paper` test both draw, so the two drawers are held to one shape. `shared/totals-cases.json` is used as it is.

### Backend: new files

- `backend/accountable/invoices/__init__.py`: empty, as in `crm/`.
- `invoices/tables.py`: `invoices`, `invoice_lines` and `invoice_payments` from [backend.md](../../specs/backend.md#data-model), with `who.columns()` and `TABLE_OPTIONS`. `RECORDS = (invoices, invoice_payments)`. `HOLDS = (Hold(invoices.c.deal_id, "invoice"),)`.
- `invoices/schemas.py`: `FIELD_MESSAGES`, the request models for a draft, a payment and the two previews, and the replies. Quantity is `company/tax.py`'s type, cents are `api.Cents`, and the text limits come from `api.py`.
- `invoices/rules.py`: `shows_as`, and the five steps in [backend.md](../../specs/backend.md#backend-rules), with deleting a draft. Each takes the connection, today, the person and the time, and raises the 409 in the spec's words when the status doesn't allow it.
- `invoices/queries.py`: the reads. One invoice with its lines, payments and sums. The list, from one grouped query of the payments and one of the drafts' lines. The Money section's figures. What an invoice's paper says, for `layout.py`. It's a file the spec's tree doesn't have, split from `router.py` so the routes stay short.
- `invoices/router.py`: the 14 routes. `/money`, `/preview` and `/sample-preview` are declared ahead of `/{invoice_id}`, so "money" is never read as an id.
- `invoices/fonts.py`: the five font keys and their files, registered with ReportLab once for the process, and `width(text, font, size)`. Also new to the tree.
- `invoices/layout.py`: `lay_out(content, look) -> list[Page]`, in the three designs, with `Content`, what the paper says, and `Look`, the design, accent color and whether there's a logo. No database, no clock.
- `invoices/pdf.py`: `draw(pages, logo) -> bytes`. It takes the canvas to draw on, so a test can hand it a stand-in. Only `drawString`, `drawRightString`, `drawCentredString`, shapes and `drawImage`: never ReportLab's `Paragraph`, which reads markup.
- `invoices/fonts/`: the five `.ttf` files and the OFL texts.
- `invoices/sample_data.py`: `fill(conn, today)`, the sample invoices and payments, made through `rules.py`, and the made-up invoice for the settings' preview.
- `company/logo.py`: the checks in B20, in the order [security.md](../../specs/security.md#files-and-documents) gives. Only Pillow's PNG and JPEG readers are allowed to open the file.
- `company/sample_logo.png`: a mark and the name Plainsong Systems, in the sample accent color, drawn once with Pillow and Instrument Sans from the scratchpad. Only the PNG is kept.
- `migrations/versions/0007_invoices.py`: the three tables, their indexes, row-level security on Postgres, and the settings' new columns with their defaults. The downgrade drops them.
- `backend/tests/`: `test_invoices.py`, `test_invoice_payments.py`, `test_invoice_money.py`, `test_invoice_layout.py`, `test_invoice_pdf.py` and `test_logo.py`. See [Proof](#proof).

### Backend: existing files

- `pyproject.toml`, `uv.lock`: reportlab and pillow.
- `company/tables.py`: `design`, `accent_color`, `logo`, `logo_type` and `logo_fingerprint`. The last isn't in the spec's table. The settings' reply carries a fingerprint and no read may select the bytes, so the fingerprint is kept when the logo is saved. `backend.md` gains it.
- `company/schemas.py`: `Design`, the accent color's type and `contrast_on_white`, the logo in the request and the reply, and their messages.
- `company/router.py`: `_read` names every column but `logo`. A save checks a sent logo before it writes, and a logo with the saved fingerprint isn't a change (B8). `GET /settings/logo`, with `X-Content-Type-Options: nosniff`.
- `company/documents.py`: `current_settings` names every column but `logo`, and `logo(conn)` gives the bytes and their type.
- `company/sample_data.py`: Modern, `#3B4CCA` and the sample logo.
- `api.py`: `field_messages` names a field inside a list by its whole path, such as `lines.2.quantity`, and looks its message up by its last name. A top-level field is named as before.
- `main.py`: a fourth `Area`, with the invoices' router, messages and holds.
- `cli.py`: imports the invoices' tables and sample data. `RECORDS` gains theirs. `fill_sample` fills invoices last, because they read the deals, the products and the company. The counts say `invoice payments`: the table's name with a space.
- `migrations/env.py`: imports `invoices.tables`.
- `backend/tests/limits_data.py`: 500 invoices with 1,500 lines and 1,000 payments, one invoice with 100 lines.
- `test_company_settings.py`, `test_numbers.py`, `test_delete.py`, `test_migrations.py`, `test_sample_data.py`, `test_cli.py`, `test_limits.py`: see [Proof](#proof).
- `test_every_route.py`: `with_id` fills every id in an address. The payment's delete route is the first with two.

`crm/` and `products/` don't change.

### Frontend: new files

- `frontend/src/invoices/queries.ts`: the types, the reads and the saves, through `useWrite`. The reads that depend on the day are keyed by `useToday`.
- `invoices/StatusChip.tsx`: the six statuses in the tones [visual-design.md](../../specs/visual-design.md#stage-chip-and-chart-colors) agreed.
- `invoices/Paper.tsx`: the pages as SVG, item by item. Kerning and ligatures are off, because the PDF draws neither.
- `invoices/usePreview.ts`: asks for pages 150ms after the last change, keyed by what's asked, keeping the last pages meanwhile. The form's preview and the settings' sample both use it. Not in the spec's tree.
- `invoices/InvoiceForm.tsx`: a draft's form, with its lines as a field array, the deal picker and Add line, both `components/RecordPicker`.
- `invoices/PaymentDialog.tsx`, `invoices/panels.tsx`, `invoices/MoneySection.tsx`, `invoices/SamplePreview.tsx`: as [architecture.md](../../specs/architecture.md#architecture) lists them.
- `invoices/pages/Invoices.tsx` and `invoices/pages/Invoice.tsx`: the table with its status filter, and the invoice's page, a new draft included.
- `components/Confirm.tsx`: a dialog that asks first for something that isn't a delete, for Issue. `ConfirmDelete` is worded and colored for deletes, and serves Delete draft, Delete payment and Void.
- A test file beside each, apart from `queries.ts`, which the pages' tests cover.

### Frontend: existing files

- `App.tsx`: Invoices joins `SECTIONS`, with lucide's `ReceiptText`. Routes for `/invoices`, `/invoices/new` and `/invoices/:id`. The panels join `DEAL_PANELS` and `ORGANIZATION_PANELS`, the Money section joins `DASHBOARD_SECTIONS`, and `SettingsPage` is handed `SamplePreview`.
- `company/settings.ts`: the three new settings, the logo's read under its fingerprint, the file's checks, and the contrast.
- `company/SettingsPage.tsx`: the Documents panel, and the preview it's handed.
- `lib/saveErrors.ts`: a message for `lines.2.quantity` goes beside that box.
- `components/DataTable.tsx`: Edit and the row's second button become optional. Every table gives both today, and the Invoices table's rows have neither (IN25).
- `colors.test.ts`: the one named exception, with the owner's yes.
- `App.test.tsx`, `layout.test.ts`: the new routes open their pages, and the test that says there's no later area yet now has one to check.

`styles.css` gains no color. The paper's colors come with the layout, and the Money section's band uses the five brand tokens that are there. It gains a shadow for the paper, in both modes, only if none of the five shadows there is soft enough.

### End-to-end tests

- `e2e/invoices.spec.ts` and `e2e/documents.spec.ts`: new. See [Proof](#proof).
- `e2e/helpers.ts`: Invoices joins `SECTIONS`, and a helper adds a won deal with a draft or an issued invoice.
- `e2e/stress.spec.ts`: the Invoices table, the Money section's data, a 100-line preview and its PDF.
- `e2e/quality.spec.ts`, `e2e/menu.spec.ts`: `/invoices`, a draft's page and an issued invoice's page join the checks for sideways scrolling, console errors, the keyboard and contrast. The contrast sweep already skips text inside an SVG, so the paper stays out of it.
- `e2e/dashboard.spec.ts`: "the dashboard fits 1440 by 900 with no page scrolling" now checks that the dashboard's own part fits the window, because the page scrolls on to Money (H10).
- `e2e/records.spec.ts`, `failures.spec.ts`, `data.spec.ts`, `start.spec.ts`: only where a test deletes a sample won deal, which an invoice now holds, or counts the records.

### Docs and the harness

- `docs/STATUS.md`: a build entry. The clearing SQL removes `invoice_payments`, `invoice_lines` and `invoices` ahead of `deals`, and sets the settings' five new columns back with `DEFAULT`. The run instructions mention Invoices.
- `.claude/agents/ui-check.md`: step 1 also reads `invoices.md`.
- `docs/specs/`: `architecture.md` gains `queries.py`, `fonts.py`, `usePreview.ts`, `components/Confirm.tsx` and `shared/paper-cases.json`. `backend.md` gains `logo_fingerprint`, the mark and the field paths. `testing.md` gains the test files this plan adds. `invoices.md` gains the sentence in risk 9. Other files only where the build shows they're wrong.

## Order of work

Six phases. Each step writes its tests first and sees them fail. Each phase ends with `npm run check:quick` passing, and the last with `npm run check`.

### Phase 1: prove the paper can be made

1. Add reportlab and pillow with uv. Fetch the five font files and their OFL texts into a new, empty folder outside the repo, the build's one step that needs the internet. Check each is a TrueType file ReportLab registers, then copy them in.
2. In the scratchpad, lay out and draw a 100-line invoice with all five fonts, a PNG logo and a turned mark. Time the fonts' loading, the layout and the PDF apart. Compare a few strings' widths with the app's variable fonts in Chrome. Go on only if the PDF takes well under a second, the layout well under 100ms, and the widths agree to within a point across a line. Otherwise stop and bring it to the owner, with fpdf2 as the other choice.

### Phase 2: the tables and the look

1. `invoices/tables.py`, the settings' columns, migration `0007` and the import in `env.py`. Get `test_migrations.py` passing, the Postgres SQL included, before going further.
2. The accent color and the design in `company/schemas.py`, from the cases added to `shared/settings-cases.json`.
3. `company/logo.py` and `test_logo.py`. Then the logo in the save, `GET /settings/logo`, and `documents.py`.
4. The sample logo, and the sample company's look.

### Phase 3: invoices in the backend

1. `schemas.py`, `rules.py`, `queries.py` and the router, one step at a time in this order: add a draft, read, save, delete, issue, record a payment, delete a payment, void, the list. `test_invoices.py` and `test_invoice_payments.py` grow with each. The paths for a line's errors in `api.py` come with the first.
2. The fourth `Area` in `main.py`, and `cli.py`'s records. Then `test_delete.py`, `test_every_route.py` and `test_cli.py`.
3. The Money section's figures, with `test_invoice_money.py`.
4. `fonts.py` and `layout.py`, Classic first, then Modern and Minimal, with `test_invoice_layout.py`.
5. `pdf.py`, then the three preview routes and the PDF route, with `test_invoice_pdf.py`.
6. `sample_data.py` and `fill_sample`. Then `test_sample_data.py`, and any backend test that deletes a sample won deal.
7. `limits_data.py` and `test_limits.py`.

### Phase 4: the settings page

1. `lib/saveErrors.ts`, `components/Confirm.tsx` and the table's rows with no buttons.
2. `company/settings.ts`: the contrast from the shared cases, the file's checks and the logo's read.
3. The Documents panel in `SettingsPage.tsx`, with no preview handed to it yet. The named exception in `colors.test.ts` comes here, if the owner has said yes.

### Phase 5: invoices in the frontend

1. `queries.ts` and `StatusChip.tsx`.
2. `Paper.tsx`, against `shared/paper-cases.json`, and `usePreview.ts`.
3. `InvoiceForm.tsx`, against `shared/totals-cases.json`, then `pages/Invoice.tsx` in each status, with `PaymentDialog.tsx`.
4. `pages/Invoices.tsx` and `panels.tsx`.
5. `MoneySection.tsx` and `SamplePreview.tsx`.
6. The section, routes, panels, dashboard section and the settings' preview in `App.tsx`.

### Phase 6: end to end, and finishing

1. `e2e/invoices.spec.ts`, `e2e/documents.spec.ts`, the section and helper in `e2e/helpers.ts`, and the changes to the other specs.
2. The speed tests in `e2e/stress.spec.ts`.
3. Start the app on a temporary database, `ACCOUNTABLE_DB=<scratchpad>/accountable.db npm run dev`, and go through the checks under [By hand](#by-hand). Stop the server by its process ID and check ports 5173 and 8765 are free.
4. The docs under [Docs and the harness](#docs-and-the-harness), and any part of the spec the build showed to be wrong.
5. Run `npm run check` in the background until it passes, saving no file while its end-to-end tests run.

## Risks

Most damaging first.

1. **The migration changes real databases, and nothing takes it back.** It runs on whatever database the app starts on. It adds three tables and five columns to the settings' row. Once a database is at `0007`, `main`'s code won't start on it until this branch merges. No agent starts the app on `data/accountable.db`: every run uses a temporary database through `ACCOUNTABLE_DB`. All phases.
2. **Quotes and bills are being built beside this, on the same shared files.** Each adds its own `0007`, and each edits `main.py`'s areas, `cli.py`, `env.py`, `App.tsx`, `e2e/helpers.ts`, `limits_data.py`, `docs/STATUS.md` and the spec. Quotes also changes `api.py`'s field messages and `lib/saveErrors.ts` for a line's errors, adds `components/Confirm.tsx`, and brings its own PDF library and fonts. Bills adds a Money section of its own. The second and third to merge renumber their migration, which the one-head test makes sure of, and keep one copy of what two branches both made. Here, each shared file gets the smallest edit that works. All phases, and the merges.
3. **An issued invoice changes after all, or a cent goes missing.** A draft reads the settings live, and an issued invoice must read only what it kept. `queries.py` is the one place that chooses. The backend adds up only through `company/tax.py`, the form through `company/tax.ts`, and the paper draws the reply's figures and works out none. The tests change the settings, the deal, the organization, the contact and a product after issuing, then compare the reply and the paper. Phase 3.
4. **A number is skipped or given twice, or two payments overpay.** The number is taken inside the save that issues, and a payment's amount is checked against the balance inside the save that records it, both under the write lock, with the unique index behind the first. The tests issue 20 at once, fail an issue on purpose, and record two payments at once. The sample invoices take their numbers the same way. Phase 3.
5. **The preview and the PDF drift apart.** They're drawn from one layout, but by two drawers, with the browser's variable fonts on one side and static font files on the other. Neither drawer decides a place or a line break, the browser's kerning and ligatures are off, and both draw `shared/paper-cases.json` in their tests. Phase 1 compares the widths before anything is built on them. How it looks is checked by hand, side by side, for each design. Phases 1, 3 and 5.
6. **A hostile logo.** The text's length is checked before it's decoded, the format and the size in pixels before the picture is unpacked, and only the PNG and JPEG readers may open it. It's sent back only as the type the check found, with `nosniff`. The tests send a script, an SVG, a GIF, a cut-short PNG and a small file of a huge picture, each named `logo.png`. Phase 2.
7. **Something typed is read as markup, or breaks the PDF.** `pdf.py` uses only calls that take plain text. The tests put `<b>Setup</b>` in a description, Bill to and the company's address and find it on the paper as typed. A character the fonts lack, such as an emoji, must still give a PDF, not a 500. Phase 3.
8. **The sample invoices break existing tests.** They hold the 32 deals won in the last 12 months, so a test that deletes one now gets a 409. Each such test moves to an open or a lost deal, or to one it adds. The dashboard now scrolls to the Money section, which a test that expects no scrolling has to allow for. Phases 3 and 6.
9. **IN36 can't hold on the last days of a long month as IN35 is written.** With the three newest wins as drafts, only four invoices issued within a few days of their win are still not yet due on the 31st, and IN36 needs five with a balance. So each invoice's status comes from its own dates, never from its place in a list, and the void invoice's replacement is issued later than its deal's win, within the last 30 days, as a correction would be. `invoices.md` gains a sentence saying so. The tests seed on the 1st, the 15th and the last day of months of each length. Phase 3.
10. **Unit tests take over a second.** Unit tests run 3 to 5 times slower inside the check here, so each has to take about 0.2 seconds alone. The fonts load once for the whole run, each layout and PDF test uses a small invoice, the 100-line invoice is laid out once for each design, and the sample data is filled once for the tests that only read it. Phase 1 measures the fonts' loading. If one test still can't get there, bring it to the owner. Phases 1 and 3.
11. **The list, the Money section or the preview is slow at Q1's size.** The list and the Money section use grouped queries, never one for each invoice. The preview has 150ms left of its 300 after the pause. The speed tests hold all four timings. Phases 3 and 6.
12. **The layout rules refuse the easy way.** Invoices may import only `crm/tables.py`, `crm/rules.py`, `products/tables.py` and `company/`, and on the frontend `crm/queries.ts`, `crm/deals.ts`, `products/queries.ts` and `company/`. `company/` may import no area at all. So the status filter is built in `invoices/` to look like Contacts', the band is built like the pipeline's, not imported from it, and the settings' sample reaches the page through `App.tsx`. Phases 3 to 5.
13. **A logo makes a save something it wasn't.** The settings' save is now up to 1.4 MB of JSON. The form sends the logo only when it changed, a save that changes nothing still isn't a change, and a teammate's save arriving while someone is choosing a look leaves their choice alone, as it leaves typing alone. Phases 2 and 4.
14. **A teammate issues or deletes the draft someone is editing.** The save gets a 409 or a 404, and the page keeps what was typed and says why. Phase 5.
15. **The fonts don't reach Render, or ReportLab fails there.** `fonts.py` reads the files from its own folder, and a test checks the five files and their licences are there. The proof on Render is the owner downloading a PDF from the shared app. Phases 3 and 6.

## Proof

`npm run check` runs everything below apart from the by-hand checks. The existing tests must still pass, with only the changes listed in [Files that change](#files-that-change).

The intent's success criteria:

1. `npm run check` passes: at the end of Phase 6.
2. Three lines add up exactly, tax included, in the app and on the PDF: `test_invoices.py`, `test_invoice_layout.py`, `test_invoice_pdf.py`, `InvoiceForm.test.tsx` and the first test in `invoices.spec.ts`.
3. An issued invoice can't be changed, through the page or the API, and its number never changes: the refusals in `test_invoices.py`, `Invoice.test.tsx` and "an issued invoice has no form" in `invoices.spec.ts`.
4. Payments bring the balance to zero and the invoice becomes paid, and too much is refused: `test_invoice_payments.py`, `Invoice.test.tsx` and "payments" in `invoices.spec.ts`.
5. An invoice past its due date shows as overdue on its page, in the list and on the dashboard: `test_invoices.py`, `test_invoice_money.py` and "overdue" in `invoices.spec.ts`.
6. No gaps or repeats, even at the same moment: "twenty at once" in `test_invoices.py`.
7. Each design, with any accepted color and a logo, gives a PDF that looks like its preview: `test_invoice_layout.py`, `test_invoice_pdf.py`, `Paper.test.tsx`, both on `shared/paper-cases.json`, then the side-by-side check by hand.
8. A file that isn't a PNG or JPEG is refused, even renamed: `test_logo.py`, `SettingsPage.test.tsx` and "a renamed file" in `documents.spec.ts`.
9. A fresh copy is full of realistic figures: `test_sample_data.py` and "the sample invoices" in `invoices.spec.ts`.

### Unit tests: backend (pytest)

- **`test_invoices.py`, drafts:** each rule and message in IN8, at and past each limit. A deal that isn't won. A missing product, an archived one, and an archived one already on the draft. A line keeps its description and price when its product is renamed, repriced or archived. The sums come from the lines whatever sums are sent. A draft's tax follows the settings' rate. Deleting a draft. A line's error is named by its place. (IN3, IN6 to IN11)
- **`test_invoices.py`, issuing:** the number, the issue date and the due date with today fixed, at terms of 0 and 30 days, across a month's and a year's end. The company's details, the tax and the sums kept while the settings, the deal, the organization, the contact and a product change after. No company name refuses. Twenty at once get twenty numbers with no gaps or repeats. A failed issue gives its number back. A draft never has a number, and the number stays when the prefix changes. A draft whose deal has since left Won, or lost its organization, still issues. (IN12, IN13, B15)
- **`test_invoices.py`, what's refused:** every route that could change or delete an issued, paid or void invoice answers 409 in its words and changes nothing. Voiding an issued invoice keeps its number, and one with payments, a draft and a void one are refused. (IN14, IN15)
- **`test_invoices.py`, what it shows as:** every row of IN2 with today fixed: due today, due yesterday, part paid and not yet due, part paid and overdue, paid, void and draft, with `days_overdue` only on an overdue one. (IN2)
- **`test_invoices.py`, the rest:** the list for a deal, for an organization, and for an id that matches nothing. A draft's and a void invoice's balance blank, a paid one's 0. Who added and last changed, through every step. A deal with an invoice, a draft or a void one included, can't be deleted, in D4's words, and can once its draft is deleted. Its organization still can, and the invoice then has none. (IN4, IN5, IN25, IN27, IN28)
- **`test_invoice_payments.py`:** in part, in full, and in several that reach the total, which makes the invoice paid in the same save. More than the balance, zero, a negative amount, a fraction of a cent and a future date are each refused with their message. A date before the issue date is fine. Two at once can't add up to more than is owed. Deleting one puts the balance back and makes a paid invoice issued again. A payment's id under another invoice's address is a 404 and deletes nothing. A payment on a draft, a paid or a void invoice is refused. Who recorded each. (IN16 to IN18)
- **`test_invoice_money.py`:** a small dataset with known answers. Each block's edges, at 0, 1, 30, 31, 60, 61, 90 and 91 days. Drafts, paid and void invoices left out. The payments by month across the turn of a year. A deleted payment gone. Nothing at all. (IN29 to IN32)
- **`test_invoice_layout.py`,** for each design, with the fonts loaded once: every item inside the page and its margins, and no text under 8 points. Three lines whose amounts, tax and total are the backend's own to the cent, each with its $ and its cents, and dates as `Oct 31, 2026`. A draft reads Draft. A blank tax label reads Tax, and a rate of 0% leaves the tax out. Paid and balance show only once something is paid, and a void invoice shows no balance. Each mark for its status, in its own color, and none for the others. No logo puts the name in its place. An address of more than eight lines. A word too long for its column. Bill to with blank lines and Windows line endings. 100 lines run onto further pages, with the headings repeated, the totals together and each page numbered. Markup stays as typed. The accent color where the design uses it. The same invoice and look always give the same pages. (IN19 to IN22, IN24)
- **`test_invoice_pdf.py`:** through a stand-in canvas, every item of a layout is drawn once, at its place, in its font, size and color, and nothing else is, for each design and for `shared/paper-cases.json`. The real PDF starts with `%PDF`, has the layout's number of pages and carries the fonts its design uses, all three families in Classic. A PNG with see-through parts and a JPEG logo each give a PDF. A character the fonts lack still gives a PDF. A draft's is refused. The reply's type, and the file named by the number. The font files and licences are there. The three preview routes: a saved invoice's, a draft's as typed, which saves nothing and checks IN8's rules, and the sample's, in the design and color sent. (IN20, IN23, IN33)
- **`test_logo.py`:** a PNG and a JPEG kept as sent, with the type from the bytes. A text file and an SVG named `logo.png`, a GIF, a PNG cut short, text that isn't base64, a `data:` address, one over 1 MB and one over 2,000 pixels a side are each refused with their message, and nothing is saved. Removing it. The same logo sent again isn't a change. `GET /settings/logo`'s headers, and its 404 with none. No read of the settings selects the bytes. (B20)
- **`test_company_settings.py`:** the accent colors in `shared/settings-cases.json`, saved in capitals. A design that isn't one of the three. The reply's logo as type and fingerprint. (B18, B19)
- **`test_numbers.py`:** the settings as later areas read them have no logo bytes. (B15)
- **`test_delete.py`:** the areas' holds are exactly the invoices' one, on a deal. (D4)
- **`test_migrations.py`:** the tables match `invoices/tables.py`. A `0006` database with records and saved settings keeps them, gets the three tables empty, and the settings get Classic, Midnight and no logo. The Postgres SQL makes every column of cents a `bigint` and the logo a `bytea`, keeps the new defaults in the table, and turns on row-level security for the three tables. One head. (Data model, B13)
- **`test_sample_data.py`:** one invoice for every won deal of the last 12 months, its subtotal equal to the deal's value. Numbers in the order issued, from INV-0001 with no gaps, and the count left at the last. Every line of IN36, seeded on the 1st, the 15th and the last day of months of each length. Put down to the made-up teammates. The sample company's design, color and logo. (IN35 to IN37, B12)
- **`test_cli.py`:** seed and empty count the invoices and the invoice payments, wipe all three tables, and start the count again at 1. Seed puts the sample logo back, and empty leaves the logo as it was. (C4)
- **`test_every_route.py`:** the 14 routes and `GET /settings/logo` are found, so the token, host and bad-input checks reach them. (Security)
- **`test_limits.py`:** the limits data has 500 invoices, 1,500 lines and 1,000 payments. (Q1)

### Unit tests: frontend (Vitest)

- **`company/settings.test.ts`:** the accent colors' shared cases, with both messages. A file too big, and one of the wrong type. (B19, B20)
- **`company/SettingsPage.test.tsx`:** choosing each design. The color picked and typed. A refused file sends nothing. A chosen logo shows at once and goes as base64 text only with Save settings. Remove logo. A save with the logo untouched sends none. The panel with no preview handed to it. (B18 to B21)
- **`invoices/SamplePreview.test.tsx`:** asks again as each choice changes, shows a chosen file in the logo's box, and is left alone by a refused color. (B21, IN33)
- **`invoices/Paper.test.tsx`:** each item of `shared/paper-cases.json` drawn where it says, in its font, size and color. Text set from the right kept at its right edge. The logo fitted inside its box. The mark turned. Pages one under another. Markup shown as typed. (IN20)
- **`invoices/usePreview.test.tsx`:** the pause before asking. An older reply arriving late. The last pages staying while the next load. Nothing asked while the form breaks a rule. A failed read saying so, with Try again. (IN20)
- **`invoices/InvoiceForm.test.tsx`:** the deal fills Bill to unless something is typed there. No won deals. Add line offers active products only, and a product fills its line. Each message in IN8. The amounts and sums as they're typed, from the shared totals cases. A save sends lines and no sums. A server's message for a line goes beside that line. A failed save keeps what was typed. Issue saves first, asks, and stops if the save fails. Enter saves and never issues. (IN6 to IN12)
- **`invoices/pages/Invoice.test.tsx`:** for each status, which buttons it offers. The balance bar and its figures, how late an overdue one is, Paid in full, and no bar on a void one. The payments, with who recorded them. Each message in the Record payment dialog, more than is owed included. The words of the delete, void and issue dialogs. One save however quickly it's pressed. A 409 or a 404 because a teammate got there first keeps what was typed. An invoice that doesn't exist. Reading again when the day changes. (IN5, IN14 to IN18)
- **`invoices/pages/Invoices.test.tsx`:** the columns and the default sort, with drafts last. A draft's row. The status filter with its counts, working with search and kept in the address. Each empty state. (IN25, IN26)
- **`invoices/panels.test.tsx`:** New invoice on a won deal only, and what the others say. An organization's total owed and "See all". (IN27, IN28)
- **`invoices/MoneySection.test.tsx`:** what's owed and what's overdue, and where they link. The five blocks with one empty. This month's payments beside last month's, and the bars with the current month marked. Each empty state. Reading again when the day changes. (IN29 to IN32)
- **`components/Confirm.test.tsx`:** the title, the words, the main button and Cancel, and one press counted once.
- **`lib/saveErrors.test.ts`, `components/DataTable.test.tsx`:** a message for a field inside a list, and a table whose rows have no buttons, while the tables that give both still show them.
- **`App.test.tsx`, `layout.test.ts`:** the three routes, and the invoices area importing only what it may. (N2, Layout rules)

### End-to-end tests (Playwright Test)

Both new files put the sample data back before each test. Each step waits for the exact thing it needs, such as the reply to the save.

`e2e/invoices.spec.ts`:

- **An invoice with three lines adds up:** on a won deal, New invoice, three products, a changed quantity and price. The totals match to the cent in the form, on the preview and, once saved, in the Invoices table. (IN6 to IN10)
- **An issued invoice has no form:** Issue invoice, confirm, and the page shows the number and the paper alone. A `PATCH` and a `DELETE` each get a 409. (IN12, IN14)
- **Payments:** a part payment moves the bar and the balance. One for more than the balance is refused beside the amount. The rest makes it Paid in full. Deleting a payment puts the balance back. (IN16 to IN18)
- **Overdue:** a sample overdue invoice shows Overdue on its page, in the table under the Overdue filter, and in the Money section's overdue line, which opens that filter. (IN2, IN26, IN29)
- **Voiding:** Void invoice keeps the number, and the table shows Void with no balance. (IN15)
- **The PDF downloads:** the file is named after the number and starts as a PDF does. (IN23)
- **The sample invoices:** on a fresh copy, the Invoices section shows every status with its count, a won deal's and its organization's pages list their invoices, and the Money section shows what's owed, the five blocks and 12 bars. (IN27 to IN31, IN35, IN36)
- **Three answers in two clicks:** what customers owe, which invoices are overdue and who has paid, each from the dashboard. (IN34)
- **A deal with invoices can't be deleted:** the dialog says how many, and offers only Close. (IN4)

`e2e/documents.spec.ts`:

- **The look follows each choice:** each design, a picked color and a chosen logo change the sample's preview before anything is saved, and a color that's too light is refused with its message. (B18, B19, B21)
- **A logo is saved and shown:** after Save settings and a refresh, the logo is on the page and on an invoice's preview. Remove logo takes it off both. (B20)
- **A renamed file:** a text file named `logo.png` is refused, and nothing is saved. (B20)
- **A new look restyles an issued invoice:** the same invoice's preview changes design, and what it says doesn't. (IN13, B18)

Changed files:

- **`e2e/stress.spec.ts`:** the Invoices table opens in under a second, the Money section's data arrives in under 200ms, a 100-line draft's preview follows a keystroke within 300ms, and its PDF arrives in under a second. (Q1)
- **`e2e/quality.spec.ts`, `e2e/menu.spec.ts`:** no sideways scrolling, no console errors, every control reached by keyboard, and the contrast rules in both modes, on the invoice pages and the Documents panel. (N3, Q2, Q3, L3, L5)

### By hand

- **The agent, on a temporary database:** the Invoices table, a draft, an issued, a paid, an overdue and a void invoice, the panels, the Money section and the Documents panel, in Chrome at 1280 by 720 and 1440 by 900, in light and dark mode. For each design, a downloaded PDF beside its preview, for a three-line invoice and a 100-line one, with the sample logo and with none. The keyboard alone from New invoice to Issue invoice. Then it stops the server and checks the ports are free.
- **The project owner:** the paper's check in [testing.md](../../specs/testing.md#tests), printed, for each design, color and logo. On the shared app, the agent never runs `npm start` or opens `.env`. If the owner chooses to, they run `npm start`, which runs migration `0007` on the team's database, then upload a logo, issue an invoice from each of two browsers at once, record a payment and download a PDF. That is also the proof that ReportLab and the fonts work on Render.
