# Spec: Accountable

This file is the short version of the spec: the problem Accountable solves, what it is, the terms and quality rules every area shares, and an index of the [area files](#area-files) in `docs/specs/`, which hold the detail. Together they describe Accountable as it is today. A change edits the files it affects on its branch, so that once the change is merged, the spec describes the product with that change in it. Each change's own intent and plan are in `docs/changes/<branch name>/`.

The look is set by [Visual design](specs/visual-design.md#visual-design) and the [design reference](specs/visual-design.md#design-reference), `docs/mockups/4-chosen-design.html`. The stack is in `docs/TECH_STACK.md`.

## Problem

A small business keeps track of its customers and sales in spreadsheets, inboxes and people's heads. Nobody can see at a glance which companies we deal with, who our contacts are, what's in the sales pipeline, what happened last with a customer or what needs doing next. Prices live in people's heads and old emails too, so the same thing gets quoted at different prices. And what's agreed with a customer is in emails and spreadsheets, so nothing ties a quote to its deal, and nobody can see what was offered or whether the customer accepted. Once a deal is won, the billing happens somewhere else, so nobody can see what customers owe, which invoices are overdue or who has paid. Nor can anyone see which bills from suppliers are unpaid, or when they're due. And nobody can answer the question a small business asks every week: how much cash will we have, and when?

## What Accountable is

Accountable is a business management system: a sales CRM that will grow into a full Business OS, including ERP. Today it's a complete sales CRM for a small team, shared on the web: a private Salesforce that does the everyday CRM essentials really well. It also holds the business's price list, its first step beyond the CRM, and the quotes made from it, each on its deal, which a customer's yes turns into a won deal. It bills its customers: an invoice for a won deal, built from the price list, in the business's own design, with the payments recorded against it. And it holds the bills the business receives from its suppliers, so the team can see what it owes and what it spends. From the two together, it shows the cash that came in and went out, and forecasts the balance three months ahead. It should feel sharp, modern and professional, and be a pleasure to use.

**Who uses it:** a small sales team, sharing one Accountable every day with their own real data. Each person signs in with their own email and password, everyone works on the same records, and each record shows who added it. They start from the sample data to look around, then clear it and type in their own records. No other systems are involved yet.

**Two ways to run it:** the **shared app** is the team's, on Render, with its data in Postgres on Supabase. The **local copy** runs on one computer with `npm run dev`, with the sample data and made-up teammates to sign in as, and needs neither Supabase nor the internet. It's where the app is built and tried out, and nothing done in it reaches the team's data. [running.md](specs/running.md) has both.

**Nine sections:**

| Section | What it's for |
|---|---|
| Dashboard | The landing page: how sales are going at a glance and what needs doing next, with its Money section below: the cash flow and its forecast across the top, then what customers owe us and have paid on one side, and what we owe suppliers and spend on the other |
| Organizations | The companies we do business with, each with its contacts, its deals and a combined timeline |
| Contacts | The people we deal with, including leads and customers, each with a timeline |
| Deals | The potential sales, each with its stage, value, close date and timeline |
| Pipeline | The deals as cards on a board, one column per stage, moved by dragging |
| Products | The price list: what the business sells, and at what price |
| Bills | The bills the business receives from its suppliers: what's unpaid, what's overdue and what's been paid |
| Quotes | The prices offered to customers, each quote on its deal, with its status and a PDF to send |
| Invoices | What customers have been billed for won deals, each with its status, its balance and its payments |

Around them, a search box in the top bar finds any organization, contact, deal or active product, and a menu under your initials holds the theme, Company settings and Sign out.

**Nine kinds of record:**

- **Organization:** a company we do business with, as a customer, a supplier or both. It has many contacts, many deals and many bills.
- **Contact:** a person we deal with, at an organization, with a status of lead, qualified or customer.
- **Deal:** a potential sale, with an organization and a main contact, moving through six stages.
- **Activity:** a note, call or email that happened, or needs to happen, with a contact or a deal, with an optional follow-up date.
- **Product:** something the business sells, with a unique name, a description and a unit price in dollars and cents. It's archived rather than deleted once it's no longer sold.
- **Bill:** a bill from a supplier, which is an organization, with the supplier's own bill number, a bill date, a due date, an amount before tax and the tax in dollars and cents, one of six categories and notes. It's unpaid until someone marks it paid.
- **Quote:** the prices offered on a deal, as lines from the price list with a quantity and a price each, added up with the tax. It's a draft until it's sent, then accepted or declined, and it's never deleted.
- **Invoice:** a bill to a customer for a won deal, with lines picked from the products, the tax on top, and once issued a number, an issue date and a due date. Only a draft can be changed or deleted. A mistake on an issued one is fixed by voiding it.
- **Payment:** money received against an issued invoice, in full or in part, with its date, amount, method and an optional reference.

**One set of company settings:** the business's own details for its quotes and invoices, shared by the whole team: its name, address, email and phone, a tax label and rate, the payment terms, the prefixes for quote and invoice numbers, and how its quotes and invoices look: one of three designs, an accent color and a logo. Quotes use them for their numbers, their tax, and the company's details and look on their PDFs, and keep the details and the tax as they were when each was sent. Invoices use them the same way, and keep them as they were when each was issued. The two share the counter that numbers them, the rules for their lines, the sums for their totals and the code that draws their PDFs ([B15 to B17](specs/settings.md#for-quotes-and-invoices)). The settings also hold the opening balance that the cash flow starts from ([B22](specs/settings.md#cash)).

**Not in Accountable yet:**

- Roles and permissions: everyone who can sign in can do everything
- A sign-up page, a password reset, changing a password in the app, or signing in with Google or a magic link. People are added, and their passwords set, in Supabase's dashboard.
- Moving the records in a local copy to the shared app
- Seeing teammates' changes as they happen. They show when the window is used again or the page is refreshed.
- A warning when two people edit the same record, or the company settings, at once. The last save wins.
- A history of every change. Each record keeps who added it and who last changed it, and the company settings keep who last changed them, nothing in between.
- A layout for phones
- Purchase orders, receipts, or approving a bill before it's paid
- Paying part of a bill, attaching a scan of one, or bills that repeat by themselves
- Changing the bill categories
- Accounting entries
- Bank feeds, or matching the cash balance with a bank statement
- What-if scenarios in the cash flow forecast, such as a big customer paying late, or bills that haven't arrived yet
- Emailing quotes, a page where a customer accepts a quote online, or turning a quote into an invoice
- A customer's address, or notes, on a quote
- Finding quotes with the top bar's search
- Deleting a quote, or taking back one that's been sent, accepted or declined
- Credit notes or refunds. A mistake on an issued invoice is fixed by voiding it and creating another.
- Emailing invoices, payment reminders, online payment or recurring invoices
- The company's logo or designs anywhere but on its invoices and its quotes' PDFs. The preview on a quote's page doesn't show them
- Personal settings. The theme belongs to the browser (L2), and the company settings to the team.
- AI features
- Email, calendar or phone integrations
- Currencies other than US dollars, or more than one tax rate
- Products on deals. A quote's lines and an invoice's are picked from the products, and a deal still names none.
- Stock levels, product categories, units of measure or variants
- Price lists for particular customers, or discounts
- Reports beyond the dashboard
- Tags or custom fields
- Changing the pipeline stages
- Importing, exporting or backing up data
- Undo, apart from restoring an archived product and marking a paid bill unpaid

## Terms

| Term | Meaning |
|---|---|
| Shared app | The team's Accountable, on Render, with its data in Supabase. `npm start` runs it on this computer. |
| Local copy | Accountable on one computer from `npm run dev`, with its own SQLite file and made-up teammates |
| Teammate | Someone who can sign in to the shared app, added in Supabase's dashboard. In the local copy, one of the four made-up teammates. |
| Name | A teammate's display name in Supabase, or their email if they have none |
| Initials | From the name, such as AR for Alex Rivera, or the email's first letter if there's no display name |
| Added by, last changed by | The teammate who added a record, and the one whose save last changed it |
| Theme | Light, Dark or System, chosen in the menu. System follows the device's setting. |
| Mode | What's on screen, light or dark, set by the theme |
| Today | The date in the team's time zone. The backend takes it from `TZ`, which `render.yaml` sets, or from the computer's own zone without it. The browser takes it from the device, which for the team is the same zone. |
| Open deal | Stage is New, Qualified, Proposal or Negotiation |
| Closed deal | Stage is Won or Lost |
| Late deal | An open deal whose close date is before today. A deal due today isn't late. |
| Usual probability | The probability of close a deal takes when it moves to a stage, from the table below |
| Expected revenue | Value times probability, rounded to the nearest dollar for each deal, then added up. Halves round up, on both the backend and the frontend, using whole-number arithmetic. Open deals only. |
| Month won | The calendar month of a Won deal's close date |
| Lead | A contact with the Lead status. There's no separate list of leads. |
| Overdue follow-up | Not done, with a follow-up date before today |
| Upcoming follow-up | Not done, with a follow-up date of today or later |
| Blank link | A deal's organization or main contact, or a contact's organization, cleared by a delete. Shown as "None". |
| Unit price | A product's price for one, in US dollars and cents, kept as a whole number of cents |
| Active product | A product that isn't archived. Every product starts out active. |
| Archived product | A product taken off the price list. It's hidden from the Products table unless Show archived is ticked, and from the top bar's search, and Restore makes it active again. |
| Company settings | The one set of company details the whole team shares, on the Company settings page. Not to be confused with the three settings in `.env` and Render that decide which copy runs (C8). |
| Tax rate | The sales tax as a percentage, from 0 to 100 with up to three decimal places, such as 8.875% |
| Payment terms | How many days customers have to pay, from 0 to 365 |
| Number prefix | The start of a quote's or an invoice's number, such as QT- or INV- |
| Held record | A deal or an organization that a record in another area points at, such as a quote on the deal. It can't be deleted (D4). A bill holds its supplier, and a quote and an invoice each hold their deal. |
| Supplier | An organization we have a bill from. Any organization can be one, and nothing on the organization says so. |
| Bill number | The supplier's own number for a bill. One supplier can't have two bills with the same one, ignoring case. |
| Bill total | A bill's amount before tax plus its tax, in whole cents, worked out by the backend |
| Category | One of the six kinds of spending a bill is filed under: Software, Contractors, Travel, Office, Marketing or Other |
| Unpaid bill | A bill that isn't marked paid, overdue ones included |
| Overdue bill | An unpaid bill whose due date is before today. A bill due today isn't overdue. |
| Paid bill | A bill marked paid, with the date it was paid |
| What we owe | The totals of every unpaid bill |
| Due in the next 30 days | Unpaid, with a due date of today or one of the 30 days after |
| Spending | Bills' totals with tax, paid or not, counted in the month of each bill date |
| Money in | The payments received, each counted by its payment date |
| Money out | The paid bills' totals with tax, each counted by the date it was paid |
| Opening balance | The cash the business had at the start of a given date, entered in Company settings. It can be below zero. |
| Cash balance | The opening balance, plus the money in and less the money out since its date |
| Forecast month | One of the three whole calendar months after the current one, on the cash flow chart |
| Expected date | The day the forecast counts an invoice's balance or an unpaid bill on, never before tomorrow (CF7) |
| Days late | How many days after the due date a customer pays, on average, over their paid invoices. Below zero if they usually pay early (CF8) |
| Forecast balance | Today's cash balance, plus what's expected in and less what's expected out by a given day |
| Likely money | Open deals' expected revenue and draft invoices' totals: likely to come, but not yet owed. It's never part of the forecast balance (CF10, CF11) |
| Quote number | The quote prefix, then the next in the quotes' own count, such as QT-0004, taken when the quote is first saved (B15, QT5) |
| Line | One product on a quote, with the name it had when added, a description, a quantity and a unit price. Its amount is the quantity times the unit price. |
| Quote's value | The subtotal of its lines, before tax, as a deal's value is before tax (QT12) |
| Quote status | Draft, Sent, Accepted or Declined, saved on the quote (QT2) |
| Expired quote | A sent quote whose valid-until date is before today. It shows as Expired, and is still a sent quote underneath (QT3). |
| Valid-until date | The last day a quote holds: 30 days after the quote's date, the day it was first saved, unless it's changed while a draft |
| Prepared for | Who a quote is for: the deal's organization and main contact, followed while it's a draft and fixed once it's sent (QT14) |
| Draft invoice | An invoice not issued yet. It has no number, owes nothing, and can be changed or deleted. |
| Issued invoice | An invoice that has its number, its issue date and its due date. What it says never changes after. |
| Balance | An issued invoice's total less its payments: what's still owed |
| Part paid | Issued, with some of it paid and a balance left |
| Overdue invoice | Issued, with a balance, and a due date before today. An invoice due today isn't overdue. |
| Void invoice | An issued invoice cancelled to fix a mistake. It keeps its number and owes nothing. |
| Bill to | Who an invoice is for, as its paper says it: free text typed on the invoice, starting from the deal's organization and main contact |
| Paper | An invoice as the customer sees it: the preview on screen and the PDF, which are drawn from one layout. A quote's is its PDF alone |
| Design | One of the three looks a quote's and an invoice's paper can have: Classic, Modern or Minimal |
| Accent color | The business's own color on its quotes' PDFs and its invoices, dark enough to read on white |

| Stage | Usual probability |
|---|---|
| New | 5% |
| Qualified | 20% |
| Proposal | 40% |
| Negotiation | 70% |
| Won | 100% |
| Lost | 0% |

## Quality

- **Q1.** At 1,000 contacts, 500 deals, 5,000 activities, 500 products, 2,000 bills, 1,000 quotes with 5,000 lines between them and 500 invoices with 1,500 lines and 1,000 payments, in the local copy: the dashboard's data arrives in under 200ms, and so does its Money section's, from each of the three areas that fill it, a table opens in under a second, a table's search keystroke updates within 100ms, the top bar's search shows its results within 300ms of the last keystroke, and so does an invoice's preview, an invoice's PDF arrives in under a second, and dragging a card stays smooth, meaning no task longer than about 250ms, which leaves room for cards to slide apart during a drag. A quote with 100 lines updates its preview within 100ms of a keystroke, and its PDF downloads in under a second. The shared app on Render's free plan is slower, and isn't held to these figures ([deploy.md](specs/deploy.md#free-plan-limits)).
- **Q2.** No errors in the browser's console, on any screen, at any time.
- **Q3.** All controls can be reached by keyboard, with a visible focus ring. Animations respect the system's reduced motion setting.
- **Q4.** Chrome is the one supported and tested browser. Safari and Firefox may work, but nobody has checked.

## Area files

Each area of the product has a file in `docs/specs/` with its requirements and, where it has one, its screen. The files under Across every area describe how the whole product looks and is built. Requirement ids, such as T5 or P4, are unique across the files. Three areas' ids were agreed ahead of them, so that three people writing at once couldn't pick the same letters: QT for quotes, IN for invoices and BL for bills, such as QT1. Q and B are already Quality's and the company settings'. Cash flow's are CF. What an area adds to another area's screen, such as its section of the dashboard, is numbered in its own file too.

**Product areas**

| File | What it covers | Requirements |
|---|---|---|
| [shell.md](specs/shell.md) | The top bar, addresses, missing pages, the connection message, failed reads, the menu, the theme, and the shell's screen | N1 to N7, L1 to L5 |
| [sign-in.md](specs/sign-in.md) | Signing in and out, names and initials, who added and changed each record, the local copy's made-up teammates, and the sign-in screen | U1 to U16 |
| [search.md](specs/search.md) | The top bar's search, and its screen | K1 to K8 |
| [records.md](specs/records.md) | Organizations, contacts and deals: the tables, adding and editing, deleting, held records, the record pages and the panels other areas add to them, and their screens | T1 to T10, F1 to F12, D1 to D4, R1 to R7 |
| [deals.md](specs/deals.md) | Stage changes, the pipeline board and its screen | S1 to S9, P1 to P11 |
| [activities.md](specs/activities.md) | Activities, follow-ups and timelines | A1 to A7 |
| [products.md](specs/products.md) | The price list: unit prices in dollars and cents, unique names, archiving and restoring, the product page, and their screens | G1 to G12 |
| [bills.md](specs/bills.md) | Bills from suppliers: each bill's fields and rules, bill numbers unique for a supplier, paid, unpaid and overdue, the table, the form, deleting, the bill page, the Bills panel on an organization's page, the dashboard's Money section, and their screens | BL1 to BL24 |
| [quotes.md](specs/quotes.md) | Quotes: statuses, lines, amounts and tax, Prepared for, sending, accepting and declining, copying, the PDF, the Quotes section, the panels on deals and organizations, and their screens, the quote document included | QT1 to QT33 |
| [invoices.md](specs/invoices.md) | Invoices and payments: drafts, issuing, voiding, payments and balances, the paper as a preview and a PDF in three designs, the Invoices table, the panels on a deal and an organization, the dashboard's Money section, the sample invoices, and their screens | IN1 to IN37 |
| [cash-flow.md](specs/cash-flow.md) | The Cash flow panel at the top of the dashboard's Money section: money in and out and the balance for the last 12 months, the three-month forecast, days late, likely deals and drafts, what's behind each month, and its screen | CF1 to CF18 |
| [dashboard.md](specs/dashboard.md) | The dashboard's figures, charts and lists, the sections other areas add below them, and its screen | H1 to H10 |
| [running.md](specs/running.md) | The local copy and the shared app, sample data, keeping data, and the commands and first run | M1 to M8, C1 to C11 |
| [settings.md](specs/settings.md) | The company settings: the page, each field's rules, saving, who last changed them, the sample company and the defaults, the numbers and sums quotes and invoices share, how the two look, which is a design, an accent color and a logo, the opening balance, and the page's screen | B1 to B22 |
| [deploy.md](specs/deploy.md) | The shared app on Render: `render.yaml`, building, starting, settings and the free plans' limits | W1 to W10 |

**Across every area**

| File | What it covers |
|---|---|
| [visual-design.md](specs/visual-design.md) | Color tokens and contrast, stage and chart colors, type, shapes, charts, motion, words, and the design reference |
| [architecture.md](specs/architecture.md) | How the parts connect in each copy, every file and folder, the layout rules and the libraries |
| [backend.md](specs/backend.md) | The data model, including users and who added each record, the backend rules and the API |
| [frontend.md](specs/frontend.md) | Server data, signing in, today's date, instant updates, board figures, dragging, dialogs inside dialogs, search and the theme |
| [security.md](specs/security.md) | Signing in and the token check, keys and settings, row-level security, which addresses can reach the app, and the logo's upload and what's typed onto a PDF |
| [testing.md](specs/testing.md) | The type checks, tests, code checks, hooks, subagents and CI, and which tests cover which requirements |
