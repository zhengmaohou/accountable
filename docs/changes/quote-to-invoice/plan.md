# Plan: quote to invoice

This plan turns the intent and the spec, already updated on this branch, into build work. IDs such as V32 are the spec's requirements, mostly in `docs/specs/invoices.md`. The intent wins over the spec, and the spec over this plan. If the build shows the spec is wrong, fix it in the same change. The plan ends with the build.

## Files that change

No new dependencies.

### Backend, in `backend/accountable/`

| File | Change |
|---|---|
| `quoted.py` (new) | What the invoices area may know about a quote: `QuotedLine` (product id, name, description, quantity, unit price), `Quoted` (id, number, deal id, status, tax rate or none, the three Prepared for parts, lines), the type of the function that reads one by id, and the FastAPI dependency that takes it from the app, as `holds.py` does. It imports no area |
| `quotes/document.py` | Reads a quote as a `Quoted`, by id for the route and every accepted one for the sample data |
| `main.py` | `Area` gains the quote reader, the quotes' entry gives it, and `make_app` puts it on the app |
| `migrations/versions/0012_invoices_from_quotes.py` (new) | Adds `quote_id`, `quote_number` and `quote_tax_rate` to `invoices`, all blank, with the foreign key to `quotes` and a unique index on `quote_id`. In batch mode, keeping SQLite's `sqlite_autoincrement`, as 0011 does |
| `invoices/tables.py` | The three columns, the foreign key written as `"quotes.id"`, and `ix_invoices_quote_id` |
| `invoices/schemas.py` | `InvoiceFromQuote` (`quote_id`), the reply's `quote` (id, number, tax rate as text, or null), "Choose a quote" and V33's three refusals |
| `invoices/routers/invoices.py` | `POST /invoices/from-quote`, `?quote_id=` on the list, and `quote` in the detail reply |
| `invoices/sample_data.py` | `fill` is handed the accepted quotes and links each to the invoice on its deal, not void, with identical lines (V38) |
| `cli.py` | `fill_sample` reads the accepted quotes and hands them to the invoices' sample data |

The route does everything inside one `db.writing()`, refusing in this order: no such quote (422 beside `quote_id`), not accepted, already has an invoice, deal not won (409 each). It then inserts the draft with `figures.bill_to()` from the quote's Prepared for and the quote's id, number and rate, and writes the lines with `write_lines()` as new `LineToSave`s. It runs none of V8's text checks (V35). Nothing on the quote is written, and no save of a draft touches the three columns.

### Frontend, in `frontend/src/`

| File | Change |
|---|---|
| `invoices/queries.ts` | `quote` on `InvoiceDetail`, `{ quote_id }` in `InvoiceFilter`, and `useInvoiceFromQuote`. Its mutation reads everything again on success and on refusal, which `useWrite` doesn't do on refusal |
| `invoices/QuoteInvoice.tsx` (new) | Three small components over the one `useInvoices({ quote_id })` read: the button (Create invoice, Open invoice, or "Couldn't load this." with Try again), the link under the deal's name, and V32's line for the details panel. Create is sent once however quickly it's pressed |
| `quotes/pages/Quote.tsx` | Takes those three as a prop, typed here, and places them on an accepted quote only, each given the quote's id and its deal's stage from the quote's own reply |
| `App.tsx` | Hands the three to the `/quotes/:id` route |
| `invoices/pages/Invoice.tsx` | "From quote QT-0004" under the title, and on a draft the tax rate note when `quote.tax_rate` differs from `tax_rate` (V36). The note is outside the preview |

### Tests

| File | Change |
|---|---|
| `backend/tests/test_quote_to_invoice.py` (new) | See Proof |
| `backend/tests/test_migrations.py` | The upgrade from `0011`, and the Postgres SQL for `0012` |
| `backend/tests/test_sample_data.py` | Passes the accepted quotes to `fill`, and checks the links |
| `backend/tests/test_every_route.py` | A sample body for the new route |
| `backend/tests/test_layout.py` | `quoted.py` joins the modules that never name an area |
| `frontend/src/invoices/QuoteInvoice.test.tsx` (new) | See Proof |
| `frontend/src/invoices/pages/Invoice.test.tsx` | `quote: null` in its replies, the link and the note |
| `frontend/src/App.test.tsx`, `frontend/src/quotes/pages/Quote.test.tsx` | Only where an accepted quote's page or an invoice's reply needs the new read or field |
| `e2e/quote-to-invoice.spec.ts` (new), `e2e/helpers.ts` | See Proof. The helpers gain accepting a quote |
| Whatever step 1 finds taking a second or more | Made quicker, with the same checks. `backend/tests/limits_data.py` is the likely one |

### Docs

- `docs/specs/frontend.md`: the quote page's components are given the deal's stage, not its id.
- `docs/specs/testing.md` and `architecture.md`: anything the build adds or names differently.
- `docs/STATUS.md`: what was built, the checks' results, and that the end-to-end and speed tests are still to run.
- The clearing steps in `docs/STATUS.md` already truncate quotes and invoices in one statement, so they stay.

## Order of work

