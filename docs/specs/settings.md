# Spec: Company settings

Part of the [spec](../spec.md), which has the summary, the terms, the quality rules and the index of every area file.

## Company settings

- **B1.** The company settings are one set of details for the whole team, kept in the database: the company name, address, email and phone, a tax label and rate, the payment terms in days, the prefixes for quote and invoice numbers, and how the company's quotes and invoices look, which is a design, an accent color and a logo (B18). They also hold the opening balance the cash flow starts from (B22), which nothing else uses. Quotes use the company's details and the look on their PDFs, the tax on their totals and the quote prefix in their numbers, and each quote keeps the details and the tax as they were when it was sent, so a later save here never changes what a quote a customer has says ([QT13](quotes.md#amounts-and-tax), [QT26](quotes.md#the-pdf)). Invoices use all of them but the quote prefix and the opening balance, and an issued invoice keeps what it took as well ([Invoices](invoices.md#invoices)). Bills don't use them: a bill's tax is typed from the bill, and its due date starts a fixed 30 days after its bill date, since the payment terms here are for what customers owe us ([BL4, BL5](bills.md#bills)).
- **B2.** Company settings, in the menu under your initials ([N7](shell.md#app-shell)), opens the Company settings page at `/settings`. Like a section, it has its own address (N2) and keeps the top bar, but it isn't one of the top bar's sections, so no section is marked as current while it's open.
- **B3.** Anyone who can sign in can see and change the settings, and everyone sees the same ones. A teammate's save shows when the window is used again or the page is refreshed, as with records. If two people save at once, the last save wins.

### Fields and rules

- **B4.** Every save needs the company name, the tax rate, the payment terms, both prefixes, a design and an accent color. The address, email, phone, tax label, logo and opening balance can be blank. Spaces at the ends of a field are dropped, and an optional field left blank is saved blank.

| Field | Rule | Message beside the field |
|---|---|---|
| Company name | Required | Enter the company name |
| Address | Optional. One box of free text, over as many lines as it needs | |
| Email | Optional. Must look like an email address, as in [F6](records.md#adding-and-editing) | Enter a valid email address |
| Phone | Optional. Free text | |
| Tax label | Optional. Free text, such as Sales tax or VAT | |
| Tax rate | Required. A percentage from 0 to 100, with at most three decimal places, such as 8.875 | Blank, not a number or out of range: Enter a rate from 0 to 100%. More than three decimal places: Use at most three decimal places |
| Payment terms | Required. A whole number of days from 0 to 365 | Enter a whole number of days from 0 to 365 |
| Quote prefix | Required. 1 to 10 characters, using only the letters A to Z in either case, digits and hyphens | Blank: Enter a prefix, such as QT-. Too long, or another character: Use up to 10 letters, digits and hyphens |
| Invoice prefix | As the quote prefix, and it can't clash with it (B6) | Blank: Enter a prefix, such as INV-. Too long, or another character: as the quote prefix. A clash: Clashes with the quote prefix. Neither can start with the other, ignoring capitals |
| Design | Required. Classic, Modern or Minimal ([IN21](invoices.md#the-paper)) | |
| Accent color | Required. `#` and six hex digits, such as `#3B4CCA`, dark enough to read on white (B19) | Not a color: Enter a color such as #3B4CCA. Too light: Choose a darker color. This one would be hard to read on white |
| Logo | Optional. A PNG or JPEG of up to 1 MB and 2,000 pixels a side (B20) | Not a PNG or JPEG: Choose a PNG or JPEG image. Too big: Keep the logo to 1 MB or less. Too many pixels: Keep the logo to 2,000 pixels on each side or less |
| Opening balance | Optional. Dollars and cents, typed as a price is ([G4](products.md#the-price-list)), with a minus sign before it for a balance below zero, from -$1 billion to $1 billion | Unreadable: Enter an amount in dollars and cents, such as 49.50. Past the limit: Keep the opening balance between -$1 billion and $1 billion. Blank with a date: Enter the opening balance |
| Balance date | Required with an opening balance, and blank without one. Today or earlier | Blank with a balance: Enter the date of the opening balance. Later than today: The balance date can't be in the future |

- **B5.** The backend checks every value, whatever sends it, and refuses a save with any bad value, with a message for each bad field: beside the field on the page (F2), and in the API's 422 reply ([API](backend.md#api)). The page checks the same rules before it sends anything, so most mistakes show without a trip to the backend. The checks apply to the settings as they'd be after the save, so a save that leaves out the company name is refused while none has been saved, and a prefix is checked against the other one as it will be saved.
- **B6.** The quote and invoice prefixes can't be the same, ignoring capitals, and neither can start with the other, so a quote's number and an invoice's can never be the same, whatever follows the prefix. So QT- and INV- are fine, and INV- and inv-, or Q and QT-, are refused. The message is beside the invoice prefix, and a change to either one checks it again (F2). Prefixes are kept exactly as typed, capitals included.
- **B7.** The tax rate is checked from the digits as typed, and never passes through a binary fraction, so 8.875 stays exactly 8.875 on the page, in the API and in the database. Trailing zeros don't count as decimal places, so 8.8750 is accepted as 8.875, and a point with digits on one side only, such as .5 or 5., is a number too. Once saved, it shows without trailing zeros, so a rate typed as 8.50 shows as 8.5. A rate sent to the API as a JSON number is checked from every digit sent too, so 8.8750000000000001 is refused, not rounded to 8.875.

### Saving

- **B8.** Save settings saves the whole form, the Documents panel's choices included (B18). It saves once, however quickly it's pressed, and shows "Settings saved." Anything typed while the save is on its way stays in its box, still to be saved, and the other boxes show what was saved. If the save fails, the page keeps what was typed and says so, as forms do (F10). A save that changes nothing, such as pressing Save settings with nothing changed, doesn't count as a change (U10), so who last changed the settings stays as it was.
- **B9.** The page shows who last changed the settings and when, such as "Last changed by Dana Whitfield on Oct 30, 2026", with the name following U8. The backend takes the person from the token of whoever saves, never from the request (U7). Settings nobody has saved yet, or since the clearing steps reset them (B13), show no such line.
- **B10.** While someone is typing on the page, a teammate's newer save doesn't overwrite what they've typed. The form takes the newer values only if nothing has been typed since it was filled or last saved, and otherwise the next save wins over the teammate's (B3). Leaving the page, or a session ending (U6), drops anything not yet saved, as closing a form's dialog does.
- **B11.** If the settings can't be read, the page says "Couldn't load this." and offers Try again, as in N6, and shows no form, so blank boxes can never be saved over the real settings. If a later read fails with the form already showing, the form stays, with "Couldn't refresh this, so it may be out of date."

### Starting values

- **B12.** A new database starts with the settings of a made-up company that sells the kind of work in the sample deals, put down to Dana Whitfield as who last changed them, on the day of seeding (M7). Its email uses `.example` and its phone number is in the 555-0100 to 555-0199 range kept for fiction, so nothing points at a real company (M5). `npm run seed` puts these settings back, and `npm run empty` leaves the settings as they are, because they're the business's details, not records (C4). Both only ever touch the local copy, where a made-up company does no harm.

| Field | Sample company |
|---|---|
| Company name | Plainsong Systems |
| Address | 48 Orchard Row, Suite 210, then Brooklyn, NY 11201 on a second line |
| Email | `accounts@plainsong.example` |
| Phone | (718) 555-0142 |
| Tax label and rate | Sales tax, 8.875% |
| Payment terms | 30 days |
| Prefixes | QT- and INV- |
| Design | Modern |
| Accent color | `#3B4CCA`, an indigo, at 6.83:1 on white |
| Logo | A made-up mark beside the company's name, a PNG kept with the sample data |
| Opening balance | $45,000.00, dated the first day of the first of the 12 months that end with the day of seeding ([CF18](cash-flow.md#sample-data)) |

- **B13.** A database that already existed before the company settings came in, such as the team's Supabase database or an existing `data/accountable.db`, doesn't get the made-up company, because its name could end up on the team's real invoices. It starts with the defaults: the company name, address, email and phone blank, Sales tax as the label at a rate of 0%, payment terms of 30 days, QT- and INV- as the prefixes, the Classic design, Midnight `#073B4C` as the accent color, no logo and no opening balance. No one shows as having changed them (B9). The design, the accent color and the logo came in with invoices, and a database from before them gets those three at the same defaults, with its other settings left as they were. The opening balance came in with cash flow, and a database from before it has none, so its Cash flow panel asks for one (CF6). Clearing the sample data in Supabase (C11) puts every setting back to these defaults, with no one recorded, so a made-up company, its logo and its opening balance never stay on the team's real app.
- **B14.** Until someone saves a company name, the page says "No company name yet. Enter one below." Every save needs the name (B4), so once one is saved, only the clearing steps in C11 can take it away again.

### For quotes and invoices

These are what quotes and invoices share, built in `company/` so both use the same. Quotes use them, and invoices use all three ([IN8](invoices.md#a-draft), [IN9](invoices.md#a-draft), [IN12](invoices.md#issuing)).

- **B15.** Each quote and each invoice takes a number, a quote when it's first saved (QT5): its prefix as the settings have it at that moment, then the next in that kind's own count, with at least four figures, such as QT-0001, then QT-0002, and QT-10000 after QT-9999. Quotes and invoices are counted apart, so the first of each is 0001. A number is taken inside the save of its document, under the write lock, so two documents saved at the same moment never get the same number, and a save that fails gives its number back, so none is skipped. An invoice takes its number in the save that issues it, never as a draft. Changing a prefix changes the next number's start but not its count. `npm run seed` and `npm run empty` start each count again at 1 (C4), and so do the clearing steps for the shared app (C11).
- **B16.** A line's amount is its quantity times its unit price, in whole cents. The subtotal adds up the lines. The tax is worked out once, on the subtotal, never line by line, at the tax rate, to the nearest cent, with halves rounding up, and the total is the subtotal plus the tax. Both sides work it out in whole numbers, the backend for what it saves, never from totals the browser sends, and the browser for what a page shows before it saves. The browser multiplies the subtotal by the rate through BigInt, because past a subtotal of about $900 million the product is too big for a JavaScript number to hold exactly, and the tax could come out a cent wrong. Both run the cases in `shared/totals-cases.json`.
- **B17.** A quantity is a whole number from 1 to 1,000,000. A fraction, text, `true` or anything outside that is refused, with "Enter a whole number from 1 to 1,000,000". Typed, it can have commas in threes, such as 1,000. A subtotal is at most $1 trillion, the most a deal is worth, with "Keep the subtotal to $1 trillion or less" past it, so an accepted quote's value always fits its deal, and every amount, tax at 100% included, is a whole number of cents the browser holds exactly.

### Documents

- **B18.** The Documents panel sets how the company's quotes and invoices look: one of three designs, an accent color and a logo. Each invoice's paper is drawn in the look saved at that moment, in its preview and its PDF, so a new look restyles every invoice, issued ones included, while what an issued invoice says never changes ([IN13](invoices.md#issuing), [IN21](invoices.md#the-paper)). Each quote's PDF is drawn in it the same way, sent ones included, though not the preview on the quote's page ([QT27](quotes.md#the-pdf)). The look is part of the form: nothing changes until Save settings (B8), and leaving the page drops a choice not yet saved (B10).
- **B19.** The accent color is `#` and six hex digits, in either case, and it's saved in capitals. It has to stand at least 4.5:1 against white, the usual minimum for small text, worked out as the Web Content Accessibility Guidelines do, because the designs set text in it on white paper and white text on it. So Midnight `#073B4C`, at 12.08:1, and `#3B4CCA`, at 6.83:1, are accepted, and Sea Green `#06D6A0`, at 1.89:1, and Cerulean `#118AB2`, at 3.96:1, are refused. The page refuses a color that's too light as soon as it's chosen, and the backend refuses it whatever sends it (B5). Both sides run the same cases, in `shared/settings-cases.json`.
- **B20.** The logo is a PNG or a JPEG of up to 1 MB, which is 1,048,576 bytes, and up to 2,000 pixels on each side. It's kept in the database with the settings, because Render's disk doesn't keep files ([Free plan limits](deploy.md#free-plan-limits)). The backend checks that the file really is a PNG or a JPEG by reading it as a picture, whatever its name says and whatever type the browser gives it, and refuses anything else. So a text file renamed `logo.png` is refused, and so is an SVG, which can carry scripts. The pixel limit keeps a small file from unpacking into a huge picture. The file is kept as it was uploaded, with two exceptions, each saved as one plain picture: a photo that its EXIF data says is shown turned is saved upright, and a JPEG that holds several pictures, as many cameras and phones write, is saved as its first one. A picture whose EXIF data can't be read is kept as it is, since data like that says nothing about how it's shown. A browser shows such a file one way and a PDF draws it another, so this is what keeps the logo the same on every page and every PDF (IN20). The page checks the file's size and type first, so most mistakes show without a trip to the backend. Choosing a file shows it in the preview at once, and it's saved with the rest by Save settings. Until then the saved logo stays as it was. Remove logo takes it away, also once saved. A logo of any shape is fitted inside the design's logo box, never stretched or cropped.
- **B21.** Beside the choices, the panel shows a preview of a sample invoice ([IN33](invoices.md#on-other-pages)) that follows each choice as it's made: the design, the accent color and the logo. A color that's refused leaves the preview as it was. The rest of the sample, the company's details and its tax, are the saved ones, so a change to those shows in it after Save settings.

### Cash

- **B22.** The opening balance is the cash the business had at the start of a day, and the balance date is that day. Together they're where the cash balance on the dashboard starts from ([CF5](cash-flow.md#what-happened)). They're entered once, and can be changed at any time: the whole balance line is worked out from them again. They go together, so a save with one and not the other is refused, with the message beside the blank one, and clearing both takes the balance line away (CF6). A change to either checks the other's message again (F2). $0.00 is an opening balance, and blank is none. The backend keeps the balance as whole cents, and refuses a fraction of a cent rather than round it, as it does a price (G3).

## Screens

### Company settings page

The page title, "Company settings", sits at the top left, with the line from B9 under it in muted ink, in the style of the record pages' lines (R6). Below come two columns of panels on the page background, each half the width:

- **Left:** a Company panel with Company name, Address, Email and Phone. The address box is four lines tall, and grows as more lines are typed. Under it, a Cash panel with Opening balance and Balance date side by side, in the room the taller right column leaves. Opening balance has its $ at its start, as other boxes for money have, and a hint in muted ink under the two says "The cash in your bank at the start of that day."
- **Right:** a Tax panel with Tax label and Tax rate, then a Quotes and invoices panel with Payment terms, Quote prefix and Invoice prefix.

Below both columns, a Documents panel runs the full width, in two parts:

- **Left, about a third:** Design, as three choices to pick one of, each with its name and a line saying what it looks like, the chosen one marked with a ring and a check mark in ink, which stand out on a panel in both modes. Then Accent color, as the browser's own color box beside a short text box holding the hex code in JetBrains Mono, so a color can be picked or typed. Then Logo: the logo as it stands, on a white tile, with Choose file and Remove logo, and a hint in muted ink, "PNG or JPEG, up to 1 MB." With no logo the tile says "No logo".
- **Right:** the sample invoice's preview (B21), on the page background with a soft shadow, as an invoice's paper shows on its own page ([Invoice page](invoices.md#invoice-page)).

Each panel has its name as a section heading. Fields have their label above them, inputs in the page color, and errors beside the field in Raspberry text, as in the record forms. The tax rate box has % after it and the payment terms box has days after it, in muted ink. Those two boxes are short, so the unit sits beside the number. Under each prefix, a hint in muted ink says "Up to 10 letters, digits and hyphens." While no company name is saved, B14's message sits in the Company panel under its heading, in ink, after lucide-react's Info icon in Cerulean. It has no box behind it, so it can't be taken for a box to type in.

Save settings sits below the panels at the left, in Sea Green with Midnight text, as main buttons are. Enter in a one-line box saves, and in the address box it starts a new line. At 1280 by 720, the Company, Cash, Tax and Quotes and invoices panels fit without scrolling, and the page scrolls to Documents and the button.

There's no dialog on this page, and no Cancel: leaving the page is how to drop a change (B10).
