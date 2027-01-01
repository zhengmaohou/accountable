# UI check

ui-check's last report, followed by what was done about it.

## UI check of http://localhost:5173

Checked: `/quotes/41`, `/quotes/42`, `/quotes/43`, `/quotes/4`, `/quotes/40`, `/quotes/39`, `/invoices/34`, `/invoices/33`, `/invoices/22` and `/invoices/30` at 1440 by 900 in light and dark. Also `/quotes/43`, `/quotes/4`, `/invoices/34` and `/invoices/22` at 1280 by 900 in light and dark, and at 1280 by 720 in light. I was already signed in as Alex Rivera. I did not press Create invoice or save anything, and I left the app in Light mode.

Both earlier findings are fixed, confirmed by measurement:

- **Tax note width:** it spans the page, at x=20 and 1400px wide at 1440, and 1240px wide at 1280, on `/invoices/34` and `/invoices/33`.
- **Numbers in the links:** "From quote QT-..." and "Invoice INV-0022" are in JetBrains Mono. "Draft invoice" has no number.

Links clicked, all reaching the right page:

- "Open invoice" and "Draft invoice" on `/quotes/43` go to `/invoices/34`.
- "Open invoice" and "Invoice INV-0022" on `/quotes/4` go to `/invoices/22`.
- "From quote" on `/invoices/34`, `/33`, `/22` and `/30` goes to quotes 43, 14, 4 and 9.

The two quote-page invoice links and the "From quote" link on `/invoices/34` that I tabbed to (including "Open invoice") show a 2px Cerulean focus ring. There were no console errors or warnings and no requests outside localhost.

Screenshots, all in `.playwright-mcp/`:

- **1440, light and dark:** `quotes-{41,42,43,4,40,39}-{light,dark}-1440.png` and `invoices-{34,33,22,30}-{light,dark}-1440.png`
- **1280 by 900, light and dark:** `quotes-{43,4}-{light,dark}-1280.png` and `invoices-{34,22}-{light,dark}-1280.png`
- **1280 by 720, light:** `quotes-{43,4}-light-1280x720.png` and `invoices-{34,22}-light-1280x720.png`

### Broken

None.

### Off-brand

1. **Draft invoice page, both modes: the quote number in the tax note is not in JetBrains Mono. Caused by this change.** In "The tax rate has changed since QT-0043. The quote used 8.875% and this invoice uses 9%.", the whole sentence is Instrument Sans, including "QT-0043" and both rates. The "From quote QT-0043" line just above shows the same number in Mono. The brand skill sets numbers and identifiers in JetBrains Mono, and `visual-design.md` says "Numbers are always in JetBrains Mono". The rates matter less, since the "Sales tax (9%)" labels are also in Sans. Screenshot: `.playwright-mcp/invoices-34-light-1440.png`. Confirmed with computed styles.
2. **Draft invoice page, both modes: Quantity and Unit price are typed in Instrument Sans. Looks like it was there before.** The Lines cards show "3" and "3600.00" in Sans, while the same boxes on a draft quote (`/quotes/39`) use JetBrains Mono. This breaks the same font rule. Screenshot: `.playwright-mcp/invoices-34-light-1440.png`. The font is confirmed with computed styles. That it predates this change is my judgement, as I did not compare with `main`.

### Nits

1. **`/quotes/42`, both modes: "An invoice can be created once the deal is won." sits below the "Added by" and "Last changed by" lines. Caused by this change.** `quotes.md` says those lines are at the foot of the details panel. The note would sit better above them.
2. **Invoice page, both modes: the title "INV-0022" is in Instrument Sans, while a quote's number title is in JetBrains Mono. Looks like it was there before.** The spec's type table names only the quote number, but the brand skill puts identifiers in Mono.

### Looked right

- `/quotes/41`: Create invoice is the Sea Green main button, and there is no invoice link.
- `/quotes/42`: there is no invoice button, and the details panel explains why (placement in nit 1).
- `/quotes/43`: Open invoice is the main button, and "Draft invoice" sits under the deal name.
- `/quotes/4`: Open invoice is the main button, and "Invoice INV-0022" sits under the deal name.
- `/quotes/40` and `/quotes/39`: nothing about invoices.
- `/invoices/34` and `/invoices/33`: "From quote" is under the title, and the tax note is in its own panel in both modes.
- `/invoices/22` and `/invoices/30`: "From quote" is under the title, with no tax note. The Paid and Issued states, details and payments panels display properly.
- At 1280 wide, the four pages have no sideways scroll or overlapping buttons. At 1280 by 720, their titles, buttons and links are visible without scrolling.
- In dark mode, the page and panels use the dark tokens, and the previews stay white as the spec says.

## After this report

Fixed, and looked at again at 1440 by 900 in light by the builder, not by ui-check (`after-invoices-34.png` and `after-quotes-42.png` in `.playwright-mcp/`):

- Off-brand 1: the quote number and both rates in the tax note are in JetBrains Mono.
- Nit 1: the waiting line is above the "Added by" and "Last changed by" lines.

Left as they are, since ui-check judged that they were there before this change: off-brand 2 and nit 2.

## Second run, on January 1, 2027, with the books, the balance sheet and Aged balances merged in

Checked: accepted quotes with no invoice, with a deal that isn't won, and with a draft, an issued and a void invoice, one sent, one declined and one draft quote, and two draft invoices, an issued and a void one, all in light and dark at 1440 by 900. Four of them at 1280 by 720 in light too. Screenshots: `.playwright-mcp/quote-to-invoice-final/`, which git ignores.

Broken: none. Off-brand: none.

Nit: an invoice's number in its page title is in Instrument Sans, where a quote's is in JetBrains Mono. Left: it was there before this change, as the first run said.

Looked right: the buttons, the links both ways, V32's line and the tax note are as the spec has them, and the draft's Bill to, lines, quantities and prices match its quote's. There were no console errors, and nothing loaded from outside the computer.

Not checked, because ui-check saves nothing: pressing Create invoice, the refusals, a failed read and the note going once issued. The unit and end-to-end tests cover these.
