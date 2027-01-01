# Spec: Dashboard

Part of the [spec](../spec.md), which has the summary, the terms, the quality rules and the index of every area file.

## Dashboard

- **H1.** A one-line summary gives the overdue follow-ups and late deals, such as "6 follow-ups overdue and 5 deals running late."
- **H2.** Four headline figures appear, each linking to where the detail lives. The won figures link to Deals showing Won deals only (T10).

| Figure | Beside it |
|---|---|
| Revenue won this month | Last month's revenue won |
| Deals won this month | Last month's deals won |
| Open pipeline (total value of open deals) | Number of open deals |
| Expected revenue | As a percentage of the open pipeline |

This month's figures sit beside last month's rather than showing a percentage change, because early in a month any percentage would look like a collapse.

- **H3.** A **pipeline band** shows the four open stages as blocks sized by value, each with its name, value and deal count. It links to the Pipeline.
- **H4.** A **line chart** shows revenue won per month, and a **bar chart** shows deals won per month. Both cover the last 12 months including the current one, with months of no wins shown as zero. The current month is marked as "so far". There's no date filter.
- **H5.** A top-down **sales funnel** shows how much value has reached each stage, narrowing from New at the top to Won at the bottom, with the percentage carried forward from the stage before. It covers every deal there has ever been. A deal counts for every stage up to the furthest one it has been in, even if it skipped some, and moving back doesn't remove it. A lost deal counts up to the furthest stage it reached before it was lost, and every deal counts for New. Won is the last step, so Lost isn't on the funnel.
- **H6.** **Follow-ups** lists every follow-up not yet done: overdue ones first, oldest first, then upcoming ones by date. Each shows what it's about, its date, a link to its contact or deal, and a tick box to mark it done. Overdue ones carry an Overdue chip. The panel's heading shows how many are overdue and upcoming, and the panel scrolls if the list is long.
- **H7.** **Recent activity** lists the 10 newest activities and stage changes, leaving out anything dated in the future. Each links to its contact or deal.
- **H8.** Every chart and list has a designed empty state, and nothing divides by zero.
- **H9.** Each of the five questions in the [Problem](../spec.md#problem) can be answered within two clicks of the dashboard: which companies we deal with, who our contacts are, what's in the pipeline, what happened last with a customer and what needs doing next.
- **H10.** Other areas can add to the dashboard below its own part, such as what customers owe, in the order `App.tsx` gives them. The dashboard's own part still fills the window, so the page scrolls to what they add. An area names the section its part goes under, and parts given the same name share one section and its one heading, so several areas can fill a section without any of them knowing of the others. A part can take the section's full width. The rest sit side by side, in equal columns, in the order given. There's one section, Money, and it has three parts. Cash flow comes first, across the full width: the money in and out and the balance for each of the last 12 months, and the forecast for the next three ([CF1 to CF17](cash-flow.md#cash-flow)). Under it are two sides, one for each direction money is owed in. The invoices' is at the left: what customers owe us, how much of it is overdue and how late, and the payments received in each of the last 12 months ([IN29 to IN32](invoices.md#on-other-pages)). The bills' is at the right: what we owe suppliers, how much of it is overdue, the bills due in the next 30 days, and spending by category ([BL20 to BL24](bills.md#the-dashboards-money-section)). Each part's figures come from its own area's route, not the dashboard's, so the dashboard's reply and its speed are as they were, and a part that can't be read says so in its own place and leaves the others showing. H1 to H9 are about the dashboard's own part, so its summary line and figures don't count bills, invoices or cash.

## Screens

### Dashboard

Everything of the dashboard's own fits on one screen at 1440 by 900, so what needs doing next is always in view when the page opens. What other areas add (H10) comes below that screen, and the page scrolls to it: the [Money section](#money-section) is all there is. With nothing added, the page only scrolls on windows under 760px tall. Follow-ups and Recent activity each scroll by themselves.

The revenue chart is the one bold thing on this screen: a large figure over a solid Sea Green area that runs to the panel's edges. Everything around it stays quiet.

```
+---------------------------------------------------------------------------------------------------------------------+
| Accountable  [Dashboard]  Organizations  Contacts  Deals  Pipeline  Products  Quotes  [Search ]  Oct 31, 2026  (AR) |
+---------------------------------------------------------------------------------------------------------------------+
Dashboard   6 follow-ups overdue and 5 deals running late.

+---------------------------------------------------+ +-----------------------+
| Revenue won in October                      $100k | | Follow-ups            |
| $84,500                                           | |   6 overdue, 10 upcoming
| September $72,000                                 | | [ ] Send revised quote|
|        solid Sea Green area under the line        | |     Overdue    Oct 12 |
+---------------------------------------------------+ |                       |
| Open pipeline  Expected revenue  [New|Qual|Pro|Neg] | +-----------------------+
+---------------------------------------------------+ | Recent activity       |
| Deals won in October 6  | Sales funnel            | | Moved from Proposal   |
| bars for 12 months      | top-down, with values   | |   to Negotiation      |
+-------------------------+-------------------------+ +-----------------------+
```

The right column is 396px wide and the left takes the rest, with 12px gaps. Under the revenue chart, the strip holds Open pipeline, Expected revenue and the pipeline band. The bottom row gives Deals won about 40% of the width and the funnel about 60%, but Deals won is never under 348px, so that at 1280 its heading stays on one line in every month, with counts of up to two digits. The funnel's caption, "Value reaching each stage, and share carried forward", stays whole beside it, with a scrollbar on the page too.

In this narrow column, a follow-up shows its action and a link to its contact or deal, with the organization left out. An activity shows the link and the time on its second line.

### Money section

Money is the one section other areas add (H10), designed as a whole and filled by three areas. Cash flow runs across the top. Under it, what customers owe us is on the left and what we owe suppliers on the right, so the two can be read against each other. It starts below the dashboard's own screen, so the page scrolls to it, and keeps the dashboard's 20px at each side and its 12px gaps. It's taller than one window at 1440 by 900, so the page scrolls on through it. The heading and the whole of Cash flow are in the window together once scrolled to, and so are the four panels under it.

```
Money

+-----------------------------------------------------------------------------------------------------------+
| Cash flow                                                                                                 |
|                                                                                                           |
+-----------------------------------------------------------------------------------------------------------+
+----------------------------------------------------+ +----------------------------------------------------+
| Customers owe us                                   | | We owe suppliers                                   |
| $18,742.50  $6,480.00 overdue on   9 unpaid        | | $18,420.55  $2,310.00 overdue on   9 unpaid        |
|             5 invoices             invoices        | |             3 bills                bills           |
| How late it is                                     | | Due in the next 30 days  $9,870.00 on 5 bills      |
|   []                                               | |            []                                 $4k  |
|   []       []                 []         []        | |   []       []         []        []            $2k  |
| Not yet   1 to 30   31 to 60  61 to 90  Over 90    | | Today    Nov 7    Nov 14    Nov 21    Nov 28       |
+----------------------------------------------------+ +----------------------------------------------------+
+----------------------------------------------------+ +----------------------------------------------------+
| Payments received                                  | | Spending by category                               |
| $9,410.00 in October          September $14,205.50 | | $3,995.78 in October           September $5,744.00 |
|                                                    | | Software  Contractors  Travel  Office  ...         |
|  12 bars                             so far   $20k | |  12 bars, stacked by category        so far   $10k |
|  Nov Dec Jan Feb Mar Apr May Jun Jul Aug Sep Oct   | |  Nov Dec Jan Feb Mar Apr May Jun Jul Aug Sep Oct   |
+----------------------------------------------------+ +----------------------------------------------------+
```

The heading, Money, is the dashboard's own: one for the section, set as a page title, though it's a heading one level below the page's. Under it comes Cash flow, one panel across the full width, 380px tall and described in [cash-flow.md](cash-flow.md#cash-flow-panel). 12px below that are four panels of one size, 340px tall and half the width each. Each panel's name is a heading one level below Money, and a chart's name inside a panel is one below that.

The two sides are built alike:

- **The top panels** say what's owed, and when. Each leads with its total in JetBrains Mono at the headline figure size, as a link, then how much of it is overdue and on how many, as an underlined link. The number unpaid is at the right in muted ink. With something owed and none of it late, "None overdue" takes the link's place in muted ink. Under that comes a chart with its own small heading: how late customers' money is, and which bills are due in the next 30 days.
- **The bottom panels** say what has moved. Each leads with this month's total at the headline figure size, such as "$9,410.00 in October", with last month's at the right in muted ink. Under it comes a bar for each of the last 12 months. The two charts have the same months, the same four grid lines at the same height, and a money axis at the right. Each axis tops out at a round figure for its own chart, so the axes can differ, and bars are compared across the two by their axes and not by their height alone.

What each side counts, and its own chart, are in its area's file: [invoices.md](invoices.md#money-section) for the left and [bills.md](bills.md#money-section) for the right. The charts follow [Charts](visual-design.md#charts). If one area's figures can't be read, its part says so in its place and offers Try again, and the other parts still show.
