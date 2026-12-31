# Spec: Bills

Part of the [spec](../spec.md), which has the summary, the terms, the quality rules and the index of every area file.

## Bills

- **BL1.** Bills records the bills the business receives from its suppliers, so the team can see what it owes, when each bill is due and where the money goes. It's the seventh section in the top bar, after Products ([N1](shell.md#app-shell)). Each bill has its supplier, the supplier's own bill number, a bill date, a due date, an amount before tax, the tax, a category and notes, and is unpaid or paid.
- **BL2.** A bill's supplier is an organization, and every bill has one. An organization becomes a supplier by having a bill, with nothing to set on the organization, so one organization can be a customer, a supplier or both. A bill's supplier can be changed but never cleared, and an organization can't be deleted while it has bills (BL17), so a bill never shows "None" for its supplier, as a deal can for its organization (F5).
- **BL3.** The bill number is the supplier's own, such as `LS-20418`. It's required, and has 50 characters at most. One supplier can't have two bills with the same number, ignoring case in any language, as product names are compared ([G2](products.md#the-price-list)), with spaces at either end dropped first. Two suppliers can each have a bill 1001. A bill can change the case of its own number, and a bill moved to another supplier is checked against that supplier's bills. The page and the API refuse a number that's taken, and so does the database, so two saves at once can't both get through.
- **BL4.** The bill date is required. The due date is required too, and can't be before the bill date. It starts as 30 days after the bill date: in the Add form it follows the bill date until it's typed over, and a bill added through the API with no due date gets the same. No date comes after December 31, 9999, so a bill dated from December 2 of that year has no day 30 days on. Sent with its due date, it's saved like any other. Sent without one, it's refused with the due date's own message, Enter the due date. The 30 days are fixed. They aren't the company settings' payment terms, which say how long customers have to pay us ([B1](settings.md#company-settings)). In the Edit form, the due date stays as it was saved until it's changed, whatever happens to the bill date.
- **BL5.** The amount before tax and the tax are in US dollars and cents, each kept and sent as a whole number of cents, never as a decimal (G3). Each is from $0.00 to $1,000,000,000.00. That's far more than any bill, and low enough that the totals of tens of thousands of bills are still whole numbers of cents the browser holds exactly. The amount is required. The tax is typed as it appears on the bill, because a supplier's tax can differ from ours: nothing works it out from the amount or from the company's tax rate, and a bill with no tax has $0.00, which is what a blank Tax box saves. The total is the amount plus the tax. The backend works it out for every reply and never takes it from a request, so it can't drift from the two, and the form shows it as they're typed. A bill's money shows with its cents everywhere, such as `$1,250.00`, apart from on a chart's axis, which shortens it.
- **BL6.** Every bill has one of six categories: Software, Contractors, Travel, Office, Marketing and Other, always in that order. The list is fixed, and nobody can add to it or rename one. Each category has a color of its own ([Stage, chip and chart colors](visual-design.md#stage-chip-and-chart-colors)), and shows as a dot in that color before its name, never as a chip, so a category can't be taken for a status.
- **BL7.** Notes are optional, up to 10,000 characters (F6), over as many lines as they need.
- **BL8.** A bill is unpaid or paid, and a paid bill has the date it was paid. An unpaid bill is overdue when its due date is before today, so a bill due today isn't overdue yet, as with a late deal. Overdue is worked out from the due date each time and never saved, so a bill becomes overdue as the day changes, and stops when it's paid or its due date moves. Each bill shows one status chip: Paid, Overdue, or Unpaid for an unpaid bill that isn't overdue. The browser works the chip out with its own today, which follows the clock while the page stays open ([Frontend](frontend.md#frontend)), and the dashboard's figures use the backend's.
- **BL9.** Mark paid is on each unpaid bill's row and page, and Mark unpaid on each paid one's. Mark paid takes one click and records today, the backend's today, as the date paid. Neither asks first, because each undoes the other. Marking a bill paid shows "Bill marked paid." with a Mark unpaid button, so a slip takes one click to put right, and that message stays for 10 seconds, as a product's archived message does (G9). Marking it unpaid clears the date paid and shows "Bill marked unpaid." Each happens once, however quickly its button is pressed, and one that fails says so and leaves the bill as it was. Once a mark is saved, the page reads its bills again, and what's under the pointer changes: on the bill's page the button turns into its opposite, and in the table the bill can sort away or leave, so another bill's button takes its place. So from the moment a mark is saved until half a second after the page has caught up, no Mark paid or Mark unpaid button marks anything, and a double click's second press can neither undo the first nor mark the bill that moved under it. The message's Mark unpaid is a press that's meant, so it works at once. The Edit form of a paid bill has a Date paid box, because bills are often entered after they're paid. It takes any date that isn't in the future, including one before the bill date, since some bills are paid ahead.
- **BL10.** Each bill records who added it and who last changed it, following U10. Marking a bill paid or unpaid counts as a change, and marking a paid bill paid again changes nothing. An address that couldn't be a bill, or names one that doesn't exist, shows "This bill no longer exists" with a link back to Bills (N4).

## Bills table

- **BL11.** The Bills table follows T1 to T5, with Mark paid or Mark unpaid before Edit and Delete on every row. It opens sorted by Status, which puts what needs paying first: overdue bills, then the other unpaid ones, then paid ones. Bills level in the sorted column stay in due date order, earliest first, whichever column and direction that is. Category sorts in the order of the list in BL6, and Total by amount. The search matches the supplier, the bill number, the category and the status (T2).

| Table | Columns | Default sort |
|---|---|---|
| Bills | Supplier, Bill number, Category, Bill date, Due date, Total, Status | Status: Overdue, Unpaid, Paid |

- **BL12.** A status filter beside the search box offers All, Unpaid, Overdue and Paid, each with its count, and works together with search, as the Contacts filter does (T6). Unpaid shows every bill not yet paid, overdue ones included, so it lists what the dashboard's What we owe adds up (BL21), and Overdue shows the overdue ones alone. So All is Unpaid plus Paid. The choice stays in the address (T4). Marking a bill paid under Unpaid or Overdue, or unpaid under Paid, takes its row out of the table, and focus moves to the table's search box, so it isn't left on nothing (Q3).
- **BL13.** An organization's Bills panel can open the table showing that supplier's bills only (BL19). The view says whose bills it shows, such as "Bills from Lumen Stack", with a button to show every supplier, and it stays in the address. The filter's counts are then that supplier's, and Add bill fills that supplier in. If the supplier has no bills left, the view says "Bills from one supplier", since only a bill carries its supplier's name here. The table has no supplier filter of its own, as Deals has no stage filter (T10). With no bills at all, the table invites the first one (T7). A search or filter with no matches says so and offers to clear the search, which clears the status filter and the supplier view too.

## Adding and editing

- **BL14.** Add and Edit open the same form in a dialog, following F1, F2 and F10. Add bill is on the Bills table, and on an organization's Bills panel, where it fills in the supplier. The supplier picker is an organization picker as in F3: it can be searched, and if nothing matches it offers to add the organization in a second dialog, then selects it. The form shows the total under the amount and the tax, adding the two as they're typed.

| Field | Rule | Message beside the field |
|---|---|---|
| Supplier | Required. An organization | Choose a supplier |
| Bill number | Required. 50 characters at most, and not one the supplier already has (BL3) | Blank: Enter the bill number. Too long: Keep the bill number to 50 characters or fewer. Taken: This supplier already has a bill with this number |
| Bill date | Required. Today, to start with, in the Add form | Enter the bill date |
| Due date | Required. Not before the bill date. 30 days after the bill date, to start with (BL4) | Blank: Enter the due date. Too early: The due date can't be before the bill date |
| Amount | Required. Dollars and cents before tax, typed as a price is ([G4](products.md#the-price-list)), up to $1 billion | Enter an amount in dollars and cents, such as 49.50. Past the limit: Keep the amount to $1 billion or less |
| Tax | Optional. Dollars and cents, up to $1 billion. Blank saves as $0.00 | Enter the tax in dollars and cents, such as 4.95. Past the limit: Keep the tax to $1 billion or less |
| Category | Required. One of the six in BL6, with none chosen to start with | Choose a category |
| Notes | Optional. Up to 10,000 characters | Keep the notes to 10,000 characters or fewer |
| Date paid | In the Edit form of a paid bill only. Required there, and not in the future (BL9) | Blank: Enter the date it was paid. In the future: The date paid can't be in the future |

- **BL15.** The backend checks every value, whatever sends it, and refuses a save with any bad value, with a message for each bad field: beside the field in the form (F2), and in the API's 422 reply ([API](backend.md#api)). The checks apply to the bill as it would be after the save, so an edit that sends only a later bill date is checked against the due date already saved. The form checks the same rules before it sends anything, apart from a number that's taken, which only the backend can know. An amount or a tax sent as anything but a whole number of cents, such as `49.5`, is refused, not rounded.

## Deleting

- **BL16.** Any bill can be deleted, paid or unpaid, from its row or its page. Delete asks first, in a dialog that names the bill by its number and its supplier and says it can't be undone (D1), such as "Delete bill LS-20418 from Lumen Stack? It will leave its supplier's page and the dashboard's figures. This can't be undone." Nothing hangs off a bill, so the dialog has no counts to give. A delete shows "Bill deleted.", and one from the bill's page returns to the Bills table (R4).
- **BL17.** A bill holds its supplier ([D4](records.md#deleting)): an organization with bills can't be deleted, and its delete dialog says so, such as "This organization has 3 bills, so it can't be deleted." Deleting its bills, or moving them to another supplier, frees it. A bill holds nothing else, and nothing holds a bill.

## Bill page

- **BL18.** A bill's page shows its number, its status chip, its total, the amount before tax and the tax, its supplier as a link to the organization's page, its category, its bill date and due date, the date paid if it's paid, its notes, and who added it and last changed it, as in R6. It has Mark paid or Mark unpaid, Edit and Delete. Marking a bill stays on its page. There's no timeline, because nothing is logged against a bill.

## An organization's bills

- **BL19.** Every organization's page has a Bills panel ([R7](records.md#record-pages)), below the page's own panels. It lists the organization's bills as a short linked list (R5): each bill's number, linking to its page, with its due date and total beneath, and its status chip at the end. Unpaid bills come first, by due date, earliest first, then paid ones, newest bill date first. The panel shows 10 at most, and with more it ends with "See all 14 bills", which opens the Bills table showing that supplier's bills only (BL13). With none, it says "No bills yet." Its Add bill button opens the form with the supplier filled in. The bills come from the bills area's own route, so nothing in the CRM's replies changes.

## The dashboard's Money section

- **BL20.** Bills adds a part to the dashboard's Money section ([H10](dashboard.md#dashboard)), below the dashboard's own screen. The dashboard draws the section and its heading. The bills' part comes under [Cash flow](cash-flow.md), and the invoices' under the bills'. The bills' part shows what we owe, how much of that is overdue and how much falls due in the next 30 days, a timeline of the bills due in those 30 days, and spending by category for each of the last 12 months. Its figures come in one reply from the bills area's own route, worked out with the backend's today, and the section reads them again when the day changes, as the dashboard does. If they can't be read, the bills' part says so and offers Try again (N6), and the dashboard's own part and the other parts of Money are unaffected.
- **BL21.** Three figures head the section, each with its money in dollars and cents and each linking to the Bills table.

| Figure | Beside it | Links to Bills showing |
|---|---|---|
| What we owe: the totals of every unpaid bill, overdue ones included | The number of unpaid bills, such as "9 unpaid bills" | Unpaid |
| Overdue: the totals of the overdue bills | Their number, such as "3 bills overdue" | Overdue |
| Due in the next 30 days: the totals of the unpaid bills due today or in the 30 days after | Their number, such as "5 bills due" | Unpaid |

An overdue bill counts in What we owe and in Overdue. A bill due more than 30 days from today counts in What we owe alone. So What we owe can be more than the other two together.

- **BL22.** **Bills due in the next 30 days** is a timeline with a column for each day, from today to 30 days on. Each unpaid bill due on one of those days is a block in that day's column, as tall as its total on the money axis, and bills due the same day stack. Each block is a link to its bill, reached by keyboard in due date order. Its tooltip, and its name for screen readers, give the supplier, the bill number, the total and the due date. A bill too small to show at its true height keeps a smallest one, so it can still be seen and clicked, as a small stage keeps a width on the pipeline band (H3). Overdue bills aren't on the timeline, because their days have passed, and the Overdue figure covers them.
- **BL23.** **Spending by category** is a bar chart with a bar for each of the last 12 months, the current one included and marked "so far", as in H4. Each bar is stacked by category, in the categories' colors and in the order of the list (BL6), with Software at the bottom. A bill counts in the month of its bill date, at its total with tax, whether it's paid or not, so marking a bill paid or unpaid doesn't move it. A month with no bills shows as zero, and a bill dated before the 12 months, or in a month after this one, isn't on the chart. There's no date filter. A legend names the six categories beside their colors, and a bar's tooltip gives the month's total and each category's part of it.
- **BL24.** The section follows H8: each figure, the timeline and the chart has a designed empty state, and nothing divides by zero. With no unpaid bills, the figures read $0.00 beside "No unpaid bills", "None overdue" and "None due". With nothing due in the 30 days, the timeline says "No bills due in the next 30 days." With no bills in the 12 months, the chart says "Spending will show here once you've added a bill."

The sample bills, and the supplier organizations added for them, are in [M3](running.md#sample-data).

## Screens

### Bills table

Laid out like the other tables ([Screens](records.md#screens)): the page title, Bills, with Add bill beside it, then the search box with the status filter after it, as on Contacts, then the table on a panel. The supplier-only view (BL13) puts "Bills from Lumen Stack" and its Show every supplier button above the table, where the Deals table's Won-only view has its own.

A row's link is in its first column, as in every table, so it shows the supplier's name. For screen readers the bill's number is added to it, such as "Lumen Stack bill LS-20418", so no two rows' links share a name.

Dates and totals are in JetBrains Mono, like other dates and money in tables, and the total always has its cents. A category is an 8px round dot in its color, then its name in ink. The status is a chip, in the tones agreed for quotes, invoices and bills ([Stage, chip and chart colors](visual-design.md#stage-chip-and-chart-colors)): Unpaid in the small chip's Information shade, Overdue in its Alert shade and Paid in Sea Green.

Mark paid or Mark unpaid, Edit and Delete are icon buttons at the end of each row, always visible, with labels for screen readers such as "Mark LS-20418 from Lumen Stack paid". Mark paid uses lucide-react's circle-check icon and Mark unpaid its undo icon.

### Bill page

The two columns of the other record pages ([Screens](records.md#screens)). The page title is "Bill" and the bill's number, such as "Bill LS-20418", with the status chip after it and Mark paid or Mark unpaid, Edit and Delete at the right.

The left column holds the details panel: the total in JetBrains Mono at the headline figure size, then the supplier as a link, the category with its dot, the bill date, the due date, the amount before tax, the tax, and the date paid if there is one, with the lines from R6 at its foot in muted ink. The right column holds the notes on a panel of their own, in body text with their line breaks kept, or "No notes." in muted ink.

### Bill form

A dialog like the other forms. Supplier is a searchable picker, as the deal form's Organization is. Bill number follows it. Bill date and Due date sit side by side, and so do Amount and Tax, each with `$` at its start and its figures in JetBrains Mono, as the product form's Unit price has ([Product form](products.md#product-form)). Under those two, Total shows what they come to, in JetBrains Mono, and stays blank until the amount can be read. Category is a select list. Notes is a box about four lines tall. Date paid comes last, and only for a paid bill. The button reads Save bill.

### Bills panel on an organization's page

A side panel like the page's own Contacts and Deals panels, headed Bills, with Add bill as its button. Each row has the bill's number as its link, its due date and total beneath in muted ink, with the figures in JetBrains Mono, and its status chip at the right.

### Money section

The section starts below the dashboard's own screen ([Dashboard](dashboard.md#dashboard-1)), so the page scrolls to it, and keeps the dashboard's 20px at each side and its 12px gaps. The bills' part comes under Cash flow, and at 1440 by 900 it fits in the window with the invoices' part under it once scrolled to.

```
+-------------------------------------------------------------------------------------------------------------+
| What we owe             Overdue                 Due in the next 30 days                                     |
| $18,420.55              $2,310.00               $9,870.00                                                   |
| 9 unpaid bills          3 bills overdue         5 bills due                                                 |
+-------------------------------------------------------------------------------------------------------------+
+-----------------------------------------------+ +-----------------------------------------------------------+
| Bills due in the next 30 days                 | | Spending by category                                      |
|                                           $4k | | Software  Contractors  Travel  Office  Marketing  Other   |
|           []                                  | |                                                      $30k |
|   []      []              []         []       | |  12 bars, each stacked by category                 so far |
| Today    Nov 7    Nov 14    Nov 21    Nov 28  | |  Nov  Dec  Jan  Feb  Mar  Apr  May  Jun  Jul  Aug  Sep Oct|
+-----------------------------------------------+ +-----------------------------------------------------------+
```

The heading, Money, is the dashboard's, set as a page title. Cash flow comes between it and the bills' part, and the invoices' panels come below ([Money section](dashboard.md#money-section)). First, one panel holds the three figures in a row, each laid out like the dashboard's Open pipeline figure: its label, its money in JetBrains Mono at the headline figure size, and its count in muted ink. Each is a link (BL21).

Below, two panels sit side by side, each 320px tall, the timeline taking about 45% of the width and the spending chart about 55%. Each has its name as a section heading. Both charts follow [Charts](visual-design.md#charts): one money axis, inside the panel at the right, faint horizontal grid lines, text in ink, and a tooltip on the raised surface.

- **Timeline:** the blocks are in ink, as the deals-won bars are, 2px apart where they stack, with softly rounded corners. The money axis tops out at a round figure at or above the fullest day's total, and the 44px at the right are kept for its figures, so no block runs under one. Marks along the bottom name every seventh day, the first reading Today and the rest a date such as Nov 7. A block in focus has the usual focus ring.
- **Spending:** thin bars with 2px between a bar's segments in the panel color and 4px rounded tops. The current month is labeled "so far" with its total, at the top right, above the bars, where no bar can cross it, and no other bar has a label. The legend sits under the panel's heading, each category as its dot and its name in ink. Like the charts by month above it, the chart has a table of the same figures for screen readers.
