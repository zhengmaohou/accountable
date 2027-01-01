## UI check of http://localhost:5173

Checked: the branch `aged-balances` only, signed in as Alex Rivera.

- **Aged balances:** both views in light and dark at 1440 by 900 and 1280 by 800.
- **Menu and dashboard:** the menu and the dashboard in light and dark at 1440 by 900.
- **State left:** Light mode, still signed in, and no records changed.

Screenshots are in `.playwright-mcp/`:

- **Customers, 1440:** `aged-customers-current-1440.png`, `aged-customers-open-light-1440.png`, `aged-customers-dark-1440.png`, `aged-customers-open-dark-1440.png`
- **Suppliers, 1440:** `aged-suppliers-light-1440.png`, `aged-suppliers-keyboard-light-1440.png`, `aged-suppliers-keyboard-dark-1440.png`
- **Tooltips, 1440:** `aged-tooltip-first-light-1440.png`, `aged-tooltip-last-light-1440.png`, `aged-tooltip-last-dark-1440.png`, `aged-suppliers-tooltip-dark-1440.png`
- **Past day and empty, 1440:** `aged-past-day-light-1440.png`, `aged-past-day-open-light-1440.png`, `aged-empty-suppliers-light-1440.png`, `aged-empty-customers-light-1440.png`, `aged-empty-dark-1440.png`
- **1280:** `aged-customers-light-1280.png`, `aged-customers-dark-1280.png`, `aged-customers-full-dark-1280.png`, `aged-customers-open-dark-1280.png`, `aged-suppliers-light-1280.png`, `aged-suppliers-dark-1280.png`, `aged-tooltip-last-light-1280.png`, `aged-tooltip-last-dark-1280.png`
- **Menu, dashboard and links:** `menu-light-1440.png`, `menu-dark-1440.png`, `aged-from-menu-light-1440.png`, `dashboard-light-1440.png`, `dashboard-dark-1440.png`, `dashboard-money-dark-1440.png`, `bill-from-aged-light-1440.png`
- **Scratch shot:** `aged-debug.png`, taken while fixing my own test script; ignore it.

### Broken

None.

### Off-brand

None.

### Nits

1. **Aged balances, date field (specific to this change):** entering a later day, such as 03/01/2027, while viewing Sep 30, 2026 leaves that later date in the box, but the figures and address stay on Sep 30. The box then disagrees with the table. J3 says the picker takes no later day. I confirmed this by setting the field from a script and reading its value and the totals, not by typing, and have no screenshot of it.

### Looked right

- **Customers view:** rows are ordered by oldest money, each row's parts and the totals row agree, and open invoices list earliest due first. Days are blank for items not yet due, and several rows stay open at once.
- **Suppliers view:** the same holds. Wayfarer Travel's five bills add up to its $6,351.64, with money in all five parts. Changing view closed the open row.
- **Past day:** Sep 30, 2026 gave correct days and parts for that day. The date stayed after a reload, and after going to Bills and back. The view switch replaces the address rather than adding a history entry.
- **Bad dates and empty states:** a future or impossible date in the address fell back to today and was dropped. An emptied field left the figures as they were. Both views showed their "nothing owed on Jan 1, 2020" message. The today versions of those messages can't be reached with this data.
- **Links:** an invoice, a bill and "Organization's page" each opened the right record.
- **Bars and tooltips:** lengths follow the totals, colors match the part tokens in both modes, and empty parts aren't drawn. Tooltips on the last row open upward and stay clear of the totals row. No part in this data is small enough to test the 4px minimum.
- **Keyboard:** Tab reaches each name with a visible focus ring, and Enter and Space open and close it. The links inside an open row are reachable.
- **1280 by 800:** there is no sideways scroll or cut-off text, with rows open or closed. The page scrolls down when rows are open, as expected.
- **Fonts and surfaces:** Instrument Sans and JetBrains Mono load, panels and page use the token colors, and dark mode is consistent.
- **User menu:** Accounting and Aged balances sit above Theme in both modes. Aged balances takes focus first, the arrow keys move through the themes, and Enter opens the page.
- **Dashboard, How late:** the five part colors match the spec in both modes, and its amounts match the Aged balances totals row.
- **Dashboard, bill figures:** What we owe is $28,458.94 on 12 bills, matching the suppliers total. Overdue is $9,251.77 on 5 bills, the sum of the four late parts. The next 30 days show $19,207.17 on 7 bills, equal to Not yet due.
- **Console and network:** there were no console errors or warnings, no failed requests in the light-mode network log, and nothing loaded from outside the computer on the page I checked for that. I did not force a failed read.

---

Since this report: the nit above is fixed. A later day typed into the box now gives way to the day shown on leaving it, which a unit test covers. ui-check wasn't run again after that fix.

## Second run, on January 1, 2027, with the books and the balance sheet merged in

Checked: both views in light and dark at 1440 by 900 and 1280 by 800, today, on Sep 30, 2026 and on an empty day, plus the four Accounting pages, the menu and the dashboard in both modes at 1440 by 900. Screenshots: `.playwright-mcp/aged-2027-01-01/`, which git ignores.

Broken: none. Off-brand: none.

Nits:

1. **An open row's "127 days" was all in JetBrains Mono**, the word included, and sat slightly higher than the words beside it. **Fixed.** Only the number is in JetBrains Mono, and everything on the line shares a baseline.
2. **Dark mode's 1 to 30 days color is faint on the panel**, at about 1.5:1. Left: it's the color [visual-design.md](../../specs/visual-design.md#stage-chip-and-chart-colors) sets, and the part's name and amount are always written out.
3. **The view switch's other button is a box, where the Bills filter's are plain.** Left: the spec asks for a secondary button.
4. **The bar's tooltip leads with the total, with no "Total" label.** Left: every chart's tooltip leads with its value.

Looked right: every total, part, row and order matched figures worked out from the database, Balance sheet's Receivable and Payable equal the two totals, and How late's colors and amounts match. There were no console errors, and nothing loaded from outside the computer. A later date typed into the box gives way to the day shown, as fixed after the first run.
