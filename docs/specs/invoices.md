# Spec: Invoices and payments

Part of the [spec](../spec.md), which has the summary, the terms, the quality rules and the index of every area file.

## Invoices

- **IN1.** An invoice bills a customer for a won deal. It has a Bill to, lines picked from the price list ([G1](products.md#the-price-list)), the tax from the company settings ([B1](settings.md#company-settings)) and, once issued, a number, an issue date and a due date. Payments are recorded against it as they arrive. Invoices is the ninth section in the top bar, after Quotes ([N1](shell.md#app-shell)). Anyone who can sign in can do everything here, as everywhere else.
- **IN2.** An invoice is a draft, issued, paid or void, and shows as one of six statuses, each with its own chip ([Stage, chip and chart colors](visual-design.md#stage-chip-and-chart-colors)):

| Shows as | When |
|---|---|
| Draft | Not issued yet |
| Issued | Issued, nothing paid, and due today or later |
| Part paid | Issued, some of it paid, a balance left, and due today or later |
| Overdue | Issued, a balance left, and due before today, whether or not some of it is paid |
| Paid | Its payments add up to its total |
| Void | Voided (IN15) |

An invoice due today isn't overdue, as a deal due today isn't late. The backend works out what each invoice shows as from its own today, each time it's read, and the pages read again when the day changes, so an invoice turns Overdue overnight with nobody touching it.

- **IN3.** An invoice belongs to one deal, chosen when it's created and fixed once the draft is saved. The deal has to be Won at that moment. A won deal can have any number of invoices, so it can be billed in stages and a voided invoice can be replaced, and their amounts are never checked against the deal's value. The deal's own rules don't change: a deal with invoices can still be edited or moved to another stage, and its invoices stay as they are. An invoice's organization is its deal's, as the deal has it today. If the deal moves to another organization, its invoices are listed there, while each issued invoice's Bill to stays as it was issued (IN13).
- **IN4.** An invoice holds its deal ([D4](records.md#deleting)), a draft or a void one included, so a deal with invoices can't be deleted. Its delete dialog says "This deal has 2 invoices, so it can't be deleted." Deleting its drafts frees it. An issued invoice is never deleted, so its deal stays for good. Invoices don't hold their organization: deleting it leaves its deals, and so their invoices, with no organization (D1).
- **IN5.** Each invoice records who added it and who last changed it, following [U10](sign-in.md#people-and-names), and its page shows both as record pages do (R6). Saving a draft, issuing, voiding, and recording or deleting a payment all count as changes to the invoice. Each payment records who recorded it. Every invoice has its own address, such as `/invoices/12`, and a new one starts at `/invoices/new` (N2). An address that couldn't be an invoice, or names one that doesn't exist, shows "This invoice no longer exists" with a link back to Invoices (N4).

## A draft

- **IN6.** New invoice, on the Invoices table and on a won deal's page (IN27), opens the invoice form with nothing saved yet. Its first field is the deal: a searchable picker of the won deals, each with its organization and value. From a deal's page it's already chosen. Choosing a deal fills Bill to with the organization's name on the first line and the main contact's name on the second, leaving out either that's blank, unless something has been typed there already. With no won deals, the picker says "No won deals yet. An invoice is for a won deal."
- **IN7.** Add line opens a searchable picker of the active products, each with its unit price (G3). A name too long for one line runs onto the next and is never cut short. Picking one adds a line with the product's name as its description, its price as the unit price and a quantity of 1, and each of the three can then be changed. The line keeps what it was given: renaming, repricing or archiving the product later changes no line. One product can be on several lines. Archived products aren't offered ([G10](products.md#archiving)), and the API refuses a new line picked from one, though a line already on the draft stays when its product is archived after. Lines stay in the order they were added, and each has Remove.
- **IN8.** The backend checks every rule, whatever sends it, and the form checks the same ones first, with the message beside the field. A change to a line's quantity or price, or a line removed, checks a message about the subtotal again (F2):

| Field | Rule | Message |
|---|---|---|
| Deal | Required, and Won | Choose a won deal |
| Bill to | Required. Free text over up to 8 lines, with 500 characters in all | Blank: Enter who the invoice is for. Too long: Keep Bill to to 8 lines and 500 characters |
| Lines | From 1 to 100 | None: Add at least one line. Too many: Keep an invoice to 100 lines or fewer |
| Description | Required, on one line, up to 200 characters | Blank: Enter a description. Too long, or over more than one line: Keep the description to one line of 200 characters or fewer |
| Quantity | A whole number from 1 to 1,000,000 ([B17](settings.md#for-quotes-and-invoices)) | Enter a whole number from 1 to 1,000,000 |
| Unit price | Dollars and cents from $0.00 up, typed as in G4 | Enter a price in dollars and cents, such as 49.50 |
| Subtotal | More than $0.00, and at most $1 trillion (B17) | Nothing to pay: An invoice needs a total above $0.00. Too much: Keep the subtotal to $1 trillion or less |

- **IN9.** The form shows each line's amount, the subtotal, the tax and the total as they're typed, worked out in the browser by the rules in [B16](settings.md#for-quotes-and-invoices). What's saved, and what the paper shows, are the backend's own sums, worked out from the lines alone: it ignores any amount, subtotal, tax, total or balance a request sends. A draft's tax is at the settings' rate as it is when the draft is read, so changing the rate in Settings changes every draft, and no issued invoice.
- **IN10.** Save draft saves the deal, the Bill to and the lines, once however quickly it's pressed (F10), and shows "Draft saved." The first save gives the draft its address, and the page stays on it. A draft can be opened and changed as often as it needs. Leaving the page drops anything not yet saved, as on the Company settings page (B10). If a save fails, the page keeps what was typed and says so.
- **IN11.** Delete draft asks first, naming the deal, such as "Delete this draft invoice for Annual support? This can't be undone.", then returns to Invoices with "Draft deleted." A draft has no number, so deleting one leaves no gap.

## Issuing

- **IN12.** Issue invoice saves what's typed, then asks first: "Issue this invoice? It gets the next invoice number and can't be changed after. To fix a mistake later, void it and create another." Nobody issues a draft they haven't seen. With nothing typed there's nothing to save, so Issue reads the draft again first, and if a teammate has saved it since, the form shows their version with "This draft has changed since you opened it. Check it, then issue it." and doesn't ask. A draft's form shows a teammate's newer save whenever it's read again, unless something has been typed since it was filled, as the settings' form does (B10). Anything typed while a save is on its way stays in the form, still to be saved (B8): in Bill to, in a line, a line added or removed, or a change typed back to what it was. Issue then doesn't ask, because the draft isn't yet what's on screen. If reading the draft again after a save fails, the form keeps what was saved. A draft left open past midnight keeps what's typed in it while it's read again for the new day, and if that read fails. Issuing gives the invoice:
  - **its number:** the invoice prefix as the settings have it at that moment, then the next in the invoices' own count, such as INV-0042 ([B15](settings.md#for-quotes-and-invoices))
  - **its issue date:** today
  - **its due date:** the issue date plus the payment terms in Settings, so terms of 30 days make an invoice issued on Oct 31 due on Nov 30, and terms of 0 make it due the day it's issued

  It then shows "Invoice INV-0042 issued." A number is only ever taken by issuing, inside the same save, one at a time, so the numbers have no gaps or repeats even when two people issue at the same moment, and a draft never has one. Issuing needs a saved company name (B14). Without one it's refused with "Enter the company name in Company settings before issuing an invoice.", so no invoice goes out nameless.
- **IN13.** An issued invoice keeps, as they were at that moment: the company's name, address, email and phone, the tax label and rate, and its subtotal, tax and total, worked out then and never again. With its Bill to and its lines, that's everything the invoice says, so a later change to Settings, the deal, the organization, the contact or a product changes nothing on it. Only its look follows Settings: the design, accent color and logo are the ones saved when the paper is drawn ([B18](settings.md#documents)), so a new look restyles every invoice, old ones included.
- **IN14.** Only a draft can be changed or deleted. An issued, paid or void invoice has no Edit and no Delete, and the API refuses to change or delete one, with "This invoice has been issued, so it can't be changed. To fix a mistake, void it and create another." Its number never changes, whatever happens to the prefix in Settings later. Payments (IN16) and voiding (IN15) are all that can still happen to it, and neither alters what it says.
- **IN15.** Void invoice is offered on an issued invoice with no payments, whether it shows as Issued or Overdue, and asks first: "Void INV-0042? It keeps its number and owes nothing. This can't be undone." Voiding shows "Invoice voided." A void invoice shows as Void everywhere, counts for nothing on the dashboard, takes no payments, and its paper carries the VOID mark (IN22). An invoice with payments can't be voided: the button isn't offered, and the API refuses with "This invoice has payments, so it can't be voided." Deleting its payments first (IN18) makes it possible. A draft is deleted, not voided.

## Payments

- **IN16.** Record payment, on an issued invoice with a balance, opens a dialog:

| Field | Rule | Starts as | Message |
|---|---|---|---|
| Date | Required, today or earlier | Today | Blank: Enter a date. Later than today: A payment can't be dated in the future |
| Amount | Dollars and cents, typed as in G4, more than $0.00 and no more than the balance | The balance | Unreadable: Enter an amount in dollars and cents, such as 49.50. Zero: Enter an amount above $0.00. Too much: That's more than the $1,200.00 still owed |
| Method | Bank transfer, Card, Check, Cash or Other | Bank transfer | |
| Reference | Optional, up to 200 characters, such as a check number | | |

Saving shows "Payment recorded." The backend checks the amount against the balance inside the save, so two payments recorded at the same moment can't add up to more than is owed. A date in the future is refused because the dashboard would count money that hasn't arrived. A date before the issue date is fine, for money that came in ahead of the invoice.

- **IN17.** An issued invoice's balance is its total less its payments. Its page shows a bar of how much is paid, with the figures beside it, such as "$800.00 paid of $2,000.00" and "$1,200.00 still owed". When the payments reach the total the invoice becomes paid, in the same save as the last payment: the bar is full, and its paper carries the PAID mark. Payments are listed newest first, each with its date, method, reference, amount and who recorded it.
- **IN18.** A payment entered by mistake can be deleted from its row, after asking: "Delete this payment of $500.00? The balance goes back up to $1,700.00. This can't be undone." Deleting shows "Payment deleted." A paid invoice becomes issued again, and shows as Issued, Part paid or Overdue by what's left and its due date. Payments can't be edited: delete one and record it again.

## The paper

- **IN19.** The paper is the invoice as the customer sees it: on screen as the preview, and on file as the PDF. From the top it shows:
  - the company: its logo, then its name, address, email and phone, leaving out any that are blank. With no logo, the name stands in its place. An address of more than eight lines shows its first eight
  - "Invoice", the number, the issue date and the due date
  - Bill to
  - the lines: description, quantity, unit price and amount
  - the subtotal, the tax with its label and rate, such as "Sales tax (8.875%)", the total, what's been paid if anything has, and the balance due

  Money shows with its $ and its cents, and dates as `Oct 31, 2026`. A tax label left blank reads "Tax", and a rate of 0% leaves the tax line out. A void invoice shows no balance due. A draft's paper reads "Draft" where the number goes, with today as its issue date and the due date that follows from it: how it would look if issued today.
- **IN20.** The preview and the PDF are drawn from one layout. The backend places everything on the page, each piece of text, fill and rule and the logo's box, with its position, font, size and color, and the preview and the PDF each draw exactly that. So the two break their lines and pages in the same places and can't drift apart, in any design, with any accent color, with a logo or without. While a draft is edited, the preview beside the form follows what's typed: it asks for the layout once typing pauses for 150ms, a reply to an older request never replaces a newer one, and the last pages stay on screen until the next arrive, as search results do (K3, K8). While what's typed breaks a rule in IN8, the preview keeps the last pages it could draw, and the field shows its message. If the preview can't be read, its place says "Couldn't load the preview." and offers Try again (N6).
- **IN21.** The paper comes in three designs, chosen in Settings with the accent color and the logo ([B18](settings.md#documents)). All three hold the same things in the same order, and each uses the accent color in its own way:

| Design | Look |
|---|---|
| Classic | A letterhead. The logo sits at the top left over the company's details, and "Invoice" at the top right, in Instrument Serif in the accent color, over the number and the dates. The column headings are in the accent color over a thin rule, thin grey rules part the rows, and the balance due is in the accent color. |
| Modern | A band in the accent color runs across the top of the page, edge to edge, with the company's name and "Invoice" on it in white and the logo on a white tile. The column headings sit on a row filled with the accent color, in white, and the balance due sits in a filled accent box, in white. |
| Minimal | No fills and no rules. "Invoice" and the number are set large at the top left, with the logo small at the top right, wide margins, and space rather than lines between the rows. The accent color appears only on the labels and the balance due. |

Text in the accent color on white, and white text on the accent color, are both easy to read, because Settings refuses an accent color that isn't dark enough ([B19](settings.md#documents)).

- **IN22.** A paid, overdue or void invoice carries a mark on its paper, in the preview and the PDF: PAID, OVERDUE or VOID, in capitals inside a rounded outline, tilted a little, level with Bill to at the right of the first page. Each mark has a fixed color of its own, whatever the accent color: deep green for PAID, deep red for OVERDUE and slate for VOID, all dark enough to read on white ([Invoice paper](visual-design.md#invoice-paper)). Each names its status, so the color never carries the meaning alone. Draft, issued and part paid invoices carry no mark. The mark is worked out when the paper is drawn, so a PDF downloaded the day after the due date says OVERDUE, and one downloaded after the last payment says PAID.
- **IN23.** Download PDF, on an issued, paid or void invoice, makes the PDF at that moment and saves it under the invoice's number, such as `INV-0042.pdf`. It's made from the invoice as kept (IN13), its payments and status at that moment, and the look saved in Settings. It isn't stored: each download makes it again. A draft has no PDF, and the API refuses one with "Issue the invoice to download its PDF."
- **IN24.** The paper is US Letter, 8.5 by 11 inches, with margins of at least half an inch and no text smaller than 8 points. Its text is in Instrument Sans, with Instrument Serif in the Classic design and figures in JetBrains Mono, and the PDF carries the fonts inside it, so it prints the same anywhere. An invoice with more lines than fit runs onto further pages, in the preview and the PDF alike: the column headings repeat at the top of each, the totals stay together after the last line, and the foot of each page gives the number and, for example, "Page 2 of 3". Text too long for its place wraps, and a word too long for its column breaks, so nothing runs off the page. The company's own details can be long too, so each has a most it shows, cut short past it: two lines for the name, eight for the address (IN19), two each for the email and the phone, and three for the tax label. Laying one out costs about the same however long it is ([Security](security.md#files-and-documents)), and no line of one is longer than 500 characters, which is more than any line on the page can show. Anything typed into the invoice or the settings appears as plain text, never as markup: a description of `<b>Setup</b>` prints exactly as typed, on the preview and on the PDF. The three fonts cover the Latin alphabet and its accented letters. A character they lack, such as an emoji, prints as an empty box on the PDF, though the preview may find it in another font.

## Invoices table

- **IN25.** The Invoices table follows T1 to T5, with no Edit or Delete on its rows: what can be done to an invoice depends on its status, and its page has the buttons. Clicking a row opens the invoice. A draft shows "Draft" in muted ink in place of a number, and no dates, and its total is at today's tax rate (IN9). Balance is blank for a draft and a void invoice, and $0.00 for a paid one. The Status column sorts Draft, Issued, Part paid, Overdue, Paid, Void, and Total and Balance sort by amount. Drafts have no number, so by default they come last (T3). Number sorts the issued ones by when they were issued: by issue date, then by the digits the number ends in. The digits alone can't say, because a prefix can end in digits and can change (B15), so INV-20260042 comes before a later INV-0043.

| Table | Columns | Default sort |
|---|---|---|
| Invoices | Number, Organization, Deal, Status, Issued, Due, Total, Balance | Number, newest first |

- **IN26.** A status filter beside the search box offers All and the six statuses, each with its count, as the Contacts filter does (T6). It works together with search and stays in the address (T4). With no invoices at all, the table says "No invoices yet. Create the first one for a won deal." A search or filter with no matches says so and offers to clear both (T7).

## On other pages

- **IN27.** A deal's page has an Invoices panel ([R7](records.md#record-pages)): a short linked list of the deal's invoices, newest first, each with its number or "Draft", its status chip, its total, and its balance if anything is owed. On a won deal the panel has New invoice, which opens the form with the deal chosen (IN6). On any other deal it says "Invoices can be created once this deal is won." A won deal with none says "No invoices yet."
- **IN28.** An organization's page has an Invoices panel too: the invoices of its deals, newest first, as the deal's panel lists them, with what the organization owes in all at the top, such as "$4,200.00 owed". It shows the 10 newest, and with more it ends with "See all 14 invoices", which opens the Invoices table searched for the organization's name (T4). It has no New invoice, because an invoice starts from a deal.
- **IN29.** Invoices adds the customers' side of the dashboard's Money section ([H10](dashboard.md#dashboard)), at the left, beside the suppliers' side that bills adds, and under [Cash flow](cash-flow.md). The dashboard draws the section and its heading. The side has two panels, Customers owe us and Payments received. Customers owe us leads with the balances of every issued invoice added up, with drafts, paid and void invoices left out, and the number of invoices with a balance at the right, such as "9 unpaid invoices". Beside the figure is how much of it is overdue, such as "$6,480.00 overdue on 5 invoices", or "None overdue" when something is owed and none of it is late. The owed figure links to Invoices, and the overdue line to Invoices showing Overdue only. The side's figures arrive in one reply from the invoices' own route, and are read again when the day changes. If they can't be read, this side says so and offers Try again (N6), and the rest of the dashboard is unaffected.
- **IN30.** Under the figure, **How late it is** is a chart of five columns, each as tall as its amount: Not yet due, 1 to 30 days, 31 to 60 days, 61 to 90 days and Over 90 days. An invoice's days are today less its due date, so one due today is not yet due, and one due yesterday is 1 day late. Under each column are its name, the balances in it added up and how many invoices that is. All five always show, in that order. An empty one has no column, only its name and $0.00, and an amount too small to show at its true height keeps a smallest one.
- **IN31.** Payments received shows a bar for each of the last 12 months, the current one included, by each payment's own date, with a month of none at zero and the current month marked "so far", as the sales charts do (H4). Above the bars sit this month's payments, with last month's beside them rather than a percentage change (H2). Deleting a payment takes it off the chart.
- **IN32.** With nothing owed, Customers owe us shows $0.00 with "No unpaid invoices" at the right and no overdue line, and "Nothing is owed." takes the columns' place. With no payments in the 12 months, the chart's place says "Payments will show here once you record some." Nothing divides by zero (H8).
- **IN33.** On the Company settings page, the Documents panel shows a sample invoice ([B21](settings.md#documents)): a made-up customer, three lines, one of them priced with cents, and a part payment, drawn by the same layout as a real invoice (IN20). It's drawn in the design and accent color as chosen, with the logo as chosen, before anything is saved. The company's details, the tax and the prefix on it are the saved ones. Its number is the prefix and 0000, it's never saved, and it counts nowhere.
- **IN34.** The three questions about billing in the [Problem](../spec.md#problem) can be answered within two clicks of the dashboard: what customers owe is in its Money section, which invoices are overdue is one click on the overdue line, and who has paid is the Invoices section with Paid chosen.

## Sample data

- **IN35.** A new database's sample data (M1) includes an invoice for every won deal of the last 12 months. Each has two to four lines from the sample products, with prices adjusted so that its subtotal, before tax, is exactly its deal's value, and the tax on top at the sample company's 8.875%. Each is issued on its deal's close date or within a few days of it, with payment terms of 30 days. The one exception is the invoice that replaces the void one (IN36): it's issued later than its deal's win, within the last 30 days, as a correction would be, which also keeps enough invoices not yet due on the last days of a long month. They're numbered in the order they were issued, from INV-0001 with no gaps, and the invoices' count is left at the last one, so the next invoice issued takes the next number. `npm run seed` starts the count again and numbers them the same way (C4).
- **IN36.** Together they fill every panel and chart from the first visit, whatever day the database is made, the 1st of a month included:

| Record | About | Must include |
|---|---|---|
| Invoices | 33 | Every status in IN2, with most of them paid |
| | | At least 3 drafts, on the newest wins |
| | | At least 2 not yet due with nothing paid, and at least 3 part paid |
| | | At least 5 overdue, by different amounts, with at least one in each of the four late blocks in IN30 |
| | | One void, replaced by a second invoice for the same deal |
| Payments | 30 | Every method, some invoices paid in two payments, and a payment in each of the last 12 months, this month included |
| | | Most invoices paid by their due date, and at least 3 customers who usually pay late, by different numbers of days, at least one of them by more than 30. Some of the invoices still owed are theirs, so the cash flow forecast has money coming in after the next 30 days ([CF18](cash-flow.md#sample-data)) |

- **IN37.** Sample invoices and payments are put down to the made-up teammates, like every other sample record (M7). A database from before invoices gets the new tables empty (M1), so its Invoices section invites the first invoice and its Money section shows nothing owed.

## Screens

### Invoices table

Laid out like the other tables ([Screens](records.md#screens)): the page title with New invoice beside it, then the search box with the status filter after it, then the table on a panel. Numbers, dates and money are in JetBrains Mono, like other figures in tables, and Total and Balance are lined up on the right. Each row's status is a chip.

### Invoice page

Two columns on the page background. The paper is the main thing on the page, as the timeline is on a record page.

```
INV-0042  (Part paid)                               [Download PDF] [Void invoice]

+----------------------------------------------+ +---------------------------+
|                                              | | Balance                   |
|   the paper, on the page background,         | | $1,200.00 still owed      |
|   with a soft shadow                         | | [=========-------------]  |
|                                              | | $800.00 paid of $2,000.00 |
|   Plainsong Systems              Invoice     | | Due Nov 30, 2026          |
|   48 Orchard Row ...            INV-0042     | +---------------------------+
|                                              | | Payments   [Record payment]
|   Bill to                                    | | Nov 12  Bank transfer     |
|   Harbor & Pine                              | |   $800.00        (delete) |
|   Sam Carter                                 | +---------------------------+
|                                              | | Details                   |
|   Description      Qty   Unit price  Amount  | | Deal: Annual support      |
|   ...                                        | | Organization: Harbor & Pine
|                        Balance due $1,200.00 | | Added by Alex Rivera on...|
+----------------------------------------------+ +---------------------------+
```

The page title is the invoice's number in JetBrains Mono, or "Draft invoice", with its status chip after it and its buttons at the right. The right column is 396px wide, as on the dashboard, and the paper takes the rest, scaled to fit its width with its shape kept. A long invoice's pages follow one under another.

- **Balance panel:** the balance in JetBrains Mono at the headline figure size, then the bar, 8px tall and fully round: Sea Green for what's paid, on the page color. Under it come the paid figures and the due date. An overdue invoice also says how late it is, such as "12 days overdue", in Raspberry text. A paid invoice says "Paid in full" with a full bar, and a void one has no bar.
- **Payments panel:** Record payment at its top, then the payments as a short list, each with a delete button labeled for screen readers, such as "Delete payment of $800.00". With none it says "No payments yet."
- **Details panel:** links to the deal and the organization, and the lines from R6 at its foot in muted ink.

Download PDF is a main button, in Sea Green with Midnight text. Void invoice is a secondary button, in the page color, and its dialog's button is in Raspberry, like Delete's.

### Invoice form

A draft's page has the form on the left and the preview on the right, where an issued invoice has its paper on the left:

```
Draft invoice  (Draft)                    [Delete draft] [Save draft] [Issue invoice]

+------------------------------------+ +--------------------------------------+
| Deal                               | |                                      |
| [Annual support             v]     | |   the preview: the paper as it       |
| Bill to                            | |   would be if issued today,          |
| [Harbor & Pine              ]      | |   following what's typed             |
| [Sam Carter                 ]      | |                                      |
|                                    | |                                      |
| Lines                 [Add line]   | |                                      |
| +--------------------------------+ | |                                      |
| | [Annual support plan        ]  | | |                                      |
| | Qty [1]  $ [3,600.00] $3,600.00| | |                                      |
| +--------------------------------+ | |                                      |
|                                    | |                                      |
| Subtotal               $12,000.00  | |                                      |
| Sales tax (8.875%)      $1,065.00  | |                                      |
| Total                  $13,065.00  | |                                      |
+------------------------------------+ +--------------------------------------+
```

The form is one panel, 520px wide, and the preview takes the rest. Bill to is a box four lines tall that grows as more are typed. Each line is a card in the page color: its description across the top, then its quantity, its unit price in a box with its $ ([Frontend](frontend.md#frontend)), its amount, and Remove, an icon button labeled for screen readers, such as "Remove Annual support plan". The sums under the lines are in JetBrains Mono, lined up on the right. Once the draft is saved, the deal shows as a link, not a picker. Issue invoice is the main button, in Sea Green, Save draft is secondary, and Delete draft is an icon button, as Delete is on record pages. Enter in a one-line box saves the draft, and never issues it.

### Record payment

A dialog like the other forms, with Date, Amount in a box with its $, Method as a select list and Reference. Its button reads Record payment.

### Panels on a deal and an organization

Each Invoices panel sits below the page's own panels in its side column (R7), with its name as a section heading and, on a won deal, New invoice beside it. Each row is the number in JetBrains Mono, the status chip, and the total at the right, with the balance under it in muted ink when something is owed.

### Money section

The customers' side of the dashboard's Money section: the two panels at the left of [its screen](dashboard.md#money-section), which sets the layout, the panels' size and the figures they lead with. Both charts follow [Charts](visual-design.md#charts).

- **How late it is:** five columns 72px wide and evenly spaced, with 4px rounded tops, in the brand's five colors in the brand's order. Under each, lined up with its left edge, are its name, its amount in JetBrains Mono, and its count in muted ink. There's no money axis, because every column has its amount under it. A long amount makes its own column's place wider, so it never runs into the next.
- **Payments received:** thin bars in ink, with the current month in the soft bar color and labeled "so far", just above its bar.

### The three designs

Each sketch is the top of a first page. The lines and totals follow in the same order in all three.

```
Classic                          Modern                           Minimal

[logo]                 Invoice   +----------------------------+   Invoice               [logo]
Plainsong Systems     INV-0042   |[logo]  Plainsong   Invoice |   INV-0042
48 Orchard Row     Oct 31, 2026  +----------------------------+
                                 INV-0042        Oct 31, 2026    Plainsong Systems
Bill to               (PAID)     Bill to               (PAID)    Bill to               (PAID)
Harbor & Pine                    Harbor & Pine                   Harbor & Pine

Description  Qty  Price  Amount  [Description Qty Price Amount]  Description  Qty  Price  Amount
-------------------------------   filled row, white labels       (space, no rules)
```
