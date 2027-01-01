## UI check of http://localhost:5173

Checked:
- **Accounting pages:** all four at 1440 by 900 in light and dark, each opened directly and refreshed. `/accounting` and the top bar's Accounting link both open Profit and loss.
- **Links and titles:** current link, hover, keyboard focus ring, Enter, back, and the tab title after clicking between pages.
- **User menu:** open on Profit and loss, in light and dark.
- **Top bar:** 1280 by 720, and 1440, 1679 and 1680 by 900, in both modes. I measured it on Dashboard, Organizations, Contacts, Deals, Pipeline, Products, Quotes, Invoices, Bills, Aged balances and Company settings.
- **Not checked:** the sign-in screen's design (I only used it to sign in as Alex Rivera), record pages and search results.
- **State left behind:** signed in, in light mode as I found it. No theme had been saved before; "light" is now saved in this browser. No records were changed.

Screenshots, all in `/home/runner/work/accountable/accountable/.playwright-mcp/`:
- **Accounting pages:** `profit-and-loss-light-1440.png`, `profit-and-loss-dark-1440.png`, `balance-sheet-light-1440.png`, `balance-sheet-dark-1440.png`, `journal-light-1440.png`, `journal-dark-1440.png`, `aged-balances-light-1440.png`, `aged-balances-dark-1440.png`
- **Hover, focus and menu:** `profit-and-loss-hover-light-1440.png`, `profit-and-loss-focus-light-1440.png`, `profit-and-loss-focus-dark-1440.png`, `profit-and-loss-menu-light-1440.png`, `profit-and-loss-menu-dark-1440.png`
- **Dashboard widths:** `dashboard-light-1280.png`, `dashboard-light-1440.png`, `dashboard-light-1679.png`, `dashboard-light-1680.png`, `dashboard-dark-1280.png`, `dashboard-dark-1440.png`, `dashboard-dark-1679.png`, `dashboard-dark-1680.png`
- **Organizations widths:** `organizations-light-1280.png`, `organizations-light-1440.png`, `organizations-light-1679.png`, `organizations-light-1680.png`, `organizations-dark-1280.png`, `organizations-dark-1440.png`, `organizations-dark-1679.png`, `organizations-dark-1680.png`
- **Aged balances widths:** `aged-balances-light-1280.png`, `aged-balances-light-1679.png`, `aged-balances-light-1680.png`, `aged-balances-dark-1280.png`, `aged-balances-dark-1679.png`, `aged-balances-dark-1680.png` (the 1440 ones are listed above)

Some Dashboard screenshots caught the revenue chart while it was still drawing in, which is expected on load. I retook `dashboard-light-1280.png` after it finished, and it draws completely.

### Broken

None.

### Off-brand

None.

### Nits

None.

### Looked right

- **Profit and loss:** the title, four links, one panel and sentence match J15 and the Accounting screen in both modes; the tab reads "Profit and loss | Accountable".
- **Balance sheet:** the wording matches J15, its link is marked current, and the tab title is right in both modes.
- **Journal:** the wording matches J15, its link is marked current, and the tab title is right in both modes.
- **Aged balances:** the wording matches J15, its link is marked current, and the tab title is right in both modes.
- **Links between the pages:** the current one is a semibold pill in the panel color, and hover gives the panel color. The focus ring is 2px Cerulean (`#118AB2` in light, `#4CB3D6` in dark).
- **Data and console:** the Accounting pages requested only `/api/me` and `/api/meta`, which the app shell uses, so no report data is read. There were no console errors or warnings, and no requests outside localhost.
- **Fonts and colors:** computed styles show Instrument Sans at the specified sizes, and JetBrains Mono is loaded. The page, panel, ink and muted ink colors I read match the tokens.
- **Top bar layout:** at all four widths the ten sections sit on one line, with nothing clipped, overlapping or scrolling sideways. The current section is highlighted, and Company settings highlights none.
- **Top bar breakpoint:** up to 1679px there are no icons, 6px label padding and a 160px search box. At 1680px there are ten icons, 12px padding and a 180px search box.
- **Top bar room at 1280:** there is about 57px free between Accounting and the search box. The test browser has no visible scrollbar and today's date is short (Jan 1). By calculation, a 15px scrollbar and the widest date would still fit.
- **Dashboard and Organizations at 1280:** the page headers sit clear below the bar, and the new bar doesn't disturb either page.
- **User menu:** it opens under the initials with name, email, the three themes, Company settings and Sign out, and reads clearly in both modes.
