## Review of `books` against `main`

Reviewed: `git diff --merge-base main` on `books`, 5 commits (`b6d5d66` to `d536b44`), 61 files, and nothing uncommitted or untracked. Plan: `docs/changes/books/plan.md`. I ran no tests or app.

Not read: None.

### Important

1. **Some unit tests still take over a second, against the intent.** The intent says every unit test, old and new, runs in under a second on this computer. `docs/STATUS.md` says two `seed` tests in `test_cli.py` took 1.3s and 1.1s, and that fixing them "is still to do". One already took 1.1s before this change, and `seed` now writes the books too. Unconfirmed: run `npm run check:quick` and read its list of slow tests, including the new upgrade test in `test_migrations.py`. `/home/runner/work/accountable/accountable/docs/STATUS.md`. Pass: matches the spec and plan.md.

### Nits

1. **The frozen checks can pass on no entries. This is the last chance to fix it.** `check_the_books` never asserts that `/accounting/entries` returned anything. If it returned `[]`, "every entry balances" and "the books balance" would both pass (0 == 0). If a later change pages that route, as the plan suggests, they would check only one page, and the file can't be edited. Consider checking that the entries add up to the Receivable and Payable balances. `/home/runner/work/accountable/accountable/backend/tests/test_books_checks.py:38-47` (J13).
2. **A save during the deploy gap can leave a bill that can't be changed.** If the old version marks a paid bill unpaid after the migration has run, its payment entry stays in force. Marking it paid again in the new version posts a second one. The next unpay, delete, or change to its amount or paid date then fails with a 500, because `.one_or_none()` finds two. The plan and STATUS only say such saves get no entry. Deploying while nobody is using the app avoids it. `/home/runner/work/accountable/accountable/backend/accountable/books.py:228-235` (J5, J6).
3. **"A failed save leaves neither" is tested only for adding and editing a bill.** No test makes posting fail for issue, void, recording or deleting a payment, deleting a bill or saving the opening balance. Posting any of these in a separate transaction would go unnoticed. The code is correct today. `/home/runner/work/accountable/accountable/backend/tests/test_books.py:449` (J6).
4. **A planned test change is missing.** The plan says `test_cli.py` will check that the two new tables are wiped and that `cli.py` imports `books`. The file is unchanged. Emptying the books is still tested in `test_books.py`. `/home/runner/work/accountable/accountable/backend/tests/test_cli.py:66-80`.

### Checked

- **Bugs:** covered posting and reversing in every route, the sample fills, `seed` and `empty`, the migration's backfill, the three reads with the opening balance rule, and the new pages and top bar. I found nothing beyond nit 2.
- **Security:** the new routes only read, and both new tables get row-level security. I found no exposed secrets or data.
- **Matches the spec and plan.md:** Important 1 and nits 1, 3 and 4. The end-to-end and speed tests haven't been run, as STATUS says, so `npm run check` is still needed before merging. That includes the new Tab counts in `quality.spec.ts`.
- **Described by the spec:** the area files, the index, the file tree and the test list cover the change. I found nothing.
- **Follows STANDARDS.md:** I found nothing, with style skipped as you asked.
