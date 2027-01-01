# Spec: Visual design

Part of the [spec](../spec.md), which has the summary, the terms, the quality rules and the index of every area file.

## Visual design

The brand skill is the source for all of this, and it takes priority over any general design guidance.

### Color tokens

Every color is a token with a light and a dark value, and every screen uses the tokens. The one thing on screen that isn't made of tokens is an invoice's paper, which is the customer's document and looks the same in both modes ([Invoice paper](#invoice-paper)). Where the spec says a panel, card or backing is in the panel color, it's white in light mode and dark Midnight in dark mode. Ink is Midnight in light mode and Sea Mist in dark mode.

Dark mode keeps the brand skill's page and Sea Mist ink, but not its black panels, because clarity and contrast come first. On black, shadows vanish and a dialog barely shows against a dimmed page. So dark mode is built in three layers that each get a step lighter: the page, then panels and cards, then dialogs, picker lists, chart tooltips and messages. Each layer stands out from the one beneath it, as white panels do on the light page.

| Token | Light | Dark | Use |
|---|---|---|---|
| Page | `#F0F4F5` | `#04232E` | Page background, row hover, inputs including the search box, secondary buttons, percentage pills, the highlighted menu item and search result, a line's card in the invoice form, and the unpaid part of an invoice's balance bar |
| Panel | `#FFFFFF` | `#0B3240` | Panels, cards, the top bar, the sign-in panel, the revenue figure's backing |
| Raised | `#FFFFFF` | `#12404F` | Dialogs, the menu, search results, picker lists, chart tooltips and messages, which float over the rest |
| Ink | `#073B4C` Midnight | `#CDD8DB` Sea Mist | Body text and headings, the revenue line, the deals-won bars, the Won fill |
| Ink on Won | `#CDD8DB` Sea Mist | `#073B4C` Midnight | Text on the Won fill |
| Midnight | `#073B4C` | `#073B4C` | Text on Sea Green, Marigold and Coral, including on the revenue chart's fill |
| Muted ink | `#4A6B76` | `#9AB1B8` | Secondary text |
| Line | `#CDD8DB` Sea Mist | `#45646E` | Link underlines, funnel leader lines, scrollbars, and at half strength the slot where a dragged card will land |
| Grid | `#E4ECEE` | `#1E4350` | Chart grid lines |
| Soft bar | `#839DA5` | `#6C858E` | The current month's bar, halfway between ink and the panel, and the Other category of bills |
| Soft Sea Green | `#83EBD0` | `#098470` | Money expected in, on the cash flow chart, halfway between Sea Green and the panel |
| Soft Marigold | `#FFE0A2` | `#857A43` | Money expected out, on the cash flow chart, halfway between Marigold and the panel |
| Soft Cerulean | `#88C5D9` | `#0E5E79` | The band of likely deals and drafts on the cash flow chart, halfway between Cerulean and the panel |
| Focus ring | `#118AB2` Cerulean | `#4CB3D6` | Focus rings, a lighter Cerulean in dark mode so it shows on every layer |
| Primary | `#06D6A0` Sea Green, Midnight text | Same | Main buttons, including Sign in, current section, and the paid part of an invoice's balance bar, whose figures sit beside it in ink |
| Secondary | `#FFC145` Marigold, Midnight text | Same | The initials circle, on the menu button and the local copy's sign-in screen |
| Sea Green text | `#047A5B` | `#51E2BC` | If Sea Green is ever needed as text |
| Marigold text | `#866522` | `#FFD47D` | If Marigold is ever needed as text |
| Raspberry text | `#D23E62` | `#F591A9` | Error messages beside a field, and how late an overdue invoice is, on its page. Light mode uses the Alert chip's shade |
| Information | `#118AB2` Cerulean, white text | Same | Stage-change entries, charts, and the icon before the Company settings page's ask for a company name |
| Alert | `#EF476F` Raspberry, white text | Same | Delete buttons, charts |
| Small chip, Information | `#107FA4`, white text | Same | Negotiation chips, and a bill's Unpaid chip |
| Small chip, Alert | `#D23E62`, white text | Same | Late, Overdue and Lost chips, the connection message |
| Late tint | `#FDECF1` | `#4B2436` | Late cards |
| Archived chip | `#CDD8DB` Sea Mist, ink text | `#3B5862`, ink text | The Archived chip on products |
| Paper | `#FFFFFF` | `#FFFFFF` | The quote document's sheet, which is a quote's preview |
| Paper ink | `#073B4C` Midnight | `#073B4C` Midnight | Text on the quote document |
| Paper muted ink | `#4A6B76` | `#4A6B76` | Secondary text on the quote document |
| Paper band | `#F0F4F5` | `#F0F4F5` | The band behind the lines' column headings, and the Draft chip, on the quote document |
| Veil | Midnight at 40% | Black at 50% | Behind dialogs |
| Shadow | Midnight, 18% to 24% | Black, 40% to 50% | Dialogs, the menu, search results, picker lists, chart tooltips, messages, the dragged card, an invoice's paper |