1. **Time the unit tests as they are.** Run `npm run check:quick` before any code changes and note every unit test the summary names as taking a second or more. `docs/STATUS.md` records one, `test_the_data_really_is_at_the_limits`, whose time is the setup that fills the limits database.
2. **Fix the slow ones,** first finding where each one's time goes. For the limits fill, insert in bulk inside one transaction, or split it so no one test pays for all of it. Keep the Q1 amounts and every assertion, and change no timeout or threshold. Doing this first means later timings show only what this change adds.
3. **Schema:** `tables.py`, migration `0012` and the migration tests.
4. **The route:** `quoted.py`, `quotes/document.py`, `main.py`, the schemas and the route, with `test_quote_to_invoice.py` written alongside, and the every-route and layout tests.
5. **Sample data:** the links, `cli.py` and `test_sample_data.py`.
6. **Frontend:** queries, `QuoteInvoice.tsx`, the quote page, `App.tsx` and the invoice page, with their tests.
7. **End-to-end:** write the spec file and its helper. Search all the tests, `e2e/` included, for anything that counts an accepted quote's buttons or an invoice page's links.
8. **Finish:** `npm run format`, the docs, then `npm run check:quick` until it passes with no unit test at a second or more.

## Risks

| Risk | What guards against it |
|---|---|
| Rebuilding `invoices` on SQLite for the new foreign key loses rows, lines or payments, or lets an id be reused | Migrations run with foreign keys off. The upgrade test compares every invoice, line and payment before and after, and adds a row after deleting the newest |
| A foreign key named as `"quotes.id"` fails if `quotes/tables.py` was never imported, such as in a test that imports only invoices | `main.py`, `cli.py` and `migrations/env.py` import both. Run `test_migrations.py` and the new tests each on their own as well as in the suite |
| Two people press Create invoice at once | The check runs under the write lock, and the unique index backs it up. A test sends both |
| A page that's out of date keeps offering Create invoice | The mutation reads again on refusal too, with a test |
| A quote's words that an invoice can't take make a draft that won't save (V35) | Intended. A test shows each refusal is beside its field, and that removing or editing the line lets it save |
| An accepted quote already billed by hand can be billed twice | Accepted in the intent: nothing is linked by guesswork |
| Sample links go missing if the two areas' sample lines drift apart | The sample data test requires every accepted quote to be linked, on each seeding day |
| The new tests, or the sample data's extra read, push a unit test past a second on this slower computer | Use the existing `billing` fixtures and one behavior per test, and check the summary in step 8 |
| Making the limits fill quicker changes what Q1 is measured against | `test_the_data_really_is_at_the_limits` keeps every count and spread it checks |
| The end-to-end test isn't run during the build | It waits for the exact reply or text each step needs, and the lead runs it with `npm run check` |

## Proof

The build runs `npm run check:quick`: the code checks, the type checks and the unit tests with their coverage, with no unit test taking a second or more. The lead runs `npm run check` for the end-to-end and speed tests (success criterion 1).

### Backend unit tests

`test_quote_to_invoice.py`, through the API:

- The draft's lines, order, names, descriptions, quantities and prices equal the quote's, after one product is repriced, one renamed and one archived (success criterion 2)
- Bill to is the quote's fixed Prepared for, laid out as V5, after the deal's organization and contact change, and with blank parts left out
- A second invoice is refused with "QT-0004 already has an invoice.", while the first is a draft, issued and void, and two requests at once give one invoice and one 409 (success criterion 3)
- Deleting the draft lets the quote make another
- A draft, a sent and a declined quote are refused, as are a missing quote (422) and a deal moved out of Won, which still shows an invoice it already has
- An emoji and an over-long Bill to are copied, then refused by Save draft and by Issue invoice
- The quote's reply, who last changed it included, is the same before and after
- The draft takes the settings' tax rate, its reply keeps the quote's, and a save and an issue keep the link (success criterion 4)
- `?quote_id=` lists the quote's one invoice, or none, and an invoice from New invoice has `quote` null

Elsewhere:

- `test_migrations.py`: `0012` on a database at `0011` keeps every row and links none, the unique index refuses a second `quote_id`, the tables match the metadata, and the Postgres SQL has the columns, key and index
- `test_sample_data.py`: each accepted quote is linked to one invoice, not void, on its deal with its lines and rate, and no other invoice is linked
- `test_every_route.py` and `test_layout.py`: the new route's sign-in and bad-input checks, and no import between quotes and invoices

### Frontend unit tests

- `QuoteInvoice.test.tsx`, on the quote page: Create invoice only on an accepted quote with a won deal and no invoice; pressing it twice sends once, opens the draft and says "Draft invoice created."; Open invoice and the link once there is one, on a deal that isn't won too; V32's line; no button while the read is on its way; a failed read with Try again; a refusal shown and the button put right; nothing on other statuses
- `Invoice.test.tsx`: "From quote QT-0004" on a draft, an issued and a void invoice and not on others; the note with both rates while they differ, gone when they match and once issued

### End-to-end tests

`e2e/quote-to-invoice.spec.ts`:

- Accept a sent quote on the page, press Create invoice, and find a draft with the quote's lines, quantities, prices and Bill to (success criterion 2)
- Follow "From quote" back, find Open invoice and no Create invoice, and follow it to the same draft (success criterion 4)
- Post to `/api/invoices/from-quote` again and get the 409 (success criterion 3)
- Change the tax rate in Company settings and find the draft saying so
