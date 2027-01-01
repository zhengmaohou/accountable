## Review of branch `journal`

Reviewed: the working tree against `main` (merge base f739f88), 3 commits, 13 files, none uncommitted or untracked. Plan: `docs/changes/journal/plan.md`. The change is documents only, with no code or tests. I checked it against the books code and spec on `origin/week2day4-books`.

Not read: None.

### Important

1. **The journal isn't built, so this can't merge yet.** The 13 files are the intent, the plan and spec edits. `backend/accountable/books/`, `frontend/src/books/` and `docs/specs/books.md` aren't on this branch, and there's no migration 0012 or 0013.
   - Merged now, the spec would say Accountable "shows its books" when it has none, and its links to `books.md` would be broken.
   - This is expected if the review is of the design and plan only: `intent.md` says Build must wait until the books are in `main`.
   - `/home/runner/work/accountable/accountable/docs/spec.md:13`, `/home/runner/work/accountable/accountable/docs/specs/journal.md:7`. (X1 to X16) Pass: matches the spec and plan.

2. **Renaming a supplier would also rename its deleted bills' entries.**
   - The spec says a deleted bill's entries keep the number and supplier it had when it was deleted.
   - But `book_documents` rows stay after a delete and keep `organization_id`, and "a rename of its supplier" updates the party. The planned `rename_supplier(conn, organization_id, name, now)` is given nothing that tells a deleted bill's row from a live one, and neither document says the delete blanks `organization_id`.
   - Steps: add a bill from Acme, delete it, then rename Acme to Apex. The old entries would now read "Apex".
   - The planned tests cover a rename and a delete, but not a rename after a delete.
   - `/home/runner/work/accountable/accountable/docs/specs/journal.md:26`, `/home/runner/work/accountable/accountable/docs/specs/backend.md:239`, `/home/runner/work/accountable/accountable/docs/changes/journal/plan.md:12`. (X4) Pass: bugs.

3. **Paging by offset can show a row twice in the shared app.**
   - X15 says "Nothing loads twice or is skipped". The plan relies on every save reloading the pages already read, and on rows being keyed by id.
   - A save reloads only the reads of the person who made it. Keying rows by id doesn't remove duplicates.
   - Steps: you load the first 50 entries, a teammate records a payment dated today, then you scroll. Offset 50 now returns the entry that was 50th, so it shows twice with a repeated React key, which logs a console error (Q2). The teammate's entry is missing.
   - A back-dated entry shifts later pages the same way, and so do ledger pages and the panel's 500-at-a-time loop.
   - The design needs a stable cursor or a way to spot that the total changed and reload, plus a test that posts between two pages.
   - `/home/runner/work/accountable/accountable/docs/changes/journal/plan.md:81`, `/home/runner/work/accountable/accountable/docs/specs/journal.md:54`. (X15, Q2) Pass: bugs.

4. **`testing.md` names the wrong table.** It says the migration adds `journal_documents`. Everywhere else it's `book_documents`, and the plan says the name must not start with `journal_`, because the books' test forbids updating or deleting those rows. Someone building from this line would break that test. `/home/runner/work/accountable/accountable/docs/specs/testing.md:77`. Pass: described by the spec.

### Nits

1. **Panel order isn't pinned down in the plan.** X6 wants the order posted, but `GET /books/entries` sorts by date, then id. Reversing that list is wrong when a bill's date moves earlier: the new entry would come before the one it replaces. The panel should sort by id, with a test for this case. `/home/runner/work/accountable/accountable/docs/changes/journal/plan.md:29`.
2. **Some refusals are only in the plan.** The 100-character limit on `q`, and what the ledger returns for a missing or unknown account, aren't in `backend.md`'s API text. `/home/runner/work/accountable/accountable/docs/specs/backend.md:389`.

### Checked

- **Bugs:** checked the planned design against the books' router, accounts and layout rules; found findings 2 and 3 and nit 1. The planned imports of `books/post` are allowed, and the account keys in the spec exist.
- **Security:** no code or secrets in the change. The plan turns on row-level security for the new table, and the existing security spec already requires it for every table. Nothing found.
- **Matches the spec and plan:** nothing is built (finding 1), so no behaviour or tests could be checked.
- **Described by the spec:** there's no code to check. Found finding 4 and nit 2. `journal.md` is in the index, and `books.md` is due to arrive with the books.
- **STANDARDS.md:** there's no code to check, and style was skipped as asked. Nothing found.
