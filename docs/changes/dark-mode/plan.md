# Plan: dark mode

Builds N7 to N9 and the dark values in `docs/spec.md`. No new dependencies, and no backend changes.

## Files that change

**New**

- `frontend/src/lib/theme.ts`: reads, applies and saves the mode, with a `useTheme` hook. Falls back to light if storage is missing, blocked or holds anything unexpected.
- `frontend/src/components/ThemeButton.tsx`: the moon or sun button, with icons from lucide-react.
- `frontend/src/lib/theme.test.ts`, `frontend/src/components/ThemeButton.test.tsx`, `frontend/src/styles.test.ts`, `e2e/dark-mode.spec.ts`
- `docs/changes/dark-mode/`: `dashboard-light.png`, `dashboard-dark.png`, `pipeline-light.png`, `pipeline-dark.png`

**Color tokens and startup**

- `frontend/src/styles.css`: the new tokens, one `[data-theme="dark"]` block holding every dark value, `color-scheme`, and the dark colors for Sonner's messages.
- `frontend/index.html`: a short script in the head that sets the saved mode on `<html>` before anything is drawn.

**Components that move to the new tokens**

- Top bar and buttons: `Shell.tsx`, and the status filter in `pages/Contacts.tsx`. Their current item inherits ink today, which would turn pale on Sea Green.
- Fills: `Chip.tsx`, `Timeline.tsx`, `board/Column.tsx`, `charts/stageColors.ts`
- Floating surfaces: `ConfirmDelete.tsx`, `FormDialog.tsx`, `RecordPicker.tsx`, `board/DealCard.tsx`, `charts/ChartTooltip.tsx`
- Charts: `RevenueChart.tsx`, `SalesFunnel.tsx`. `DealsWonChart.tsx` and `PipelineBand.tsx` should follow from the tokens alone.
- Scrollbars: `pages/Dashboard.tsx`

**Existing tests and docs**

- `frontend/src/layout.test.ts`, `frontend/src/components/Shell.test.tsx`
- `docs/spec.md`: add the scrollbar thumb and the funnel's leader lines to the Link underline token's uses, and correct anything the build proves wrong.
- `docs/STATUS.md`: dark mode is done, and how to switch.

## Order of work

**Phase 1: Record today's look**

1. Run `npm run check`, so any later failure is ours.
2. Start the app on a temporary sample database and spare ports, never `data/accountable.db`. Save light screenshots of every screen, a dialog, a picker, a chart tooltip and a message to a temporary folder.

**Phase 2: Split the tokens, with no visible change**

1. Add tokens for ink on fills, text on Won, raised surfaces, the backdrop, the drop slot and the link underline. Their light values match what's used today.
2. Move the components to them, and replace the hard-coded white in the charts.
3. Compare every light screenshot with Phase 1. They must match before going on.

**Phase 3: The mode and its button**

1. Write the failing unit tests, then `theme.ts` and `ThemeButton.tsx`.
2. Put the button in the top bar after the date, and add the script to `index.html`.
3. Write the end-to-end tests for switching and remembering.

**Phase 4: Dark colors**

1. Write the failing contrast test, then add the dark block with the spec's values.
2. Color the parts that need more than a token: Sonner's messages, and the backing behind the revenue chart's money labels, which is there in both modes but only shows in dark.
3. Add the remaining end-to-end tests.

**Phase 5: Look, then finish**

1. Use every screen in dark mode at 1440 by 900 and 1280 by 720, including empty states, errors, late cards, a drag and every dialog. Fix what looks wrong.
2. Repeat the light comparison, then save the four screenshots at 1440 by 900.
3. Update `docs/spec.md` and `docs/STATUS.md`, then run `npm run check` until it passes.
4. The project owner looks at dark mode and has the final say.

## Risks

- **Light mode changes by accident.** Phase 2 touches many components. The screenshot comparisons in Phases 2 and 5 catch it. The new button is the only allowed difference.
- **The money labels' backing shows in light mode.** A white box over the Sea Green fill would change today's look, so its light value must be transparent.
- **Ink used on a bright fill gets missed.** It would turn pale on Sea Green, at 1.3:1. The end-to-end contrast test covers the elements that inherit their color.
- **A white flash on loading.** The styles arrive with the JavaScript, so the script in `index.html` must also set `color-scheme`, which darkens the blank page.
- **The storage name is in two places,** `index.html` and `theme.ts`, because the script runs before any module loads. The reload test fails if they differ.
- **Sonner has its own colors.** Our dark block must outrank its stylesheet, and an update could change its variable names. A test checks a real message.
- **The dark colors are untested by eye.** The late tint, muted text and Midnight pop-ups may need adjusting. Any change goes in `styles.css` and `spec.md` together.

## Proof

**Unit tests (Vitest)**

- `theme.test.ts`: starts light with nothing saved, even if the device prefers dark. Uses a saved choice. Ignores an unknown value. Still switches when storage can't be read or written.
- `ThemeButton.test.tsx`: shows the right icon and label in each mode, and switches by click and by keyboard.
- `styles.test.ts`: works out contrast from the values in `styles.css`. Every text pair in the spec's contrast table, the chips, and text on every stage fill meet 4.5:1 in both modes, except white on Cerulean and Raspberry.
- `layout.test.ts`: no color codes in components apart from the existing shadows, and no `dark:` classes, so the colors stay in one place.
- `Shell.test.tsx`: the button is in the top bar, after the date.

**End-to-end tests (Playwright, `e2e/dark-mode.spec.ts`)**

- The app opens in light mode when the browser prefers dark.
- The button switches to dark, the choice survives a reload, and switching back survives one too. This is success criterion 2.
- After a reload in dark mode, the page is already dark before the app's own code runs.
- The button is on all five sections, the three record pages and the missing page, and the mode holds between them.
- Switching keeps the address, including a table's search and sort.
- In dark mode, a dialog, a picker list, a chart tooltip and a message all have dark backgrounds.
- In dark mode, Won's column header and the deals won bars are Sea Mist, and text on the current section, the main buttons and the status filter is Midnight.

The existing tests in `e2e/quality.spec.ts` already cover sideways scrolling at 1280px, focus rings and console errors, so they'll cover the new button too.

**By hand**

- Light screenshots before and after match, apart from the button.
- The four screenshots are saved in this folder. This is success criterion 3.
- `npm run check` passes. This is success criterion 1.
