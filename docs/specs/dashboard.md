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
- **H10.** Other areas can add to the dashboard below its own part, such as what customers owe, in the order `App.tsx` gives them. The dashboard's own part still fills the window, so the page scrolls to what they add. An area names the section its part goes under, and parts given the same name share one section and its one heading, so several areas can fill a section without any of them knowing of the others. There's one section, Money, and it has three parts. Cash flow comes first: the money in and out and the balance for each of the last 12 months, and the forecast for the next three ([CF1 to CF17](cash-flow.md#cash-flow)). The bills area's follows: what we owe, the bills due in the next 30 days and spending by category ([BL20 to BL24](bills.md#the-dashboards-money-section)). The invoices' comes last: what customers owe, how much of it is overdue and how late, and the payments received in each of the last 12 months ([IN29 to IN32](invoices.md#on-other-pages)). Each part's figures come from its own area's route, not the dashboard's, so the dashboard's reply and its speed are as they were, and a part that can't be read says so in its own place and leaves the others showing. H1 to H9 are about the dashboard's own part, so its summary line and figures don't count bills, invoices or cash.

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

The right column is 396px wide and the left takes the rest, with 12px gaps. Under the revenue chart, the strip holds Open pipeline, Expected revenue and the pipeline band. The bottom row gives Deals won about 40% of the width and the funnel about 60%.

In this narrow column, a follow-up shows its action and a link to its contact or deal, with the organization left out. An activity shows the link and the time on its second line.

### Money section

Money is the one section other areas add (H10), and three areas fill it. It starts below the dashboard's own screen, so the page scrolls to it, and keeps the dashboard's 20px at each side and its 12px gaps. It's taller than one window at 1440 by 900, so the page scrolls on through it. The heading and the whole of Cash flow are in the window together once scrolled to, and so are the bills' part and the invoices' together.

```
Money

+-------------------------------------------------------------------------------------------------------------+
| Cash flow                                                                                                   |
|                                                                                                             |
+-------------------------------------------------------------------------------------------------------------+
+-------------------------------------------------------------------------------------------------------------+
| What we owe             Overdue                 Due in the next 30 days                                     |
+-------------------------------------------------------------------------------------------------------------+
+-----------------------------------------------+ +-----------------------------------------------------------+
| Bills due in the next 30 days                 | | Spending by category                                      |
+-----------------------------------------------+ +-----------------------------------------------------------+
+----------------------------------------------------------------+ +------------------------------------------+
| Customers owe                                                  | | Payments received                        |
+----------------------------------------------------------------+ +------------------------------------------+
```

The heading, Money, is the dashboard's own: one for the section, set as a page title, though it's a heading one level below the page's. Under it come cash flow, then the bills' part and then the invoices', 12px apart, each drawn by its own area and described in its file: the chart with its forecast in [cash-flow.md](cash-flow.md#cash-flow-panel), the three figures and the two charts in [bills.md](bills.md#money-section), then Customers owe and Payments received in [invoices.md](invoices.md#money-section). Each panel's name is a heading one level below Money. If one area's figures can't be read, its part says so in its place and offers Try again, and the other parts still show.
