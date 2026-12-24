# App shell

Part of the [Accountable spec](../spec.md). Its index says which file holds each requirement code, such as S1.

Everything here is for someone who's signed in. Signed out, there's only the [sign-in screen](sign-in.md#sign-in).

- **N1.** A top bar on every screen links to the five sections: Dashboard, Organizations, Contacts, Deals and Pipeline. It also holds the [search box](search.md), today's date and the user menu. The app opens on the Dashboard.
- **N2.** Every section and record has its own address, so refresh, back and forward all work.
- **N3.** The app is designed for 1280px wide and up, in light mode and dark mode. There's no phone layout.
- **N4.** Opening a record that no longer exists shows "This deal no longer exists" (or the matching word) with a link back to its section. So does an address that couldn't be a record, such as `/deals/abc`. An unknown address shows "This page no longer exists" with a link to the Dashboard, and keeps the top bar.
- **N5.** If the backend can't be reached, the app says so and what to check: with `npm run dev`, that Accountable is still running, and otherwise the internet connection. It keeps trying, and carries on by itself once the backend answers. It never shows a blank screen.
- **N6.** If a screen's data can't be read for any other reason, the screen says so and offers Try again. What's already showing stays, and a failed read never shows figures or an empty list as if they were real.

## User menu

- **N7.** A button with your initials (U9) opens a menu with your name and email, the theme, and Sign out. If you have no display name, your email shows once. While `GET /me` can't be read there are no initials to show, so the button shows a person icon, labelled "Your menu", and the menu holds just the theme and Sign out.
- **N8.** The menu works by keyboard: Enter or Space opens it, the arrow keys move through it and Escape closes it.

## Light and dark mode

- **L1.** The theme is Light, Dark or System, chosen in the user menu on every screen, including the pages in N4 and while the message in N5 is showing. A browser with no saved choice starts in Light.
- **L2.** The choice is remembered in this browser, so it survives a refresh, a restart and signing out, and the app opens in it with no flash of the other mode first. It belongs to the browser, not the person, so another browser starts in Light. `npm run seed` and `npm run empty` leave the choice alone, because it isn't data.
- **L3.** Dark mode covers everything on screen: the sign-in screen, panels, tables, forms, record pages, the pipeline board, every chart, dialogs, menus, picker lists, chart tooltips, messages, and the browser's own date pickers, select lists and scrollbars.
- **L4.** Switching is instant, with no reload and no fade, and changes nothing but the colors.
- **L5.** Text in dark mode meets the same contrast rules as light mode, set out in [Color tokens](design.md#color-tokens).
- **L6.** System follows the device's own setting. If the device changes while the app is open, the app changes with it.

## Screens

### Shell

A rounded bar in the panel color across the top holds the Accountable wordmark, set in Instrument Sans, then the five sections with icons and labels, then the search box, then at the far right today's date and the user menu's button. The current section is a Sea Green pill with Midnight text, in both modes. At 1280px everything fits on one line with every label showing.

The user menu's button is a 32px circle in ink with the initials in the ink-on-Won color, so it turns light in dark mode as Won does. Its label for screen readers is "Your menu, Dana Brooks". The menu opens under it on the raised surface, 240px wide, rounded like cards with a soft shadow. It holds the name in ink and the email in muted ink, then a Theme heading over Light, Dark and System, each with an icon from lucide-react and a tick beside the current one, then Sign out. Choosing a theme leaves the menu open, so the result can be seen. The parts are separated by space, not lines.

Messages appear at the bottom center, on the raised surface in ink, rounded like cards, with a soft shadow and no outline. Their icons are in ink too. The bar floats on the page background with space around it, so there's no line across the top of the page. There's no logo yet: `assets/accountable.jpg` is the course illustration.

## Frontend

- **User menu:** Radix's dropdown menu, from the `radix-ui` package the dialogs already use.
- **Connection:** any reply to an API request that isn't JSON counts as the backend not answering, whatever its status, unless it's a 204, which has no body. The dev server sends one when it can't reach the backend, and Render's loading page, shown while the service starts, isn't JSON either.
- **Light and dark mode:** every color is a CSS variable in the `@theme` block of `styles.css`, and dark mode gives the same variables their dark values under `[data-mode="dark"]` on `<html>`. Components name tokens, never a mode or a color value, so nothing but `styles.css` knows dark mode exists. The charts already take `var(--color-...)` values, so they follow along. The choice is saved in `localStorage` as `accountable-mode`, with the value `light`, `dark` or `system`. A short script at the top of `index.html` reads it, asks the browser for the device's setting if it's `system`, and sets `data-mode` and the page's `color-scheme` before anything draws. `lib/mode.ts` then listens for the device's setting changing. Vite's dev server delivers the styles through JavaScript, so for a moment there are none, and `color-scheme: dark` makes Chrome paint that moment dark rather than white. `color-scheme` also makes the browser's own date pickers, select lists and scrollbars follow the mode. If the saved choice can't be read, the app opens in light mode. Sonner's own color variables are set from the tokens in `styles.css`, in both modes.
