## Review of balance-sheet against main

Reviewed: the working tree against `main` (base `f739f88`), 4 commits, 7 files, no uncommitted or untracked files. Plan: `/home/runner/work/accountable/accountable/docs/changes/balance-sheet/plan.md`.

Not read: None.

### Important

1. **The balance sheet isn't built.** All 7 changed files are docs, with no code and no tests.
   - `backend/accountable/books/` and `frontend/src/books/` don't exist, and there's no `/books/balance-sheet` route or Balance sheet page. The UI check found "This page no longer exists" at `/accounting/balance-sheet`.
   - The cause is that the books were never merged in. `intent.md` line 41 and `plan.md` line 5 both require `origin/week2day4-books` before the build, and say to stop without it. That ref is available here.
   - Next step: merge it, settle the conflicts the plan lists, then build and review again.
   - `/home/runner/work/accountable/accountable/docs/changes/balance-sheet/plan.md:5`. (Z1 to Z21) Pass: matches the spec and plan.md.

2. **The spec describes a product this branch doesn't have.** Merging as it stands would leave these false statements on `main`:
   - `docs/spec.md:158` and `:197` list the Balance sheet page and its area file.
   - `docs/specs/backend.md:336` lists a route that doesn't exist.
   - `docs/specs/frontend.md:21` says "the page lives in `books/`".
   - `docs/specs/balance-sheet.md` relies on `books.md` (J2, J4, J6, J12, J15, J16), which isn't on this branch, so those links are broken.
   - `docs/spec.md:69` still says accounting entries, such as a ledger, are not in Accountable.

   The plan leaves the remaining doc updates (`books.md`, the summary, Q1, `architecture.md`, `testing.md`, `STATUS.md`) to the build, which hasn't happened. `/home/runner/work/accountable/accountable/docs/specs/balance-sheet.md:7`. Pass: described by the spec.

### Nits

1. **No planned test for reading again after a save.** Z9 says that after any save the page reads the figures again and stays on the same date. The plan's Proof covers only a new day (line 124) and an API payment seen after the page is read again (line 132). Add a test that saves in the app while an earlier stop is chosen. `/home/runner/work/accountable/accountable/docs/changes/balance-sheet/plan.md:124`. (Z9)

### Checked

- **Bugs:** there's no code in the change, so there was nothing to trace.
- **Security:** the 7 doc files contain no secrets or real personal data, and nothing changes access. Found nothing.
- **Matches the spec and plan.md:** none of Z1 to Z21 or the plan's files and tests is there (Important 1, Nit 1). I didn't run `npm run check`, so success criterion 1 is unconfirmed.
- **Described by the spec:** there's no undescribed code, and the new area file is in the index. The spec is ahead of the code and partly contradicts itself (Important 2).
- **Follows STANDARDS.md:** there's no code to check, and style was skipped as asked.
