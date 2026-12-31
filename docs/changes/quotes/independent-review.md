# Independent review: `quotes`

Reviewed on 2026-12-30 against `main` (`b75fb5f`), through branch HEAD `a3ce7c8`. The working tree was clean at the start. Applied the bug, async-save, security, spec and plan passes in `docs/REVIEW.md`. Style is excluded.

## Important

### 1. A delayed line error can be shown under a different line

**Location:** `frontend/src/quotes/QuoteForm.tsx:165-175`, with the archived-product response in `backend/accountable/quotes/router.py:211-212`.

The backend names a line error by its index in the submitted request. `showQuoteSaveError` applies that index to the form's current lines after the request returns. The form remains editable while a save is pending, so its lines can move in the meantime.

For example, make a new draft with two product lines and save. If another teammate archives the first product before the backend checks the request, the API returns a `lines.0.product_id` error. Remove the first line while that response is pending. The remaining product is now at index 0, and the response puts the archived-product error under that valid line. This breaks the line-specific feedback required by F2 and QT15 and can mislead someone into removing or changing the wrong line.

Map returned line errors to the submitted line identity and then to that line's current position. If that line was removed, report the error without attaching it to another line.

### 2. Two required delayed-save cases have no end-to-end coverage

**Location:** `docs/REVIEW.md:10` and `e2e/quotes.spec.ts:384-489`.

The review checklist requires end-to-end tests to hold replies back for the save/read race cases. `holdBack` is used for typing during the first save and for typing a value back while a PATCH is pending. The suite does not hold a save response while a teammate's change lands, and does not hold a save response before making the follow-up quote read fail. The existing “last save wins” end-to-end case makes the teammate's PATCH before the page's PATCH, with no response held. The unit test for a failed read uses an immediate mock response, so neither case exercises the required delayed browser/network ordering.

Add end-to-end cases that hold the page's save response while the second actor or failing follow-up read is introduced, then assert the rendered form and saved record. These cases are explicitly required by `docs/REVIEW.md`.

## Validation and scope

This was a static review; no tests were run. Only this review report was added. No style findings are included.