Small text meets 4.5:1 in both modes, and anything that isn't text, such as the focus ring, meets 3:1:

| Pair | Light | Dark |
|---|---|---|
| Ink on page, panel, raised | 10.91:1, 12.08:1, 12.08:1 | 11.24:1, 9.35:1, 7.71:1 |
| Muted ink on page, panel, raised | 5.19:1, 5.74:1, 5.74:1 | 7.28:1, 6.06:1, 5.00:1 |
| Ink and muted ink on the late tint | 10.61:1, 5.05:1 | 9.00:1, 5.83:1 |
| Ink on the archived chip | 8.30:1 | 5.24:1 |
| Paper ink and paper muted ink on paper, and paper muted ink on the paper band | 12.08:1, 5.74:1, 5.19:1 | Same |
| Sea Green text on page, panel | 4.81:1, 5.33:1 | 10.08:1, 8.39:1 |
| Marigold text on page, panel | 4.86:1, 5.39:1 | 11.65:1, 9.69:1 |
| Raspberry text on raised, where the forms are | 4.56:1 | 5.08:1 |
| Midnight on Sea Green, Marigold, Coral | 6.40:1, 7.46:1, 5.13:1 | Same |
| Text on the Won fill | 8.30:1 | 8.30:1 |
| Focus ring on page, panel, raised | 3.58:1, 3.96:1, 3.96:1 | 6.79:1, 5.65:1, 4.66:1 |

