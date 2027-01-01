## Review of branch `quote-to-invoice`

Reviewed: the working tree against `main` (`git diff --merge-base main`), 5 commits (`5db720e` to `31c80c3`), 49 files, nothing uncommitted or untracked. Plan: `docs/changes/quote-to-invoice/plan.md`.

Not read: None. Every changed file was read through its diff, or whole where it was new. I didn't read `docs/spec.md` or the area files from end to end, only their changed parts and targeted searches.

### Important

None.

### Nits

1. **No test opens a voided invoice from its quote.** V32 says Open invoice works for a draft, issued or void invoice. `QuoteInvoice.test.tsx` covers only draft and issued, and the void case in `test_quote_to_invoice.py` checks only that a second invoice is refused. If `?quote_id=` started leaving out void invoices, no test would fail. `/home/runner/work/accountable/accountable/backend/tests/test_quote_to_invoice.py:108` (V32, V33) Pass: matches the spec.
2. **The docs say the quotes area gives only accepted quotes.** The reader returns a quote in any status, and the route relies on that to refuse the others. The wording is in `/home/runner/work/accountable/accountable/docs/specs/architecture.md` (the file tree and the import rules) and `backend.md` ("gives `main.py` its accepted quotes"). Pass: described by the spec.
3. **The read count for a quote's page leaves out the new request.** `testing.md` says a quote's page takes three database reads. An accepted quote's page now also calls `GET /invoices?quote_id=`, which reads the list and the settings, and no Q1 test covers that call. `/home/runner/work/accountable/accountable/docs/specs/testing.md` (Q1) Pass: described by the spec.
4. **The coverage paragraph says "lines and branches", but branches aren't measured.** Neither `pyproject.toml` nor `scripts/checks.mjs` turns branch coverage on. This was already so before the branch, but the branch edited that paragraph. It also set `core = "sysmon"`, which on Python 3.12 can't measure branches, so turning them on would drop back to the slower tracer. `/home/runner/work/accountable/accountable/pyproject.toml:55` Pass: described by the spec.

### Checked

- **Bugs:** I followed the new route and its refusal order, line copying, Bill to, the migration, sample-data linking, the bulk limits data, the quote page components and the tax note, and found nothing.
- **Security:** the new route is in the every-route sign-in and bad-input test, no table is added, and no secrets or personal data appear in the change. I found nothing.
- **Matches the spec and plan.md:** the planned behavior is there, with only nit 1 as a test gap. The tests that now check less of the screen still leave the messages and their display covered elsewhere.
- **Described by the spec:** the new files, route, columns and tests are described. Nits 2 to 4 are wording or out-of-date points.
- **Follows STANDARDS.md:** I found nothing, with style left out as asked.
- **Unconfirmed:** I couldn't run anything. `docs/STATUS.md` says the end-to-end and speed tests haven't been run, including `e2e/quote-to-invoice.spec.ts`. Run `npm run check` before merging (success criterion 1). It would also show whether every unit test takes under a second, as the intent asks.
