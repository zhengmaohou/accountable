# Plan: quotes

This plan turns the quotes intent and the spec, already updated on this branch, into build work. IDs such as QT16 are the spec's requirements, most of them in `docs/specs/quotes.md`. The intent wins over the spec and the spec wins over this plan. If the build shows the spec is wrong, fix the spec in the same change and say so in `docs/STATUS.md`.

The plan ends with the build. ui-check, the review and `docs/IMPROVE.md` come after it.

**Two new dependencies, and the case for each.** The intent allows one only if the plan makes the case.

- **fpdf2**, for the PDF. Nothing in the stack makes a PDF, and the backend has to make it, so the tests can read what's on it. uv's dry run on 2026-12-30 brings fpdf2 2.9.0, fontTools 4.69.1 and Pillow 13.0.0, all as wheels for Python 3.12, with no system packages, which is what Render's native runtime needs. WeasyPrint needs Pango from the system, so it's out. ReportLab would meet the rule too, and is the fallback if the first step below goes badly. fpdf2 draws text as plain text unless asked for HTML or markdown, which this build never asks for.
- **pypdf** 7.4.2, in the dev group only. It reads a PDF's text back, so the backend tests can check the words and figures on it. Without it they could only check that bytes came back.

## Files that change

One agent, working through the phases in [Order of work](#order-of-work). The two sides meet at the API below and at `shared/totals-cases.json`, which is already there.

### What the two sides agree on

`GET /api/quotes/{id}` replies with the quote as its page and its PDF show it:

```json
{
  "id": 7,
  "number": "QT-0004",
  "status": "sent",
  "deal": { "id": 12, "name": "Renewal and upgrade", "open": true, "accepted_quote": null },
  "quote_date": "2026-11-05",
  "valid_until": "2026-12-05",
  "sent_on": "2026-11-06",
  "decided_on": null,
  "company": { "name": "Plainsong Systems", "address": "48 Orchard Row, Suite 210\nBrooklyn, NY 11201", "email": "accounts@plainsong.example", "phone": "(718) 555-0142" },
  "prepared_for": { "organization": "Harbor & Pine", "contact": "Sam Carter" },
  "tax_label": "Sales tax",
  "tax_rate": "8.875",
  "lines": [
    { "id": 31, "product_id": 1, "name": "Standard license, per user per year", "description": "One named user, with every module and updates.", "quantity": 40, "unit_price_cents": 48000, "amount_cents": 1920000 }
  ],
  "subtotal_cents": 2398800,
  "tax_cents": 212894,
  "total_cents": 2611694,
  "created_at": "2026-11-05T14:03:00Z",
  "created_by": { "id": "teammate-alex-rivera", "name": "Alex Rivera" },
  "updated_at": "2026-11-06T09:12:00Z",
  "updated_by": { "id": "teammate-alex-rivera", "name": "Alex Rivera" }
}
```

- Money is whole cents. `tax_rate` is text, as the settings send it. Dates are plain dates.
- `status` is as saved. The browser works out Expired from `valid_until` and `useToday` (QT3).
- On a draft, `company`, `prepared_for`, `tax_label` and `tax_rate` come from the settings and the deal at each read. On any other quote they come from the quote's own columns.
- `deal.open` and `deal.accepted_quote`, a number such as `"QT-0003"` or null, are what the page needs to show Accept or the reason it can't (QT19).
- `GET /api/quotes/new?deal_id=12` gives the same shape before anything is saved: `id` and `number` null, no lines, `quote_date` today and `valid_until` 30 days on.
- `GET /api/quotes` gives a row for each quote: `id`, `number`, `status`, `deal` with its id and name, `organization` with its id and name or null, the two dates, and the subtotal, tax and total in cents. `deal_id` or `organization_id` narrows it. The table sorts Number by `id`, which rises in the order the numbers were taken.
- `POST /api/quotes` takes `deal_id`, `valid_until` and `lines`. `PATCH /api/quotes/{id}` takes `valid_until`, `lines` or both, with the lines whole and in order. A line names `id` if it's already on the quote, or `product_id` if it's new, with `description`, `quantity` and `unit_price_cents`. Any amount sent is ignored.
- `send`, `accept`, `decline` and `copy` are POSTs with no body. `accept` replies with the quote, the deal's name and new value, the close date and the new customer's name, for QT18's message.
- Refusals: a 409 with `{"detail": "..."}` in the spec's words, a 422 with `{"detail": "Check the form.", "fields": {"lines.2.quantity": "..."}}`, and a 405 for `DELETE`.

### Backend: new files

- `backend/accountable/quotes/__init__.py`: empty, as in `crm/`.
- `quotes/tables.py`: `quotes` and `quote_lines` from [backend.md](../../specs/backend.md#data-model), with `who.columns()` and `TABLE_OPTIONS`. `RECORDS = (quotes,)`. `HOLDS = (Hold(quotes.c.deal_id, "quote"),)`. The status check and the index `ix_quotes_one_accepted`, unique on `deal_id` where the status is accepted, are written as expressions, with `sqlite_where` and `postgresql_where`, because the layout test refuses SQL in a string.
- `quotes/schemas.py`: `FIELD_MESSAGES`, the request models `QuoteCreate`, `QuoteUpdate` and `LineIn`, and the replies. Quantity is `company/tax.py`'s type. Text limits come from `api.py`.
- `quotes/document.py`: `Document`, a quote as its page and PDF show it, with `read(conn, quote_id)` and `for_new(conn, deal_id, today)`. The one place that decides between a draft's live values and a sent quote's fixed ones.
- `quotes/router.py`: the ten routes in [backend.md](../../specs/backend.md#api), each write inside one `db.writing()` transaction.
- `quotes/pdf.py`: `render(document) -> bytes`, the [quote document](../../specs/quotes.md#quote-document) drawn with fpdf2, and the four paper colors.
- `quotes/fonts/`: `InstrumentSans-Regular.ttf`, `InstrumentSans-SemiBold.ttf`, `JetBrainsMono-Regular.ttf`, and each family's OFL text.
- `quotes/sample_data.py`: `fill(conn, today)`, the sample quotes in M3 and M8.
- `migrations/versions/0007_quotes.py`: both tables, their indexes and constraints, and row-level security on Postgres. The downgrade drops them.
- `backend/tests/test_quotes.py` and `backend/tests/test_quote_pdf.py`: see [Proof](#proof).

### Backend: existing files

- `pyproject.toml`, `uv.lock`: fpdf2 as a dependency, pypdf in the dev group.
- `crm/rules.py`: `change_stage` takes `value: int | None = None` and sets the deal's value when one is given. Nothing else in the CRM changes.
- `main.py`: a fourth `Area`, with the quotes router, its messages and its holds.
- `cli.py`: imports the quotes' tables and sample data. `RECORDS` gains quotes. `fill_sample` fills quotes last, after the CRM, the products and the company, because it reads all three.
- `migrations/env.py`: imports `quotes.tables`.
- `backend/tests/limits_data.py`: 1,000 quotes with 5,000 lines between them, one of them with 100 lines.
- `test_rules.py`, `test_delete.py`, `test_sample_data.py`, `test_migrations.py`, `test_cli.py`, `test_every_route.py`, `test_limits.py`: see [Proof](#proof).

`crm/sample_data.py` doesn't change. The sample quotes read who moved each won deal, and when, from the CRM's stage changes, and put the acceptance down to the same teammate on the same day (M4).

### Frontend: new files

- `frontend/src/quotes/queries.ts`: the types, `useQuotes`, `useQuote`, `useNewQuote`, and the saves, through `useWrite`.
- `quotes/status.ts`: the status shown for a quote on a given today, its chip's tone, the sort order, and the six figures from a list of quotes.
- `quotes/QuoteDocument.tsx`: the sheet, drawn from a document and its lines, with the sums from `company/tax.ts`.
- `quotes/QuoteForm.tsx`: a draft's form, with its lines as a field array and Add product.
- `quotes/panels.tsx`: the Quotes panels for a deal's and an organization's page.
- `quotes/pages/Quotes.tsx` and `quotes/pages/Quote.tsx`: the table with its figures, and the quote page, new drafts included.
- `components/Confirm.tsx`: a dialog that asks first for something that isn't a delete. `ConfirmDelete` is worded and colored for deletes.
- A test file beside each, apart from `queries.ts`, which the pages' tests cover.

### Frontend: existing files

- `App.tsx`: Quotes joins `SECTIONS`, with lucide's `FileText`. Routes for `/quotes`, `/quotes/new` and `/quotes/:id`. The two panels join `DEAL_PANELS` and `ORGANIZATION_PANELS`.
- `styles.css`: the four paper tokens, with the same value in both modes.
- `App.test.tsx`, `layout.test.ts`: the new routes open their pages, and the test that says there's no later area yet now has one to check.

### End-to-end tests

- `e2e/quotes.spec.ts`: new. See [Proof](#proof).
- `e2e/helpers.ts`: Quotes joins `SECTIONS`.
- `e2e/stress.spec.ts`: the Quotes table, the 100-line preview and its PDF.
- `e2e/quality.spec.ts`, `e2e/menu.spec.ts`: `/quotes` and a quote's page join the checks for sideways scrolling, console errors, the keyboard and contrast. The contrast sweep expects the sheet to stay light in dark mode.
- `e2e/records.spec.ts`, `failures.spec.ts`, `menu.spec.ts`, `start.spec.ts`, `data.spec.ts`: only where a test deletes a sample deal that now has quotes, or counts the records.

### Docs and the harness

- `docs/STATUS.md`: the clearing SQL adds `quote_lines` and `quotes` ahead of `deals`. The run instructions mention Quotes. The design entry gains a build entry.
- `.claude/agents/ui-check.md`: step 1 also reads `quotes.md`.
- `docs/specs/architecture.md`: its library line says fpdf2 brings defusedxml, which uv's dry run didn't list. Correct it from `uv.lock`.
- The other spec files: only where the build shows they're wrong.

## Order of work

Four phases. Each step writes its tests first and sees them fail. Each phase ends with `npm run check:quick` passing, and the last with `npm run check`.

### Phase 1: prove the PDF can be made

1. Add fpdf2 and pypdf with uv. Fetch the two font families from Google Fonts' repository, the build's one step that needs the internet. If fpdf2 can't take the variable files at the weights needed, cut the three static files once with fontTools and keep those.
2. In the scratchpad, draw a 100-line page with the three fonts, time it, and read it back with pypdf. Go on only if it takes well under a second and every word and figure reads back. Otherwise stop and bring it to the owner, with ReportLab as the other choice.

### Phase 2: the backend

1. `change_stage` takes a value, with its rows in `test_rules.py`.
2. `quotes/tables.py`, migration `0007` and the import in `env.py`. Get `test_migrations.py` passing, the Postgres SQL included, before going further.
3. `schemas.py`, `document.py` and the router, one route at a time in this order: new, add, read, list, save, send, accept, decline, copy. `test_quotes.py` grows with each.
4. The fourth `Area` in `main.py`. Then `test_delete.py` and `test_every_route.py`.
5. `pdf.py` and its route, with `test_quote_pdf.py`.
6. `sample_data.py` and `cli.py`. Then `test_sample_data.py` and `test_cli.py`, and any backend test that deletes a sample deal which now has quotes.
7. `limits_data.py` and `test_limits.py`.

### Phase 3: the frontend

1. The paper tokens and `Confirm.tsx`.
2. `queries.ts` and `status.ts`.
3. `QuoteDocument.tsx`, against the cases in `shared/totals-cases.json`.
4. `QuoteForm.tsx`, then `pages/Quote.tsx` in each status.
5. `pages/Quotes.tsx`, `panels.tsx`, and the section, routes and panels in `App.tsx`.

### Phase 4: end to end, and finishing

1. `e2e/quotes.spec.ts`, the section in `e2e/helpers.ts`, and the changes to the other specs.
2. The three speed tests in `e2e/stress.spec.ts`.
3. Start the app on a temporary database, `ACCOUNTABLE_DB=<scratchpad>/accountable.db npm run dev`, and go through the checks under [By hand](#by-hand). Stop the server by its process ID and check ports 5173 and 8765 are free.
4. The docs under [Docs and the harness](#docs-and-the-harness), and any part of the spec the build showed to be wrong.
5. Run `npm run check` until it passes, saving no file while its end-to-end tests run.

## Risks

Most damaging first.

1. **The migration changes real databases, and nothing takes it back.** It runs on whatever database the app starts on. It only adds two tables. But once a database is at `0007`, `main`'s code won't start on it until this branch merges. No agent starts the app on `data/accountable.db`: every run uses a temporary database through `ACCOUNTABLE_DB`. All phases.
2. **Invoices and bills are being built beside this, on the same shared files.** Each adds its own `0007`, and each edits `main.py`'s areas, `cli.py`, `env.py`, `App.tsx`, `e2e/helpers.ts`, `limits_data.py`, `styles.css`, `docs/STATUS.md` and the spec. The second and third to merge renumber their migration, which the one-head test makes sure of. Here, each shared file gets the smallest edit that works, one added line where it can be. All phases, and the merges.
3. **Accepting half happens.** It changes the quote, the deal and maybe the contact. All of it runs in one `db.writing()` transaction, through `change_stage`. The tests check that a refused accept changes nothing, and that two accepts at once on one deal leave one accepted quote, which the partial index backs. Phase 2.
4. **A cent's difference between the page, the API and the PDF.** The backend adds up only through `company/tax.py`, and the page through `company/tax.ts`, both proved on the shared cases. The PDF draws the reply's figures and works out none. The deal's value is `(subtotal_cents + 50) // 100`. The tests use a half cent and a half dollar. Phases 2 and 3.
5. **A sent quote changes after all.** A draft reads the settings and the deal live, and a sent quote must read only its own columns. `document.py` is the one place that chooses. The tests change the settings, the deal, the organization's name and the contact's name after sending, then compare the reply and the PDF's text. Phase 2.
6. **Something typed is read as markup, or breaks the PDF.** `pdf.py` never uses fpdf2's HTML or markdown. The tests put `<b>Rush</b>` and `**Rush**` in a description and find them on the PDF as typed. A character the fonts don't have, such as an emoji, must still give a PDF, not a 500. Phase 2.
7. **The sample quotes break existing tests.** They hold 31 sample deals: the 16 in Proposal and Negotiation and the 15 won in the last three months. A test that deletes one of those now gets a 409. Each such test moves to a deal in New or Qualified, or to one it adds. Each accepted quote's value must equal its deal's, so one line on each takes a hand-set price that closes the gap. Phases 2 and 4.
8. **PDF tests take over a second.** Unit tests run 3 to 5 times slower inside the check here, so each has to take about 0.2 seconds alone. Loading three fonts for every PDF may not. Phase 1 measures it. Each PDF test draws one small quote, and the 100-line quote is drawn once. If the fonts alone are too slow, load them once for the process, and if that can't be done, bring it to the owner. Phases 1 and 2.
9. **The preview and the PDF drift apart.** They're two drawings of one design, in the browser and in fpdf2, and text wraps a little differently in each. Both take their sizes and words from [the quote document](../../specs/quotes.md#quote-document) and their figures from the same reply. A backend test reads the paper colors out of `styles.css` and compares them with `pdf.py`'s. The look itself is checked by hand, side by side. Phases 2 to 4.
10. **A number is skipped.** The number is taken inside the add's own transaction, so a failed add gives it back, and nothing is saved before Save quote. The sample quotes take theirs the same way. The tests fail an add on purpose and check the next number. Phase 2.
11. **The layout rules refuse the easy way.** The quotes area may import only `crm/tables.py`, `crm/rules.py`, `products/tables.py` and `company/`, and on the frontend `crm/queries.ts`, `crm/deals.ts`, `products/queries.ts` and `company/`. So the figures above the table are built in `quotes/` to look like Contacts' filter, not imported from it, and the deal picker is `components/RecordPicker`. Phases 2 and 3.
12. **The fonts don't reach Render.** `pdf.py` reads them from its own folder. A test checks the three files and their licences are there. The proof on Render is the owner downloading a PDF from the shared app. Phases 2 and 4.
13. **A teammate sends the draft someone is editing.** The save gets a 409, and the page keeps what was typed and says why. A newer reply never overwrites a form that's been typed in, as on the Company settings page. Phase 3.
14. **Dark mode's checks trip on the white sheet.** The contrast sweep and `colors.test.ts` assume every color has a dark value. The paper tokens are set once, for both modes, and the sweep is told the sheet stays light. Phases 3 and 4.
15. **The quote page doesn't fit at 1280 by 720.** The spec wants the title, the buttons and the first line in view. `quotes.spec.ts` checks it. If it doesn't fit, tighten the spacing, and change the spec only with the owner's say. Phase 4.

## Proof

`npm run check` runs everything below apart from the by-hand checks. The existing tests must still pass, with only the changes listed in [Files that change](#files-that-change).

The intent's success criteria:

1. `npm run check` passes: at the end of Phase 4.
2. Three lines add up exactly, tax included, in the app and on the PDF: `test_quotes.py`, `test_quote_pdf.py`, `QuoteDocument.test.tsx` and the first test in `quotes.spec.ts`.
3. A sent quote can't be changed, through the page or the API: the status tests in `test_quotes.py`, `Quote.test.tsx`, and "a sent quote has no form" in `quotes.spec.ts`.
4. Accepting moves the deal to Won with the quote's value, and the timeline shows who: `test_quotes.py`, `test_rules.py` and "accepting wins the deal" in `quotes.spec.ts`.
5. The PDF downloads, looks like the preview, and shows the company, the lines and the totals: `test_quote_pdf.py`, "the PDF downloads" in `quotes.spec.ts`, and the side-by-side check by hand.
6. A fresh copy is full of realistic quotes: `test_sample_data.py` and "the sample quotes" in `quotes.spec.ts`.

### Unit tests: backend (pytest)

- **`test_quotes.py`, adding and lines:** a quote is added only on an open deal. The first save takes the next number and a failed one gives it back. The date is today and valid-until 30 days on. Only active products can be added, and the line's name comes from the product whatever the request says. Each limit in QT9 and QT10, at it and past it. The subtotal comes from the lines whatever totals are sent. Three lines add up to the cent, with a half cent of tax rounding up. A copy has a new number, the same lines and a line whose product was archived. (QT4 to QT13, QT21, B15 to B17)
- **`test_quotes.py`, statuses:** each move in QT2, and each one it doesn't allow refused with its words, a draft declined included. A sent, accepted or declined quote refuses every change. Each of QT16's five refusals leaves a draft. An expired quote is still accepted. (QT2, QT3, QT16, QT17, QT20)
- **`test_quotes.py`, accepting:** the deal moves to Won by every line of S1, with today fixed and who moved it. The value is the nearest dollar, with $23,996.50 making $23,997. The deal's other quotes stay as they were. A closed deal refuses. A deal with an accepted quote refuses a second, naming the first, open or closed. A refused accept changes nothing. Two accepts at once leave one accepted quote. A sent quote on a won deal can still be declined. (QT18 to QT20, S1, S2)
- **`test_quotes.py`, what's fixed:** a draft follows the settings, the deal, the organization and the contact. A sent quote keeps the company's details, the tax and Prepared for after all of them change. (QT13, QT14, QT26)
- **`test_quotes.py`, the rest:** no delete route. Who added and last changed, through every change. The lists for a deal and for an organization. (QT22, QT25, QT32, QT33)
- **`test_quote_pdf.py`:** the company's details, Prepared for, every line, and the subtotal, tax and total, matching the reply to the cent. A draft is marked Draft and a sent quote isn't. Markup shows as typed and line breaks are kept. A character the fonts lack still gives a PDF. 100 lines run onto further pages, each with the headings and its page number. The file's name. A refusal while no company name is saved. The font files and licences are there. The colors match the paper tokens in `styles.css`. (QT26 to QT28)
- **`test_rules.py`:** a stage change with a value sets it, and without one leaves it. (S1)
- **`test_delete.py`:** a deal with two quotes gets "This deal has 2 quotes, so it can't be deleted." An organization with quotes on its deals still deletes. (D4, QT23)
- **`test_migrations.py`:** the tables match `quotes/tables.py`. A `0006` database with records keeps them and its count of numbers. The Postgres SQL makes the cents `bigint`, the accepted index partial, and turns on row-level security. One head. (Data model, Security)
- **`test_sample_data.py`:** every line of M3's quotes, seeded on the 1st too. Each accepted quote's value is its deal's, accepted by whoever moved the deal, on that day. Numbers run from QT-0001 with no gaps. (M3, M4, M8)
- **`test_cli.py`:** seed and empty count quotes, wipe both tables, and start the count again at 1. (C4)
- **`test_every_route.py`:** the ten routes are found, so the token, host and bad-input checks reach them. (Security)
- **`test_limits.py`:** the limits data has 1,000 quotes and 5,000 lines. (Q1)

### Unit tests: frontend (Vitest)

- **`quotes/status.test.ts`:** Sent on its valid-until date, Expired the day after. The sort order. The six figures' counts and values, with an expired quote under Expired. (QT3, QT29, QT30)
- **`quotes/QuoteDocument.test.tsx`:** the shared totals cases, drawn to the cent. Blank details left out. "Tax" for a blank label. The Draft chip on a draft only. Markup shown as text. (QT11, QT13, QT14, QT27, QT28)
- **`quotes/QuoteForm.test.tsx`:** Add product lists active products only, and adds a line with the product's description, price and a quantity of 1. Changing and removing a line updates the amounts. Each message beside its box. The 100-line and $1 trillion limits. (QT7 to QT10, F2)
- **`quotes/pages/Quote.test.tsx`:** each status with its buttons. Accept only while the quote can be accepted, and the reason shown when it can't. No form on a sent quote. One save however quickly it's pressed. A failed save keeps what was typed. A 409 because a teammate sent it keeps what was typed. A newer reply leaves a typed form alone. Each dialog's words and each message. Download PDF saves first. A quote that doesn't exist, and a new draft for a closed deal. (QT15 to QT20, QT24, QT26)
- **`quotes/pages/Quotes.test.tsx`:** the columns and the default sort. The figures as filters, with the search. Each empty state. New quote asks for an open deal. (QT4, QT29 to QT31)
- **`quotes/panels.test.tsx`:** the deal's panel, with New quote only on an open deal. The organization's panel, with each deal's name. (QT32, QT33)
- **`components/Confirm.test.tsx`:** the title, the words, the main button and Cancel, and one press counted once.
- **`App.test.tsx`, `layout.test.ts`:** the three routes, and the quotes area importing only what it may. (N2, Layout rules)

### End-to-end tests (Playwright Test)

`e2e/quotes.spec.ts` puts the sample data back before each test. Each step waits for the exact thing it needs, such as the reply to the save.

- **A quote with three lines adds up:** on an open deal, New quote, three products, a changed quantity and price. The totals match to the cent in the form, the preview and, once saved, the Quotes table. (QT4 to QT12)
- **A sent quote has no form:** Mark as sent, confirm, and the page shows the sheet alone. A `PATCH` gets a 409. (QT16, QT17)
- **Accepting wins the deal:** Accept names the deal and its new value. After it, the deal is Won at that value, and its timeline says who moved it. The deal's other sent quote is still Sent, with no Accept and the reason shown, and can be declined. (QT18 to QT20)
- **Copying:** Copy to new draft opens a new number with the same lines. (QT21)
- **The PDF downloads:** the file is named after the number and starts as a PDF does. (QT26)
- **The sample quotes:** on a fresh copy, the Quotes section shows every status with its figure, and a Proposal deal's and its organization's pages list their quotes. (M3, QT30, QT32, QT33)
- **A deal with quotes can't be deleted:** the dialog says how many, and offers only Close. (QT23)
- **The page fits at 1280 by 720:** the title, the buttons and the first line are in view.

Changed files:

- **`e2e/stress.spec.ts`:** the Quotes table opens in under a second, a keystroke in a 100-line quote updates the preview within 100ms, and its PDF arrives in under a second. (Q1)
- **`e2e/quality.spec.ts`, `e2e/menu.spec.ts`:** no sideways scrolling, no console errors, every control reached by keyboard, and the contrast rules in both modes, with the sheet light in dark mode. (N3, Q2, Q3, L3, L5)

### By hand

- **The agent, on a temporary database:** the Quotes table, a draft, a sent quote and the panels, in Chrome at 1280 by 720 and 1440 by 900, in light and dark mode. A downloaded PDF beside its preview, for a three-line quote and a 100-line one. The keyboard alone from New quote to Mark as sent. Then it stops the server and checks the ports are free.
- **The project owner, on the shared app:** the agent never runs `npm start` or opens `.env`. If the owner chooses to, they run `npm start`, which runs migration `0007` on the team's database, then make, send, accept and download a quote. That is also the proof that the fonts reached Render.
