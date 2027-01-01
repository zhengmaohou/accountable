## UI check of http://localhost:5173

Run on 2027-01-01 against the built page. It replaces the report from before the build, which found no page to check.

Checked: `/accounting/balance-sheet`, `/accounting/profit-and-loss`, `/accounting/journal`, `/accounting/aged-balances` and the two stacked bar charts in the dashboard's Money section, signed in as Alex Rivera, at 1440 by 900, in light and then dark mode. There were no console errors or warnings, no failed requests, and nothing loaded from outside the app.

Screenshots: `.playwright-mcp/balance-sheet/`, which git ignores.

### Broken

1. **Balance sheet, both modes: the "Today" label runs past the panel's padding**, by 8px. "Feb" is about 1px past on the left. **Fixed.**

### Off-brand

None.

### Nits

1. **Balance sheet: the money axis has no $0 label or baseline**, though the spec's screen shows $0. **Fixed.** The $500k top also leaves today's bars at about half the chart. Left: it's the same round steps as every chart's axis.
2. **Balance sheet: the knob's focus ring touches the month label under it.** **Fixed.**
3. **Balance sheet: the chart is a Tab stop between the slider and the figures**, inside an element marked as an image. Left: every chart in the app is built the same way.
4. **Balance sheet, a day with a loss: the tooltip's rows don't visibly add up to its Total.** On Feb 28, 2026, -$6,932.19 is listed and counted as a positive height. **Fixed** on `balance-sheet-review`, once the owner had decided: the rows are the column's figures, and add up to its total.
5. **Entries dialog: the list has the browser's default scrollbar**, not one in the Line color. **Fixed.** The cash flow's month dialog has the same one, from before this change.

### Looked right

- **Figures:** all 12 stops balance, and Feb 28, Sep 30 and today match the API to the cent. Moving the slider makes no requests.
- **Slider keyboard:** Home, End and the arrows work, with the focus ring on the knob.
- **Bars:** each centered over its column, with the loss on the other side's bar from February to August.
- **Colors and type:** the tokens match in both modes, and both fonts are loaded.
- **Tooltips, hover and focus:** right names and amounts, nothing clipped.
- **Entries dialogs:** right titles, figures and counts for Cash, Profit to date and both totals, with focus back on the figure after Escape.
- **Profit and loss, Journal and Aged balances:** still say their report is coming soon.
- **Dashboard's Spending by category and Due in the next 30 days:** drawn properly in both modes.

Not checked: the Receivable, Payable, Tax payable and Owner's equity dialogs, the record links, and the unbalanced, empty and failed states, which the sample data can't show. The unit and end-to-end tests cover the links and those states.
