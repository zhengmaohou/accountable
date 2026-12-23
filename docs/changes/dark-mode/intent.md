# Intent: dark mode

## Problem

Accountable only has a light mode, and some people prefer a dark screen.

## Proposed outcome

A dark mode with a toggle on every page, across every section.

## Constraints

- Light mode stays the default, and the app remembers the choice.
- Light mode looks exactly as it does today, apart from the toggle.
- Colors stay in one place, as tokens, with no scattered overrides.
- Text in dark mode meets the same contrast rules as spec.md. That includes its exception: small white text on the large Cerulean and Raspberry fills keeps the exact brand colors in both modes. All other text in dark mode meets 4.5:1.
- Charts, dialogs and messages follow the mode too.
- Stages keep their colors in both modes, except Won. In dark mode, Won and the deals won bars change from Midnight to Sea Mist `#CDD8DB`, with Midnight text, because Midnight nearly disappears on the dark surfaces.
- The toggle is a single moon or sun icon button at the right of the top bar, just before today's date, with a label for screen readers.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Following the device's own dark mode setting.
- A layout for phones.

## Success criteria

1. npm run check passes.
2. A new end-to-end test proves that the toggle works and is remembered after a reload.
3. The dashboard and the pipeline match the project owner's mockups of both modes, saved in docs/changes/dark-mode/.
