## Review of profit-and-loss against main

Reviewed: the working tree against `main` (base `f739f88`), 3 commits, 9 files, nothing uncommitted or untracked. Plan: `/home/runner/work/accountable/accountable/docs/changes/profit-and-loss/plan.md`. I also read `books.md`, `test_layout.py` and searched the tests on `origin/week2day4-books`, because the plan builds on that branch. I ran no checks or tests.

Not read: None.

**The branch holds only documents: intent, plan and spec edits. There is no code or test for profit and loss.** If you meant to review only the design and plan, finding 1 is expected, and findings 2 to 4 are the ones to act on.

### Important

1. **The feature isn't built.** All 9 changed files are under `docs/`. `backend/accountable/books/` and `frontend/src/books/` aren't on the branch, and neither is any file the plan lists as new. The spec already describes the page, its routes and its tests as existing, so merging now would leave it describing things that aren't there. `docs/changes/profit-and-loss/plan.md:5` says the build must stop until the books are merged. (O1 to O22) Pass: matches the spec and plan.

2. **The spec and plan disagree on where the code goes and what the routes are.** The plan puts the code in `books/`, with routes under `/api/books/profit-and-loss`. It is right to, since the books branch's layout test lets other areas import only `books/post`. The spec wasn't corrected (the plan's step 2):
   - `docs/specs/architecture.md:177` and `:257` show `profitloss/` folders, and the "Profit and loss is a later area" rule below them says the same.
   - `docs/specs/backend.md:371-372` gives the routes as `/profit-and-loss`.
   - `docs/specs/frontend.md:136` says the page lives in `profitloss/`.
   - `docs/specs/testing.md:165` puts its tests in `frontend/src/profitloss/`.
   - `docs/specs/frontend.md:138` still says the categories are in `bills/categories.tsx`, while `architecture.md` now lists them in `components/`.

   Pass: described by the spec.

3. **The spec depends on a file this branch doesn't have.** `docs/specs/profit-and-loss.md` links to `books.md` for the page, its address and its source figures (J5, J6, J12, J15, J16). `docs/specs/books.md` isn't here, so the links are broken and `docs/spec.md` doesn't index it. The intent records this as expected until the books are merged, so the merge has to happen before this branch reaches `main`. (O1, O2) Pass: described by the spec.

4. **The plan leaves a test out of "Files that change".** Moving `StackSegment` to `components/charts/` breaks the import at `frontend/src/bills/charts/MoneySection.test.tsx:9` on the books branch. The plan mentions it only generally ("unchanged but for imports"), and `AGENTS.md` says to list each such test under Files that change. `docs/changes/profit-and-loss/plan.md:46-55`. Pass: matches the spec and plan.

### Nits

1. **Some spec claims have no planned test.** The Proof section has none for figures being read again when the day changes or after a save in the app (O4). It has none for an entry showing a record's current name after a rename (O18). The end-to-end "bill added through the API" case covers neither clearly. `plan.md:91-120`.
2. **Nothing checks the one-second rule.** The intent says every unit test, old and new, runs in under a second. The plan only notes slow tests at the start (step 1) and lists the risk, with no check at the end. `plan.md:69`, `:88`.
3. **The Words row is incomplete.** It leaves out "so far", the empty-chart message and "No entries for ..." from O6 and O20. `docs/specs/visual-design.md`, the "Profit and loss page" row.

### Checked

- **Bugs:** there is no code, so nothing to trace. The plan's statement about the books' layout rule matches `test_layout.py` on the books branch.
- **Security:** the diff is documents only, and I found no secrets or personal data.
- **Matches the spec and plan.md:** nothing is built (1), and the plan misses a test file (4, nits 1 and 2).
- **Described by the spec:** there is no undescribed code. The area files contradict the plan (2) and point to a missing file (3).
- **Follows STANDARDS.md:** there is no code to check, and I skipped style as asked.