In dark mode, each layer is 1.2:1 against the one beneath it, a little more than white panels on the light page at 1.11:1. Inputs keep the page color, so in a dialog they sit 1.46:1 darker than the dialog around them. The late tint is about as light as a panel and stands out by its color. The paper tokens are the light mode's page, panel, ink and muted ink under their own names, with the same value in both modes, because the quote document stands for the paper the customer gets, and the PDF's white, ink, muted ink and band are the same values ([Quote document](quotes.md#quote-document)). It's the one thing on screen that dark mode leaves light (L3). Its total sits on Sea Green with Midnight text, as main buttons do. The archived chip is a quiet grey in both modes, so it never reads as a stage or a warning. In dark mode it stands 1.79:1 against a panel and 2.15:1 against a row's hover, because the Line token's dark value would put ink on it at only 4.37:1.

The small chip shades are an agreed exception to the brand, for small chips only. White text on the brand's Cerulean and Raspberry is 3.96:1 and 3.62:1, below the usual 4.5:1 minimum for small text, and these slightly darker shades reach it at 4.57:1 and 4.56:1 and look almost the same. The pipeline band, the funnel, the pipeline's column headers and the delete buttons keep the exact brand colors, so small white text on their Cerulean and Raspberry fills stays at 3.96:1 and 3.62:1. These fills and their text are the same in both modes, so the same figures, and the same exception, hold in dark mode.

### Stage, chip and chart colors

| Stage | Fill | Text on it |
|---|---|---|
| New | Sea Green `#06D6A0` | Midnight |
| Qualified | Marigold `#FFC145` | Midnight |
| Proposal | Coral `#F78C6B` | Midnight |
| Negotiation | Cerulean `#118AB2` | White |
| Won | Midnight `#073B4C`, Sea Mist `#CDD8DB` in dark mode | Sea Mist, Midnight in dark mode |
| Lost | Raspberry `#EF476F` | White |

Six stages share the brand's five colors, keeping the brand's order: Lost takes the fifth color and Won takes the ink. The colors can't carry meaning alone: the chart validator puts Marigold and Coral just under its line for telling colors apart (14.5 against 15), and Sea Green, Marigold and Coral are all below 3:1 on white. So every stage color has the stage's name beside it.

Won is the one stage whose color changes with the mode. Midnight almost disappears on the dark surfaces, at 1.13:1 on a panel, so in dark mode Won turns Sea Mist with Midnight text, following the ink as the revenue line and the deals-won bars do. The other five stages look the same in both modes.

Within a mode, a stage keeps its color everywhere. Negotiation and Lost chips use the small chip shades above, and larger fills, such as the pipeline band, the funnel and the pipeline's column headers, use the colors in this table. Other sets of three follow the brand's trio:

| Set | Sea Green | Marigold | Coral |
|---|---|---|---|
| Contact status | Customer | Qualified | Lead |
| Activity type | Call | Email | Note |

Stage-change entries use Cerulean, which marks them as information.

Quotes, invoices and bills show their status in chips, in these tones, agreed ahead of them so the three areas match. Each tone is already in `Chip.tsx`, so none is new. Bills use Unpaid, Paid and Overdue ([BL8](bills.md#bills)), quotes use Draft, Sent, Accepted, Expired and Declined, and invoices use Draft, Issued, Part paid, Overdue, Paid and Void, for what an invoice shows as ([IN2](invoices.md#invoices)):

| Status | Chip | Used by |
|---|---|---|
| Draft | Quiet: the page color with muted ink, as on a follow-up's Done chip | Quotes, invoices |
| Sent, Issued, Unpaid | Small chip, Information: waiting on someone | Quotes, invoices, bills |
| Part paid | Marigold | Invoices |
| Accepted, Paid | Sea Green | Quotes, invoices, bills |
| Expired, Declined, Overdue | Small chip, Alert, as Late, Overdue and Lost are | Quotes, invoices, bills |
| Void | Archived, which never reads as a warning | Invoices |

As with stages, each chip names its status, so its color never carries the meaning alone.

The six bill categories ([BL6](bills.md#bills)) take the brand's five colors and a quiet grey. A category shows as an 8px round dot in its color before its name in ink, and as its segments on the spending chart:

| Category | Color |
|---|---|
| Software | Sea Green `#06D6A0` |
| Contractors | Marigold `#FFC145` |
| Travel | Raspberry `#EF476F` |
| Office | Cerulean `#118AB2` |
| Marketing | Coral `#F78C6B` |
| Other | The soft bar color: `#839DA5`, and `#6C858E` in dark mode |

Sea Green and Marigold lead, as the brand has them. Coral and Raspberry change places from the brand's order, because the categories stack on the spending chart in the order of their list, and the brand's order would put Marigold against Coral, the pair the chart validator can't pass (14.5 against 15). In this order every pair of neighbors passes it in both modes: 18.4 at the least with full color vision, and 8.6 against 8 for red-green color blindness. Other takes the grey because it's what's left over, and the brand has no sixth color to give it. The grey has a dark value and the other five look the same in both modes. On a dark panel all six are at least 3:1.

As with stages, these colors can't carry meaning alone: Sea Green, Marigold, Coral and the grey are all below 3:1 on a white panel. So a category's name is always beside its color, in the table, on the bill's page, in the chart's legend and in its tooltip. A category is never a filled chip, so Travel's Raspberry dot can't be taken for an Overdue chip, nor Software's Sea Green for Paid.

The cash flow chart's bars take the brand's first two colors, money in Sea Green and money out Marigold, the balance is in ink, and the band of likely deals and drafts is Cerulean. The brand's third color would be Coral, but Coral against Marigold is the pair the chart validator can't pass (14.5 against 15). Sea Green, Marigold and Cerulean pass it for telling colors apart in both modes, whichever two sit together: 22.3 at the least with full color vision, and 9.9 against 8 for red-green color blindness.

Expected money is in the soft tokens, which are too close to each other and to the panel to stand alone: on a white panel they're 1.42:1, 1.28:1 and 1.90:1. So each soft bar has an edge in its full color, the band has a Cerulean line along its top, at 3.96:1 in light mode and 3.43:1 in dark mode, and money in is always the left bar and money out the right. As with the categories, the legend, the tooltip and the table name each one, so its color never carries the meaning alone.

### Type

The fonts are bundled through Fontsource, so nothing loads from outside the app's own address.

| Use | Font | Size and line height | Weight |
|---|---|---|---|
| Page title, and the heading of the dashboard's Money section | Instrument Sans | 28/36 | 600 |
| Section heading | Instrument Sans | 16/24 | 600 |
| Body, table text | Instrument Sans | 14/20 | 400 |
| Label, chip | Instrument Sans | 13/18 | 600 |
| Dashboard summary line | Instrument Serif | 22/30 | 400 |
| Revenue won figure | JetBrains Mono | 52/60 | 500 |
| A quote's, an invoice's or a bill's number in a page title | JetBrains Mono | 28/36 | 500 |
| Other headline figures, column totals, a product's price and a bill's total on their pages, an invoice's balance on its page, the Money section's figures, the figures above the Quotes table | JetBrains Mono | 24/30 | 500 |
| Board totals | JetBrains Mono | 20/26 | 500 |
| Card value | JetBrains Mono | 19/26 | 500 |
| Money, counts, dates in tables | JetBrains Mono | 13/20 | 400 |
| Probability and date on cards | JetBrains Mono | 12/18 | 400 |
| Chart axis | JetBrains Mono | 12/16 | 400 |

Numbers are always in JetBrains Mono, so columns of figures line up. A chip is in Instrument Sans even among them, such as Late beside a close date. The quote document sets its own sizes, in points, in [its screen](quotes.md#quote-document), and an invoice's paper has type of its own ([Invoice paper](#invoice-paper)). On the app's own screens, Instrument Serif appears in one place only: the dashboard's summary line.

### Shapes

- Panels have a 16px radius, cards 10px, inputs and buttons 8px, and chips are fully round.
- Panels are in the panel color on the page background, white in light mode and dark Midnight in dark mode, with no outline and no shadow.
- There are no gradient fills, and no borders on one edge of a panel. There's no line across the top of the page.
- Late cards are marked by the chip and tint, never a colored edge.
- Pipeline columns are headed by a solid block in the stage color, never a colored bar or edge.
- Labels are in sentence case, not capitals. No text runs joined with middle dots, and no arrows added to link text. The marks on an invoice's paper, PAID, OVERDUE and VOID, are the one exception, because they're stamps on a document, not labels on a screen (IN22).
- An invoice's paper isn't a panel. It has square corners and a soft shadow, so it reads as a sheet lying on the page background.

### Charts

- **Line chart:** a 2px line in ink over a solid Sea Green area that runs to the panel's left, right and bottom edges. Won takes the ink, and the fill brings in the brand's primary color without losing the line. The money axis sits inside the panel on the right, and the month labels sit on the fill. The revenue figure sits at the top left on a backing in the panel color, so grid lines don't run through it.
- **Line chart text in dark mode:** Sea Mist can't be read on Sea Green, at 1.30:1, so anything that sits on the fill is Midnight in both modes: the month labels, and each money label below the fill's top at the right-hand edge. Money labels above it are in ink. A label goes by where its middle falls.
- **Line's current month:** the last segment is dashed, so an unfinished month doesn't look like a fall in sales. It ends in a dot in ink, ringed in the panel color.
- **Bar chart:** thin bars in ink with 4px rounded tops. The current month is in the soft bar color, halfway between ink and the panel, labeled "so far".
- **Sales funnel:** stacked segments narrowing from top to bottom, in stage colors, with 2px gaps and softly rounded corners. The top edge of each segment is as wide as the value that reached it, and the last segment tapers a little further so the shape ends in a neat spout. Each stage name sits inside its segment in the stage's text color. Its full value sits to the right in ink, joined by a dotted leader line in the line color. The percentage carried forward sits in a pill in the page color, level with the join between two stages, because it describes the step between them. Built with Recharts' `FunnelChart` and a custom `shape`.
- **Pipeline band:** compact blocks, 76px tall, sized by value with 2px gaps. A small stage keeps a minimum width so its label still fits.
- **Bills due timeline**, Due in the next 30 days: 31 columns, one for each day from today, with a block in ink for each bill in its due date's column, as tall as its total on the money axis, which tops out at a round figure at or above the fullest day. Blocks that stack have 2px between them, and each has softly rounded corners and is never shorter than 6px. The marks along the bottom name every seventh day, the first as Today. The blocks are one color because the chart is about when and how much, and each block's tooltip names its supplier.
- **Spending chart:** thin bars, one for each month, stacked by category in the category colors above, Software at the bottom and Other on top, with 2px in the panel color between segments and 4px rounded tops. Its legend sits under this month's total, each category as its dot and its name in ink. The current month is labeled "so far", just above its bar.
- **How late customers' money is** ([IN30](invoices.md#on-other-pages)): five columns, 72px wide with 4px rounded tops, each as tall as its amount and never shorter than 6px, with an empty one not drawn. They take the brand's five colors in the brand's order: Not yet due in Sea Green, 1 to 30 days in Marigold, 31 to 60 days in Coral, 61 to 90 days in Cerulean and Over 90 days in Raspberry. The columns' names, amounts and counts are under them in ink and muted ink, so the color never carries the meaning alone, and there's no axis or tooltip because every figure is already there.
- **Payments received:** bars like the deals-won chart's: thin bars in ink with 4px rounded tops, the current month in the soft bar color and labeled "so far". It has the spending chart's months, money axis and four grid lines, at the same height, because the two sit side by side.
- **Cash flow:** two thin bars side by side for each month, money in and then money out, with 2px between them and 4px rounded tops. What has happened is in full color. What's expected is in the soft color with a 2px edge in the full one. In the current month, what's expected stacks on what has happened, with 2px of the panel color between. The balance is a 2px line in ink, solid up to today's dot and dashed from it, as the revenue line's last segment is, and the dot is that line's: ink, ringed in the panel color. The line has 2px of the panel color along each side, because in dark mode ink is only 1.30:1 on Sea Green and 1.11:1 on Marigold where it crosses a bar. The band of likely deals and drafts fills the space between the dashed line and its own top, behind the bars and the line.
- **Below zero:** only the cash flow chart can go there. Its money axis starts at $0 unless a balance is lower, and then it goes down in the same round steps, with the line at $0 in the line color so the bars still stand on something.
- **All charts:** one axis per chart, so revenue and deal count are never on the same one. Faint horizontal grid lines only, in the grid color. Direct labels on the current month only, which is usually the highest in the sample data. On the cash flow chart that label is "Today", beside the dot. Text is in ink, never the series color, apart from Midnight text on the bright fills. Each chart has a hover tooltip, on the raised surface.
- **Money on axes:** shortened with the currency, such as `$40k` and `$1.2M`. Under $1,000 it's shown whole, with both digits of any cents, such as `$950` and `$0.50`.

### Invoice paper

An invoice's paper is the business's own document, not one of Accountable's screens ([The paper](invoices.md#the-paper)). It keeps the brand's fonts, so the preview and the PDF can carry the same ones, and takes its one color from the business. A quote's PDF is drawn in the same designs, with this type and these colors, and [The quote's paper](quotes.md#the-quotes-paper) says what's its own.

- **Always light.** The paper is white, with Midnight `#073B4C` for its text, `#4A6B76` for secondary text and Sea Mist `#CDD8DB` for its rules: the brand's light values, in both modes, because white paper is what the customer gets. In dark mode it's the one white thing on the page, on purpose.
- **Its colors come with the layout.** The backend sets every color on the paper when it lays the invoice out, so the preview and the PDF use the same ones. They aren't tokens, and `styles.css` doesn't hold them: only the paper's backing and its shadow follow the theme.
- **The accent color** is the business's, from Settings, and stands at least 4.5:1 against white (B19). Each design uses it for text on white or as a fill under white text, never for anything smaller than the paper's labels.
- **The marks** have fixed colors, so a mark never depends on the accent color. All three stand above 4.5:1 on white:

| Mark | Color | On white |
|---|---|---|
| PAID | `#047A5B`, Sea Green text | 5.33:1 |
| OVERDUE | `#D23E62`, Raspberry text | 4.56:1 |
| VOID | `#4A6B76`, muted ink | 5.74:1 |

- **Type**, in points, because the paper is 8.5 by 11 inches whatever the screen:

| Use | Font | Size |
|---|---|---|
| "Invoice" | Instrument Serif in Classic, Instrument Sans semibold in Modern and Minimal | 28, and 36 in Minimal |
| Company name | Instrument Sans, semibold | 12 |
| Labels and column headings | Instrument Sans, semibold | 8 |
| Addresses, Bill to and descriptions | Instrument Sans | 9.5 |
| Number, dates, quantities and money | JetBrains Mono | 9.5 |
| Balance due | JetBrains Mono, medium | 13 |
| Marks | Instrument Sans, semibold, in spaced capitals | 16 |
| Page foot | Instrument Sans | 8 |

- **On screen,** the paper lies on the page background, never on a panel, where white would vanish on white. It's scaled to fit its place, with its shape kept, and its text stays sharp at any size.

### Motion

The revenue line and its fill draw in once on load. Cards slide apart while one is dragged, and settle into place when dropped. Dialogs fade in quickly. Nothing else moves, and all of it stops under reduced motion. Switching between light and dark mode is instant, with no fade.

### Words

Plain business English, short labels, no exclamation marks.

| Where | Text |
|---|---|
| Buttons | Add deal, Save deal, Delete deal, Log activity, Add product, Save product, Archive, Restore, Add bill, Save bill, Delete bill, Mark paid, Mark unpaid, New quote, Save quote, Mark as sent, Accept, Decline, Copy to new draft, Download PDF, New invoice, Add line, Save draft, Issue invoice, Delete draft, Record payment, Void invoice, Choose file, Remove logo |
| Menu button, for screen readers | Menu for Alex Rivera |
| Menu | Theme. Light. Dark. System. Company settings. Sign out. |
| Sign-in | Sign in. Email. Password. |
| Sign-in failed | That email and password don't match. |
| Sign-in service unreachable | Can't reach the sign-in service. Check your internet connection. |
| Too many sign-in tries | Too many tries. Wait a minute and try again. |
| Session ended | Your session has ended. Sign in again. |
| Local copy's sign-in | This is a local copy with made-up data. Choose who to sign in as. |
| Who added and changed | Added by Alex Rivera on Oct 12, 2026. Last changed by Dana Whitfield on Oct 30, 2026. |
| Company settings page | Company settings. Company. Cash. Opening balance. Balance date. Tax. Quotes and invoices. Documents. Design. Accent color. Logo. Save settings. |
| Opening balance hint | The cash in your bank at the start of that day. |
| Designs | Classic. Modern. Minimal. |
| Logo hint, and no logo | PNG or JPEG, up to 1 MB. No logo. |
| No company name saved | No company name yet. Enter one below. |
| Prefix hint | Up to 10 letters, digits and hyphens. |
| Search, for screen readers | Search organizations, contacts, deals and products |
| No search matches | No organizations, contacts, deals or products match "harbour". |
| Search failed | Couldn't search. Try again. |
| More search results | See all 12 contacts |
| Messages | Deal saved. Deal deleted. Product archived. Product restored. Settings saved. Bill saved. Bill deleted. Bill marked paid. Bill marked unpaid. Quote saved. Quote sent. Quote declined. Copied to QT-0012. Draft saved. Draft deleted. Invoice INV-0042 issued. Invoice voided. Payment recorded. Payment deleted. |
| Quote accepted | Quote accepted. Renewal and upgrade is now Won at $23,988. Close date set to today. Sam Carter is now a customer. |
| Quote dialogs | Mark QT-0004 as sent? It can't be changed after this. To change it later, copy it to a new draft. Accept QT-0004? Decline QT-0004? This can't be undone. |
| Quote refused | QT-0004 has been sent, so it can't be changed. Copy it to make a new draft. This deal is closed, so its quotes can't be sent. This deal already has an accepted quote, QT-0004. Give the deal an organization before sending its quote. Add a line before sending the quote. Add the company's name in Company settings first. |
| Quotes, empty | No quotes yet. Add the first one from an open deal. No expired quotes. Quotes can be added while the deal is open. |
| Errors | Enter a name. Choose an organization. Enter your email. Enter a price in dollars and cents, such as 49.50. Enter a rate from 0 to 100%. Clashes with the quote prefix. Neither can start with the other, ignoring capitals. Choose a supplier. Enter the bill number. The due date can't be before the bill date. Choose a category. The date paid can't be in the future. Choose a won deal. Add at least one line. That's more than the $1,200.00 still owed. Choose a darker color. This one would be hard to read on white. Choose a PNG or JPEG image. Enter the opening balance. Enter the date of the opening balance. The balance date can't be in the future. |
| Invoice statuses | Draft. Issued. Part paid. Overdue. Paid. Void. |
| An invoice's balance | $1,200.00 still owed. $800.00 paid of $2,000.00. 12 days overdue. Paid in full. |
| Issue dialog | Issue this invoice? It gets the next invoice number and can't be changed after. To fix a mistake later, void it and create another. |
| Void dialog | Void INV-0042? It keeps its number and owes nothing. This can't be undone. |
| An issued invoice can't be changed | This invoice has been issued, so it can't be changed. To fix a mistake, void it and create another. |
| Marks on an invoice's paper | PAID. OVERDUE. VOID. |
| Empty Invoices panels | No invoices yet. Invoices can be created once this deal is won. |
| Product name taken | A product with this name already exists. An archived product has this name. Restore it or choose another. |
| Bill number taken | This supplier already has a bill with this number. |
| Bills filter | All. Unpaid. Overdue. Paid. |
| One supplier's bills | Bills from Lumen Stack. Show every supplier. |
| An organization's bills | No bills yet. See all 14 bills. |
| Money section | Money. Customers owe us. We owe suppliers. How late it is. Not yet due. 1 to 30 days. 31 to 60 days. 61 to 90 days. Over 90 days. Due in the next 30 days. Payments received. Spending by category. |
| Money section, beside its figures | $6,480.00 overdue on 5 invoices. 9 unpaid invoices. $2,310.00 overdue on 3 bills. 9 unpaid bills. $9,870.00 on 5 bills. None overdue. No unpaid invoices. No unpaid bills. $9,410.00 in October. September $14,205.50. |
| Cash flow | Cash flow. Balance today. Expected by Jan 31, 2027. $92,300.00 with likely deals and drafts. Show likely deals and drafts. |
| Cash flow's legend | Money in. Money out. Balance. Expected. Likely deals and drafts. |
| Cash flow, with no opening balance | To see your cash balance, enter an opening balance in Company settings. |
| Cash flow, empty | Cash flow will show here once you record a payment or mark a bill paid. |
| What's expected in a month | Expected in December 2026. Expected in the rest of October 2026. Money in. Money out. Likely deals and drafts. Due Nov 20, 2026. Expected Dec 4, 2026. $20,000 at 40%. None expected. Nothing is expected in December 2026. |
| A month's button, for screen readers | See what's expected in December 2026 |
| Empty timeline | No bills due in the next 30 days. |
| Empty spending chart | Spending will show here once you've added a bill. |
| Nothing owed by customers, and no payments | Nothing is owed. Payments will show here once you record some. |
| Empty table | No deals yet. Add the first one. |
| Archived products | Show archived (2). Every product is archived. 2 archived products match. |
| Empty funnel | Deals will show here once you've added some. |
| Empty follow-ups | No follow-ups due. |
| Connection lost, local copy | Can't reach Accountable. Check that it's still running. |
| Connection lost, shared app | Can't reach Accountable. Check your internet connection. |
| Failed read | Couldn't load this. |
| Failed read, with something already showing | Couldn't refresh this, so it may be out of date. |
| Delete dialog | Delete Harbor & Pine? Its 4 contacts and 3 deals will stay, with no organization. This can't be undone. |
| Delete dialog, for a bill | Delete bill LS-20418 from Lumen Stack? It will leave its supplier's page and the dashboard's figures. This can't be undone. |
| An organization with bills | This organization has 3 bills, so it can't be deleted. |

Money always carries its currency, as in `$48,000`. A product's price also carries its cents, as in `$49.50` and `$1,250.00`, and so do a bill's money and every amount on an invoice or a payment, on their own pages and in the Money section, while deal values stay in whole dollars. A balance below zero has its minus sign first, as in `-$1,250.00`. Dates read `Oct 31, 2026`, and times read `Oct 31, 3:20 PM`.

## Design reference

`docs/mockups/4-chosen-design.html` is the reference for the shell, the dashboard and the pipeline, with `4-chosen-design-dashboard.png` and `4-chosen-design-pipeline.png` beside it. It brings together:

- **Mockup 2, Work desk:** the page shell and the dashboard.
- **Mockup 3, Deal wall:** the style of the pipeline board.
- **A top-down sales funnel** in place of Mockup 2's funnel bars, in the style common in sales CRMs.

Organizations, Contacts, Deals, Products, Bills, Quotes, Invoices and the record pages aren't in the mockup, and follow the screens in [records.md](records.md#screens), [products.md](products.md#screens), [bills.md](bills.md#screens), [quotes.md](quotes.md#screens) and [invoices.md](invoices.md#screens) with the same shell, colors and type. Nor is the dashboard's Money section, which comes below the mockup's dashboard and follows [its own screen](dashboard.md#money-section). Nor is the quote document, the preview and the PDF, which [quotes.md](quotes.md#quote-document) sets out, or an invoice's paper, which follows [Invoice paper](#invoice-paper). Nor are the sign-in screen, the search results, the menu and the Company settings page, which follow their own screens in [sign-in.md](sign-in.md#sign-in-screen), [search.md](search.md#search-box-and-results), [shell.md](shell.md#shell) and [settings.md](settings.md#company-settings-page). The mockup's top bar has no Products, Bills, Quotes or Invoices section, search box or menu, and ends with the date. Mockups 1 to 3 stay in `docs/mockups/` as a record of the options, and aren't a reference. The figures in the mockups come from `docs/mockups/shared.js` and are examples. The app's sample data follows M1 to M6.

The mockups show light mode only. Dark mode follows the dark values in [Color tokens](#color-tokens), and `docs/changes/dark-mode/` holds screenshots of the dashboard and the pipeline in both modes, at 1440 by 900 with the sample data.

Where the spec and the mockup disagree, the spec is right.
