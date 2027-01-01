# Spec: Quotes

Part of the [spec](../spec.md), which has the summary, the terms, the quality rules and the index of every area file.

## Quotes

- **QT1.** A quote holds the prices offered to a customer on one deal: lines from the price list, each with a quantity and a price, added up, with the tax from the company settings. Quotes is the eighth section in the top bar, after Bills ([N1](shell.md#app-shell)). Each quote has its own page, and the pages of deals and organizations list their quotes (QT32, QT33).
- **QT2.** A quote is a draft, sent, accepted or declined. Statuses only move forward, and nothing moves a quote back, so a mistake on a sent quote is fixed by copying it (QT21).

| Status | Can become | By |
|---|---|---|
| Draft | Sent | Mark as sent (QT16) |
| Sent | Accepted or declined | Accept (QT18), Decline (QT20) |
| Accepted, Declined | Nothing | |

A move the table doesn't allow is refused, in these words:

| Asked for | Message |
|---|---|
| Marking as sent a quote that isn't a draft | QT-0004 has already been sent. |
| Accepting or declining a draft | QT-0004 is still a draft. Mark it as sent first. |
| Accepting or declining an accepted or declined quote | QT-0004 has already been accepted. Or declined, as it was. |

- **QT3.** A sent quote shows as Expired from the day after its valid-until date, everywhere a status shows: its page, the Quotes table, the figures above it and the panels. On the valid-until date itself it's still Sent, as a deal due today isn't late. Expired is how a sent quote shows, worked out from today, and is never saved, so an expired quote can still be accepted or declined: the team decides whether to honor a late yes.

### Adding a quote

- **QT4.** New quote, on an open deal's Quotes panel or beside the Quotes section's title, opens the page for a new draft. From the Quotes section it first asks which deal, in a dialog with a searchable picker that lists open deals only, as in F3 but with no offer to add one. A closed deal's panel has no New quote, and says "Quotes can be added while the deal is open."
- **QT5.** Nothing is saved, and no number is taken, until Save quote. Leaving the page before then drops the new draft, as leaving the Company settings page drops what's typed (B10). The first save is what creates the quote: it takes the quote's number (B15), so a draft nobody saved never uses up a number, and sets the quote's date to today. Its valid-until date starts 30 days after that, such as Dec 5, 2026 for a quote dated Nov 5, 2026, and can be changed while it's a draft. It can't be before the quote's date, with "Choose a date on or after the quote's date" beside it, and sending needs it to be today or later (QT16).
- **QT6.** A quote can be added or copied (QT21) only while its deal is open, and otherwise the API refuses with "This deal is closed, so it can't take a new quote." A deal that closes some other way, such as being dragged to Lost, keeps its quotes as they are, and a draft among them can still be saved, though not sent (QT16).

### Lines

- **QT7.** Add product opens a searchable list of the active products, each with its unit price (G3), and adds the one chosen as a new line at the end, with the product's name, description and unit price, and a quantity of 1. Archived products aren't in the list, and the backend refuses a new line for one with "This product is archived. Choose another." A product can be on more than one line.
- **QT8.** While the quote is a draft, a line's description, quantity and unit price can be changed, and a line can be removed. Its name stays the product's. Lines keep the order they were added in.
- **QT9.** A line keeps the product's name as it was when the line was added, and the description and price it has on the quote, so a later change to the product, or archiving it, never changes a quote. The backend takes a new line's name from the product, never from the request.

| Field | Rule | Message beside the field |
|---|---|---|
| Description | Optional, up to 10,000 characters (F6), over as many lines as it needs. Starts as the product's description | |
| Quantity | Required. A whole number from 1 to 1,000,000, with commas allowed when typed (B17) | Enter a whole number from 1 to 1,000,000 |
| Unit price | Required. Dollars and cents from $0.00 to $1 trillion, typed as a product's price is (G4) | Enter a price in dollars and cents, such as 49.50 |

- **QT10.** A quote has at most 100 lines, with "Keep the quote to 100 lines or fewer", and a subtotal of at most $1 trillion, with "Keep the subtotal to $1 trillion or less" (B17). The page checks both before it saves, and so does the backend. A change to a line's quantity or price, or a line removed, checks the message again (F2).

### Amounts and tax

- **QT11.** A quote adds up by B16: each line's amount is its quantity times its unit price, the subtotal adds up the lines, the tax is worked out once on the subtotal, to the nearest cent with halves rounding up, and the total is the subtotal plus the tax. Every amount shows with its cents, as in `$1,250.00`. The page works them out as you type, for the form and the preview. The backend works out what it saves from the lines, and never takes an amount from the request.
- **QT12.** A quote's value is its subtotal, before tax, as a deal's value is. The figures above the Quotes table (QT30) and the panels show values. The Quotes table and the quote itself show the total with tax too.
- **QT13.** A draft's tax follows the company settings, so changing the tax label or rate there changes every draft's tax and total. Sending a quote fixes the label and rate on it, as they are at that moment, and nothing changes them after, so only a draft's tax ever changes. A blank tax label shows as "Tax". The rate shows as B7 says, such as "Sales tax (8.875%)".

### Prepared for

- **QT14.** A quote says who it's for, under "Prepared for": the name of the deal's organization, then its main contact's name. A deal with no main contact shows the organization alone. A draft follows the deal, so changing the deal's organization or main contact, or either's name, changes it. Sending a quote fixes both names on it as they are at that moment, and nothing changes them after, so a later change to the deal, the organization or the contact never changes what a sent quote or its PDF says. There's no customer address, because organizations have none.

### Saving and sending

- **QT15.** Save quote saves the form, once however quickly it's pressed (F10), and shows "Quote saved." Errors show beside their fields (F2), a line's beside that line's box. The form can be changed while a save is on its way, so a line's error goes to the line it was sent for, wherever that line is by the time the reply comes. If that line was removed meanwhile, the error shows as a message with the line's name, such as "Label printer: This product is archived. Choose another.", and never under the line that took its place. If the save fails, the page keeps what was typed and says so. A save that changes nothing doesn't count as a change (U10). While someone is typing, a teammate's newer save to the same draft doesn't overwrite what they've typed, as on the Company settings page (B10), and the last save wins. It wins for a line too: if a teammate removed a line that someone else's form still has, that person's save puts it back, as a new line of its product. So it takes the product's name as it is now, and if the product has been archived since, the save is refused with "This product is archived. Choose another." beside that line. After a save the form shows what the save itself answered, even if reading the quote again then fails. Anything typed while a save is on its way stays in the form, still to be saved, in the box that had focus, a change typed back to what it was included. That goes for a new draft's first save too, which opens the quote's own page: what was typed meanwhile is in that page's form. Leaving the page, or reloading it, drops anything not yet saved, as there.
- **QT16.** Mark as sent, on a draft, asks first: "Mark QT-0004 as sent? It can't be changed after this. To change it later, copy it to a new draft." It saves anything typed first, then sends, so what's sent is what's on screen. Sending fixes the company's details (QT26), the tax (QT13) and Prepared for (QT14) on the quote, records the day it was sent, and shows "Quote sent." It's refused, leaving the quote a draft with what was typed saved, when:

| When | Message |
|---|---|
| The deal is closed | This deal is closed, so its quotes can't be sent. |
| The deal has no organization | Give the deal an organization before sending its quote. |
| The quote has no lines | Add a line before sending the quote. |
| The valid-until date is before today | Choose a valid-until date from today on. (beside the date) |
| No company name is saved (B14) | Add the company's name in Company settings first. |

- **QT17.** Only a draft can be changed. A sent, accepted or declined quote's page shows the quote with no form, and the API refuses any change to its valid-until date or its lines with a 409: "QT-0004 has been sent, so it can't be changed. Copy it to make a new draft.", with accepted or declined in place of sent. A teammate's save to a draft that was sent while they were editing it is refused with the same words, and what they typed stays on screen.

### Accepting and declining

- **QT18.** Accept, on a sent quote, expired or not, asks first, naming what it will change on the deal, such as "Accept QT-0004? Renewal and upgrade will move to Won with a value of $23,988. This can't be undone." Accepting does all of this in one save, so a failure leaves nothing done:
  - It marks the quote accepted, and records the day.
  - It moves the deal to Won by S1, as dragging its card there does: a probability of 100%, a close date of today, the main contact made a customer, a stage-change entry on the timelines with whoever accepted as who moved it (S2), and the deal at the top of the Won column (S9).
  - It sets the deal's value to the quote's value in whole dollars, to the nearest dollar with halves rounding up, so a subtotal of $23,996.50 makes the deal worth $23,997.

  The deal's other quotes stay as they are: a draft stays a draft and a sent one stays sent. Then a message says what changed, as P8's does: "Quote accepted. Renewal and upgrade is now Won at $23,988. Close date set to today. Sam Carter is now a customer."
- **QT19.** A deal has at most one accepted quote, and the database makes sure of it too. A quote can be accepted only while its deal is open and has no accepted quote, so accepting a quote is always what wins its deal. So once one quote is accepted, the deal's other sent quotes can't be, and they stay sent until someone declines them (QT20). A deal dragged to Won or Lost first can't accept a quote until it's moved back to an open stage. A won deal dragged back to an open stage keeps its accepted quote, so it can't accept another. Nothing undoes an acceptance, as nothing undoes a move to Won (P10). Accept shows only while the quote can be accepted, and otherwise the page says why not, in the words the API refuses with:

| When | Message |
|---|---|
| The deal has an accepted quote, whatever its stage | This deal already has an accepted quote, QT-0004. |
| The deal is closed, with no accepted quote | This deal is closed, so its quotes can't be accepted. |

- **QT20.** Decline, on a sent quote, expired or not, asks first: "Decline QT-0004? This can't be undone." It marks the quote declined, records the day and shows "Quote declined." Declining changes nothing on the deal, and works on a closed deal's quotes too, which is how a won deal's other sent quotes are cleared, by hand. A draft can't be declined, because the customer hasn't seen it.

### Copying

- **QT21.** Copy to new draft, on any quote whose deal is open, makes a new draft on the same deal at once and opens it, with "Copied to QT-0012." The copy has its own number, today's date and a valid-until date 30 days after it, and the same lines in the same order, with their names, descriptions, quantities and prices. That includes a line whose product has since been archived, because it's copied rather than added from the price list (QT7). Its company details, tax and Prepared for follow the settings and the deal, as on any draft. The original doesn't change.

### No deleting

- **QT22.** Quotes are never deleted, so their numbers never have gaps. Neither the app nor the API has a way to delete one. A draft made by mistake stays a draft, and since everything on a draft can change, it can become the next quote its deal needs. `npm run empty` removes quotes with every other record (C4).
- **QT23.** A quote holds its deal ([D4](records.md#deleting)), so a deal with quotes can't be deleted, and its delete dialog says "This deal has 2 quotes, so it can't be deleted." Quotes don't hold the deal's organization. Deleting it leaves the deal and its quotes: the drafts then show no Prepared for and can't be sent until the deal has an organization again, and the sent ones keep theirs (QT14).

### The quote page

- **QT24.** Each quote has its own address, `/quotes/7`, and a new draft's page is `/quotes/new?deal=12`. The page shows the quote's number and status, a link to its deal, its date and valid-until date, the day it was sent and the day it was accepted or declined, and who added it and last changed it, as in R6. A draft has its form beside the preview. Any other quote shows the preview alone. An address that couldn't be a quote, or names one that doesn't exist, shows "This quote no longer exists" with a link back to Quotes (N4). A new draft's page for a deal that doesn't exist shows "This deal no longer exists" with a link back to Quotes, and for a closed deal it says "This deal is closed, so it can't take a new quote." with a link to the deal.
- **QT25.** Each quote records who added it and who last changed it, following U10. Saving a change, sending, accepting and declining count as changes. Accepting also counts as a change to the deal, and to its main contact if it makes them a customer, by whoever accepted.

### The PDF

- **QT26.** Download PDF, on every saved quote's page, downloads the quote as a PDF named after its number, such as `QT-0004.pdf`. The backend makes it at that moment, from the quote as saved, so on a draft with changes not yet saved it saves them first. It shows the company's name, address, email and phone from the company settings ([B1](settings.md#company-settings)): a draft shows them as the settings have them at that moment, and sending fixes them on the quote, as it fixes the tax (QT13) and Prepared for (QT14), so a later change to the settings never changes what a quote says once a customer has it. Only its look follows the settings (QT27). A draft's PDF is marked Draft, and no other status is marked. A draft's Download PDF is refused with "Add the company's name in Company settings first." while no company name is saved (B14). A sent quote always has one, because sending needs it (QT16).
- **QT27.** The PDF is drawn in the design, accent color and logo saved in Settings at that moment ([B18](settings.md#documents)), by the same code as an invoice's ([IN21](invoices.md#the-paper)). So a new look restyles every quote, sent ones included, as it does every invoice, while what a sent quote says never changes (QT13, QT14, QT26). It has the preview's words and figures, from the same reply, but not its look: the preview is always drawn in Accountable's own brand ([Quote document](#quote-document)). This is a known gap, which the project owner chose on 2026-12-31: the preview doesn't show the look the customer gets. The PDF is US Letter, with as many pages as the lines need, the lines' column headings repeated at the top of each page, and each page numbered. The fonts are embedded, so it looks the same on any computer. What a quote's paper has that an invoice's doesn't is under [The quote's paper](#the-quotes-paper).
- **QT28.** Everything on the PDF that someone typed, such as a line's description, the company's address or an organization's name, appears as plain text, exactly as typed, never read as markup or formatting. So `<b>Rush</b>` shows as those characters, and spaces and line breaks are kept. The company's details are never cut short. They're all on the first page, so an address of more than about 44 lines runs off its foot. An invoice's paper closes up spaces, stops the details after so many lines, and prints a box for a character its fonts don't have ([IN24](invoices.md#the-paper)): the code the two share keeps each as it was. The PDF's fonts hold the Latin alphabet with its accents and the usual signs, such as é, ł, €, £ and curly quotes. A character they don't have, such as a Greek, Cyrillic, Chinese, Japanese or Arabic letter or an emoji, is left out of the PDF, with the text either side of it closed up, though the preview may show it. The rest of the PDF comes out as usual. This is a known limit, which the project owner agreed on 2026-12-30: fonts that hold those characters are tens of megabytes.

### The Quotes section

- **QT29.** The Quotes table follows T1 to T5, with New quote as its Add button (QT4) and no Edit or Delete on its rows, because only a draft can be changed and no quote can be deleted. Clicking a row opens the quote. Number sorts in the order the numbers were taken, so QT-10000 comes after QT-9999, whatever the prefix was. Status sorts Draft, Sent, Expired, Accepted, Declined. Organization is the deal's organization as it is now, or None (F5).

| Table | Columns | Default sort |
|---|---|---|
| Quotes | Number, Deal, Organization, Status, Value, Total, Date, Valid until | Number, newest first |

- **QT30.** Above the table, six figures give the count and the total value of every quote, and of the quotes in each status: All, Draft, Sent, Expired, Accepted and Declined. An expired quote counts as Expired, not Sent. They count every quote, whatever the search. Each is also a filter, as Contacts' status filter is (T6): choosing one shows only that status, it works together with the search, and it stays in the address (T4). Clearing a search with no matches clears the filter too (T7).
- **QT31.** With no quotes at all, the table says "No quotes yet. Add the first one from an open deal." with New quote. A filter with no quotes says so, such as "No expired quotes.", with a button that shows them all.

### Panels on deals and organizations

- **QT32.** A deal's page has a Quotes panel, below its own panels (R7). It lists the deal's quotes, newest first, each with its number, status chip and value, and each opens its quote. On an open deal it has New quote, and on a closed one QT4's line. With none, it says "No quotes yet."
- **QT33.** An organization's page has a Quotes panel too, listing the quotes on its deals, newest first, each with its number, status chip, value and the deal's name. A quote starts from a deal, so this panel has no New quote. With none, it says "No quotes yet." Both panels are short linked lists, as R5 says.

## Screens

### Quotes table

Laid out like the other tables ([Screens](records.md#screens)): the page title with New quote beside it, then the figures, then the search box, then the table on a panel. The figures sit on one panel across the page, as six buttons side by side, each with the status's name in the label style, its count, and its total value in JetBrains Mono at the headline figure size. A total too long for its button at that size, such as one in the millions at 1280 wide, is drawn only as much smaller as fits, and is never cut short. They follow Contacts' status filter: the chosen one is Sea Green with Midnight text, as the current section is, and the others take the page color on hover. Money and dates in the table are in JetBrains Mono, as in other tables, and so is the number. Status is a chip in the tones in [Visual design](visual-design.md#stage-chip-and-chart-colors).

```
Quotes  [New quote]

+------------------------------------------------------------------------------------------------------------+
| [All 40        ] [Draft 9      ] [Sent 13      ] [Expired 2    ] [Accepted 15  ] [Declined 1   ]           |
| [$542,050.50   ] [$104,800.00  ] [$187,250.50  ] [$21,600.00   ] [$220,000.00  ] [$8,400.00    ]           |
+------------------------------------------------------------------------------------------------------------+
[Search]
+------------------------------------------------------------------------------------------------------------+
| Number    Deal                 Organization   Status   Value        Total        Date          Valid until |
| QT-0040   Renewal and upgrade  Harbor & Pine  (Sent)   $23,988.00   $26,116.94   Nov 5, 2026   Dec 5, 2026 |
+------------------------------------------------------------------------------------------------------------+
```

### Quote page

The page title is the quote's number in JetBrains Mono at the page title size, with its status chip after it, or "New quote" before the first save. The deal's name sits under the title as a link, in the style of R6's lines. The buttons sit at the right of the title:

| Status | Main button | Other buttons |
|---|---|---|
| Draft | Save quote | Mark as sent, Copy to new draft, Download PDF |
| Sent or expired | Accept, while the quote can be accepted (QT19) | Decline, Copy to new draft, Download PDF |
| Accepted or declined | | Copy to new draft, Download PDF |

Copy to new draft shows only while the deal is open (QT21). A new draft has Save quote alone. The main button is Sea Green with Midnight text, and the others are secondary buttons in the page color. A sent quote that can't be accepted has no main button, and QT19's reason sits under the deal's name in muted ink.

Below, two columns of panels on the page background, as on the record pages:

- **Left, 480px:** the details panel: Date, then Valid until on any quote but a draft, whose form has it, then Sent, Accepted or Declined, as each applies, with R6's lines at its foot in muted ink. On a draft, the form follows in its own panel: Valid until, as a date box, then "Lines" as a section heading, then each line in turn, then Add product. Each line shows its name in semibold, its description box, two lines tall and growing as lines are typed, then Quantity, a short box, Unit price, with `$` at its start and its figures in JetBrains Mono, and the line's amount in JetBrains Mono, with an icon button at the end to remove it, labeled for screen readers such as "Remove Annual support plan". Lines are separated by space, not lines. Add product opens a searchable list, built with `cmdk` and Radix Popover like the record pickers, with each product's price in JetBrains Mono in muted ink.
- **Right, the rest of the width:** the preview, which is the [Quote document](#quote-document) at the column's width.

The page is as tall as the window, so the page itself doesn't scroll. Each column scrolls by itself when it's taller than the room it has, under the title and buttons, which stay in view. So the preview stays in view while a long form scrolls, and a quote that has no form has one scrollbar, the preview's. Each column's scrollbar is thin and in the line color. In a window under 720px tall the page scrolls too, rather than squeeze the columns.

Enter in a one-line box saves, and in a description box it starts a new line. The dialogs for Mark as sent, Accept, Decline and the deal picker are the app's usual dialogs, and their main buttons read Mark as sent, Accept quote, Decline quote and Continue. Decline isn't a Delete, so its button isn't Raspberry. At 1280 by 720, the title, buttons and first line fit without scrolling.

### Quote document

The preview is one design, set out here, in Accountable's brand: Instrument Sans for words, JetBrains Mono for numbers and the quote's number, Midnight ink on white, and Sea Green behind the total. Its colors are the paper tokens: paper, paper ink, paper muted ink and the paper band, so ink and muted ink here mean paper ink and paper muted ink. Sizes are in points, as on US Letter paper, and the preview draws the sheet at those sizes, scaled to its column. It's always in the paper colors, white with Midnight ink, in dark mode too ([Color tokens](visual-design.md#color-tokens)), because it stands for the paper the customer gets. The sheet has the panels' 16px radius. The PDF says the same things in the design chosen in Settings (QT27), and [The quote's paper](#the-quotes-paper) says how.

```
+-----------------------------------------------------------------------------+
| Plainsong Systems                                 Quote  (Draft)            |
| 48 Orchard Row, Suite 210                         Number            QT-0004 |
| Brooklyn, NY 11201                                Date          Nov 5, 2026 |
| accounts@plainsong.example                        Valid until   Dec 5, 2026 |
| (718) 555-0142                                                              |
|                                                                             |
| Prepared for                                                                |
| Harbor & Pine                                                               |
| Sam Carter                                                                  |
|                                                                             |
| [ Item                                     Qty    Unit price       Amount ] |
|   Standard license, per user per year       40       $480.00    $19,200.00  |
|   One named user, with every module                                         |
|   and updates.                                                              |
|   Annual support plan                        1     $3,600.00     $3,600.00  |
|   Email and phone support on weekdays,                                      |
|   9 to 5.                                                                   |
|   Extra user seat, per month                24        $49.50     $1,188.00  |
|   For seasonal staff, billed monthly on                                     |
|   top of a license.                                                         |
|                                                                             |
|                                            Subtotal             $23,988.00  |
|                                            Sales tax (8.875%)    $2,128.94  |
|                                        [ Total                $26,116.94 ]  |
|                                                                             |
| QT-0004                                                                     |
+-----------------------------------------------------------------------------+
```

The tax in the sketch is 8.875% of $23,988.00, which is $2,128.935, a half cent that rounds up to $2,128.94 (B16).

- **Sheet:** as wide as US Letter, 612 points, and at least as tall, 792, with margins of 54 points, white. It's one sheet that grows with the lines.
- **Company, top left:** the company's details as QT26 says: the name in Instrument Sans semibold at 18 points, then the address over its lines, the email and the phone, each at 9 points in muted ink. Blank ones are left out.
- **Quote, top right:** "Quote" in Instrument Sans semibold at 24 points. A draft has a Draft chip after it, in the quiet tone, on the paper band with paper muted ink. Below come Number, Date and Valid until, each a label at 9 points semibold in muted ink, with its value beside it at 10 points in JetBrains Mono, lined up on the right.
- **Prepared for:** the label at 9 points semibold in muted ink, then the organization at 11 points semibold, then the contact's name at 10 points.
- **Lines:** the column headings Item, Qty, Unit price and Amount at 9 points semibold in muted ink, on the paper band with a 6-point radius. Each line has its name at 10 points semibold, its description under it at 9 points in muted ink with its line breaks kept, and its quantity, unit price and amount at 9.5 points in JetBrains Mono, lined up on the right. Qty, Unit price and Amount are each as wide as their widest figure, and Item has the rest. Lines are separated by space, not lines. Long names and descriptions wrap within the Item column.
- **Totals, at the right under the lines:** Subtotal and the tax, labeled as QT13 says, at 10 points, then Total on a Sea Green block with a 6-point radius and Midnight text, its label at 11 points semibold and its amount at 12 points in JetBrains Mono. Amounts line up with the Amount column, and every amount carries its `$`.
- **Foot:** the quote's number on the left, at 8 points in muted ink. A new draft has none until its first save, nor a Number at the top.

### The quote's paper

A quote's PDF uses the three designs an invoice's does, Classic, Modern and Minimal, with their type, colors and places ([The paper](invoices.md#the-paper), [Invoice paper](visual-design.md#invoice-paper)). A quote fills them in this way:

| Where an invoice has | A quote has |
|---|---|
| "Invoice" | "Quote", and on a draft a Draft label beside it: on the paper band in Classic, on white in Modern, and with nothing behind it in Minimal, which has no fills |
| The number, on its own | The number, labeled Number |
| Issued and Due | Date and Valid until |
| Bill to | Prepared for: the organization, then the contact. With neither, it's left out |
| Description | Item: the product's name in semibold, with its description under it at 9 points in muted ink |
| The subtotal, the tax unless its rate is 0%, the total and what's been paid | The subtotal and the tax, at 0% too |
| The balance due, in the design's own dress | The total, in the same dress |
| A PAID, OVERDUE or VOID mark | No mark |

- **A long company name** shows whole, so Modern's band grows to hold it.
- **Pages:** a new page starts when the next line won't fit, never splitting a line across two, and repeats the column headings at its top. The totals stay together, on the last page. A line too long for any one page, such as one with a description of thousands of characters, is the only thing that runs on from one page to the next.
