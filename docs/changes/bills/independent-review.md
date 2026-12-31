## Review of bills

Reviewed: `bills` against `main` at base commit `b75fb5f338b3cd33315abc05052787923461a6be`, 7 commits, 89 files, no pre-existing uncommitted changes. Left unread: none. Plan: `docs/changes/bills/plan.md`.

### Important

1. **A valid bill near year 9999 can return a 500.** With `bill_date` and an explicit `due_date` of `9999-12-02`, the route evaluates the default `bill_date + 30 days` before the explicit value overrides it, raising `OverflowError`. `backend/accountable/bills/router.py:115`. (BL4, BL15) Pass: Bugs.

### Nits

1. **The amount limit message changes above $1 trillion.** `parsePrice` returns `null` before `readCents` can classify the value as over the $1 billion bill limit, so a well-formed amount or tax gets the syntax message instead. `frontend/src/bills/bills.ts:51`. (BL14)
2. **The empty supplier view's required label isn't asserted.** Its test checks only “No bills match,” not “Bills from one supplier.” `frontend/src/bills/pages/Bills.test.tsx:323`. (BL13)
3. **Add bill from the supplier-only table isn't checked for prefill.** The test for that view never opens Add bill and verifies the supplier selection. `frontend/src/bills/pages/Bills.test.tsx:305`. (BL13)
4. **The Money failure-isolation claim lacks an integration check.** `docs/specs/testing.md:61` says a failed Money read leaves the dashboard's own part alone, but `MoneySection.test.tsx:175` tests the section in isolation and `App.test.tsx:230` tests the inverse failure. No test asserts dashboard content alongside a failed `/bills/summary` read. (BL20)
5. **The timeline's reserved axis space isn't tested.** The timeline tests cover ticks and block heights but don't check that blocks stay clear of the right-side axis figures. `frontend/src/bills/charts/DueTimeline.test.tsx:97`. (BL22)

### Checked

- Bugs: reviewed request-to-handler behavior, validation, UI actions and failure paths; one Important finding above. Tests and app not run, per the review policy.
- Security: reviewed route authorization, record holds, migration security and changed security checks; found nothing.
- Matches the spec and plan: reviewed bills behavior and the change plan; findings above cover the valid-date failure and the noted validation and test gaps.
- Described by the spec: checked changed behavior and affected area specs; found no undescribed behavior.
- Standards: checked the applicable standards; found no non-style violations.
