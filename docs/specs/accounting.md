# Spec: Accounting and aged balances

Part of the [spec](../spec.md), which has the summary, the terms, the quality rules and the index of every area file.

Accounting holds one page so far, Aged balances. Accountable keeps no ledger, so the page works from the invoices, their payments and the bills.

## Aged balances

- **J1.** Aged balances shows who owes the business money and for how long, and whom the business owes. It's at `/accounting/aged-balances`, reached from Accounting in the menu ([N7](shell.md#app-shell)). It only reads: nothing on it changes a record.
- **J2.** It has two views, chosen by a switch: **Customers owe us**, the open one to start with, and **We owe suppliers**.
- **J3.** A date picker, labeled **Balances on**, shows the balances as they stood at the end of that day. It starts on today, and takes no later day: one typed into it gives way to the day shown on leaving the box. The view and an earlier date are kept in the address, as `view=suppliers` and `date=2026-11-30`, so refresh, back and forward keep them (N2). With today chosen, the address has no date, so the page follows the day as it changes. A date in the address that isn't a real day, or is after today, shows today's balances and is dropped from the address. An emptied or half-typed date leaves the page as it was.

## What counts on a day

- **J4.** What a customer owes on a day is each invoice issued on or before that day, its total less the payments dated on or before it. Drafts never count, and nor does a void invoice, on any day, even one before it was voided.
- **J5.** What we owe a supplier on a day is each bill dated on or before that day that wasn't paid by then: unpaid now, or with a paid date after the day. A bill paid on the day no longer counts.
- **J6.** The records are read as they are now. A payment or a bill since deleted isn't there, an edited bill shows its new figures on every day, and a bill since marked unpaid is owed on every day from its bill date.
- **J7.** An invoice or a bill with nothing owed on the day isn't listed, nor is an organization with nothing owed. A customer's money is listed under the organization the invoice was issued to (V11). One organization can appear in both views, and its two amounts are never netted off.
- **J8.** With today chosen, what customers owe equals Owed to us on the dashboard (V29). What we owe equals the dashboard's What we owe (E21) less any unpaid bill dated after today, which isn't owed yet.

## The five parts

- **J9.** Money is aged by its due date. The days past due are the days from the due date to the chosen date, and each invoice or bill falls whole, at what's owed on it, in one part:

| Part | Days past due |
|---|---|
| Not yet due | 0 or less, so one due on the chosen date is here |
| 1 to 30 days | 1 to 30 |
| 31 to 60 days | 31 to 60 |
| 61 to 90 days | 61 to 90 |
| Over 90 days | 91 or more |

- **J10.** An organization's five parts add up to its total, and the totals row adds up the organizations, part by part. The backend works all of it out in whole cents, exact however large it gets.
- **J11.** The list starts with whoever has the oldest money outstanding: by the earliest due date among the organization's open invoices or bills, then the larger total, then the name, ignoring case.

## The page

- **J12.** Each organization's row has its name, a horizontal bar of its parts, the amount in each of the five parts, and its total. The bar runs from Not yet due at the left to Over 90 days at the right, in the [part colors](visual-design.md#stage-chip-and-chart-colors), and its length is its total against the largest total in the view. A part too small to see at that scale is drawn 4px long, and an empty part isn't drawn. A part with nothing in it shows $0.00 in muted ink. Pointing at a bar shows the organization's name, each part's name, swatch and amount, and the total.
- **J13.** Clicking an organization's row, or pressing Enter or Space on its name, opens its open invoices or bills under the row, and closes them again. Several can be open at once. They're listed with the earliest due date first, each with its number, which opens its page, its issue date or bill date, its due date, its days past due (left empty while it isn't yet due), its part, and what was owed on it on the chosen date. Above them is a link to the organization's page. Changing the view closes them all.
- **J14.** With nothing owed on the chosen date, there's no table or totals row. The page says "Nothing owed to us." or "We owe nothing.", and for an earlier date, "Nothing was owed to us on Nov 30, 2026." or "We owed nothing on Nov 30, 2026."
- **J15.** The page reads its figures again when the day changes, as the dashboard does. A read that fails is handled as in N6. At the limits in Q1, its data arrives in under 200ms and the page opens in under a second.

## Screens

### Aged balances page

The title is Aged balances. Under it, on one line, are the switch at the left and Balances on, with its date input, at the right. The switch is two buttons side by side, the chosen one in Sea Green with Midnight text and the other a secondary button, each saying whether it's pressed.

Below is one table on a panel. Its columns are Customer or Supplier, then the bar, with no visible heading, then Not yet due, 1 to 30 days, 31 to 60 days, 61 to 90 days, Over 90 days and Total. Each part's heading has its swatch beside its name, which is the chart's legend. Amounts are in JetBrains Mono at the right of their column, with their cents, and totals are semibold. All of it fits at 1280px wide. The totals row, labeled Total, sits at the bottom, set apart by the page color, with no bar and no line above it.

```
| Aged balances                                                                   |
| [Customers owe us] [We owe suppliers]                  Balances on [12/31/2026] |
|---------------------------------------------------------------------------------|
| Customer      |          | Not yet due | 1 to 30 | 31 to 60 | ... | Total       |
| Ironwood      | ▇▇▇▇▇▇   |       $0.00 |   $0.00 |    $0.00 | ... |  $9,800.00  |
|   Organization's page                                                           |
|   INV-0012  Issued Aug 1  Due Aug 31  122 days  Over 90 days         $9,800.00  |
| Harbor & Pine | ▇▇▇      |   $4,200.00 |   $0.00 | $1,100.00| ... |  $5,300.00  |
| Total         |          |   $4,200.00 |   $0.00 | $1,100.00| ... | $15,100.00  |
```

Each bar is 10px tall with 4px rounded ends and 2px gaps in the panel color between parts, built with Recharts, as the dashboard's charts are, with the same tooltip. The bars are hidden from screen readers, because the row's cells say the same. A row that opens has a chevron before its name, which points down while it's open.
