# Intent: quote to invoice

## Problem

When a customer accepts a quote, someone has to type its lines again into a new invoice, which is slow and invites mistakes.

## Proposed outcome

An accepted quote has a Create invoice button. It makes a draft invoice on the quote's deal with the quote's lines, quantities, prices and Bill to, and opens it. The quote then links to its invoice, and the invoice links back to the quote.

## Constraints

- Only an accepted quote can make an invoice, and only one. After that the button opens the invoice.
- The invoice is an ordinary draft that can be changed until it's issued.
- The lines keep the quote's prices, even if a product's price has changed since.
- The tax comes from Settings, as on every invoice. If the rate has changed since the quote, the draft says so.
- The sample invoices that match an accepted quote are linked to it.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Invoicing part of a quote, or a deposit.
- One invoice for several quotes.

## Success criteria

1. npm run check passes.
2. The invoice's lines, quantities and prices match the quote's exactly.
3. A second invoice from the same quote is refused, through the page or the API.
4. The quote and the invoice link to each other.

## Decisions

- Bill to comes from the quote's Prepared for, as fixed when it was sent (not the deal as it is now), laid out as V5; text an invoice can't take, such as an emoji, is still copied, and Save draft and Issue invoice refuse it until it's fixed.
- Creating the invoice also needs the deal to be Won, as V2 has it, so an accepted quote whose deal was moved back out of Won can't make one until the deal is Won again, though an invoice already made still opens.
- A voided invoice still counts as the quote's one invoice (bill again with New invoice on the deal, unlinked), while deleting the draft lets the quote make another.
- The draft says the tax rate has changed, showing both rates, whenever the rate in Settings differs from the quote's; a change to the tax label alone says nothing, and an issued invoice drops the note.
- A sample invoice matches an accepted quote when it isn't void and has the same deal and identical lines; no invoices already in a database are linked by guesswork.
- A line for a product archived since the quote is copied anyway, as Copy to new draft does, so the lines still match exactly.
- The invoice keeps the quote's id, number and tax rate, and quotes reach invoices through a top-level `quoted.py` given to `main.py`, because the two areas can't import each other.
- Create invoice asks no confirmation, as New invoice asks none, and a draft can be deleted; a page that's out of date gets the refusal and reads again.
- The draft is issued to the deal's organization at that moment, as V11 has it, even if Bill to names the one the quote was prepared for.
- Where the deal isn't won and there's no invoice, the quote says "An invoice can be created once the deal is won." in place of the button.
