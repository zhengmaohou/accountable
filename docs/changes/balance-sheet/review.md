## Review of 25c3c59..eb0c812 (balance sheet)

Run on 2027-01-01, after the change was merged. It's the first review of the built code, and replaces the one from before the build, which had only the design to read. The fixes are on the branch `balance-sheet-review`.

Reviewed: `git diff 25c3c59..eb0c812`, 42 files. Plan: `docs/changes/balance-sheet/plan.md`. The reviewer ran no tests. Not read: none.

### Important

1. **A failed read after the day changes removes the sheet and loses the chosen stop.** The query is keyed by the day, and keeps the day before's figures only until the new read ends. When that read failed, the page showed only "Couldn't load this.", closed any open dialog, and opened at today after Try again. (N6, Z9, Z20) **Fixed**, with a test seen to fail first.

### Nits

1. **A failed "Show more" goes unseen.** Its message was at the top of the list, above up to 100 rows, with the button at the bottom. (N6, Z16) **Fixed**, with a test seen to fail first: it now says "Couldn't load more." beside the button, as timelines do.
2. **No test for reading again after a save.** (Z9) **Fixed:** there is one now. The page already did this right.
3. **The rule for which entries count toward an account was written twice** in `accounting/router.py`. **Fixed:** `_counts_toward` has it.
4. **Two areas use the ids Z1 onwards**, this one and profit and loss, which also plans an `accounting/EntriesDialog.tsx` that now exists. **Fixed:** profit and loss's rules are O1 to O22 now, and its plan calls its dialog `ProfitEntries.tsx`. Nothing of it is built, so only docs named them.

### From the review of these fixes

The review agent on pull request 19 found two more nits, both **fixed**, each with a test seen to fail first:

1. **An open entries dialog lost its list when a new day's read failed.** (N6)
2. **After such a failure, the slider still called yesterday "Today".** (Z7)

The first had the same cause as the Important finding, and so did two more places that nobody had reported: the cash flow's chart, and an invoice's page, where it wiped a draft being typed. All now read through `lib/useDaily.ts`.

### Checked

- **Bugs:** the 12 stops, the Cash rule, paging and ordering, the words for every kind of entry and event, the bar heights, the slider's held date and the dialog's paging.
- **Security:** the new route and its parameters only read, and are bounded. No secrets or personal data in the changed files.
- **Matches the spec and plan:** Z1 to Z21 and the plan's files and proofs are there, allowing for the move onto `main`'s books.
- **Described by the spec:** the new code, files and tests are in the area files, the file tree and the index.
- **Follows STANDARDS.md:** apart from nit 3.
