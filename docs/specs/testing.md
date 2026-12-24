# Quality and testing

Part of the [Accountable spec](../spec.md). Its index says which file holds each requirement code, such as S1.

## Quality

- **Q1.** With `npm run dev`, at 1,000 contacts, 500 deals and 5,000 activities: the dashboard's data arrives in under 200ms, a table opens in under a second, a table's search updates within 100ms of a keystroke, the top bar's results arrive within 200ms of a pause in typing, and dragging a card stays smooth, meaning no task longer than about 250ms, which leaves room for cards to slide apart during a drag. There's no set limit on Render, where the free plan and the trips to Supabase decide.
- **Q2.** No errors in the browser's console, on any screen, at any time.
- **Q3.** All controls can be reached by keyboard, with a visible focus ring. Animations respect the system's reduced motion setting.
- **Q4.** Chrome is the one supported and tested browser. Safari and Firefox may work, but nobody has checked.
- **Q5.** Every unit test runs in under a second on the project owner's computer, because CI's machine is much slower. The summary that ends `npm test` lists any that took longer. It doesn't fail the run, because the time depends on the machine.

## Testing

`npm test` runs the type checks, tsc on the frontend, because Vite doesn't check types, and ty on the backend, then all three layers, and uses databases of its own. `scripts/checks.mjs` picks the database path once and passes it down. Pytest and Playwright refuse to start without it, or with a path inside `data/`, so a test can never wipe real data.

**No Supabase:** the tests run in [local mode](sign-in.md#backend), so none needs a setting or a password, and none can reach Supabase, whether or not the settings are in place. The few backend tests of what happens outside local mode use invented settings and make their own signing key. Frontend tests of the email and password form use a stand-in for Supabase. So nothing automatic runs against Postgres: `npm start` is how that's checked, [by hand](#by-hand).

**Backend (pytest)**, on a fresh temporary database each test:

- Every row of the stage rules, with today's date fixed, including hand-set probabilities and blank main contacts
- Delete outcomes and the counts in `delete-impact`
- Required fields, and the rules on blank links
- Dashboard figures against a small dataset with known answers, including month boundaries, an edited close date and a reopened deal
- The funnel, including skipped stages, a deal moved backwards, a lost deal and a deal added at Won
- All three timelines, with no duplicates
- Sample data meets every line of M3, including when seeded on the 1st of a month
- An emptied database stays empty after a restart
- Migrations build the same tables as `tables.py`, and turn on row-level security for every one on Postgres
- Every route the app has gets the security and bad-input checks, taken from the app's own list of routes, and refuses a request with no sign-in
- Tokens: a good one, and ones that are out of date, altered, signed with another key or a weaker method, anonymous, or from another project
- Local mode ignores the Supabase settings and won't start on Render, and outside it the made-up teammates are refused and a missing setting stops the start
- `npm run seed` and `npm run empty` change the local file even with the Supabase settings in place
- Who added and last changed each record, for every change listed in U12 and the ones that don't count
- Late deals, close dates and the dashboard's months at times when the date in New York and in UTC differ, and when the clocks change
- Search, including accents, `%` and `_`, the order of results and the counts
- The built app's pages: known files, unknown addresses, unknown API addresses and addresses that try to reach another file

**Frontend (Vitest):** money and date formatting, including dates near midnight, expected revenue and board totals using the same cases as the backend, the deal form's stage behavior, the table's search and sort, and every page, chart and the pipeline board as a user sees them, with the API stood in for by `mockApi` in `src/test-utils.tsx`. The board's tests give jsdom a plain layout, because jsdom lays nothing out, and move cards with the keyboard and the pointer. The sign-in screen, the user menu, the search box and the saved theme are tested too, including System when the device changes and a saved choice that can't be read. Today is tested with the browser in another time zone.

**Colors in one place:** `frontend/src/colors.test.ts` fails if any file in `frontend/src` other than `styles.css` names a color value, such as `#fff` or `rgba(...)`, so every color comes from a token and has a dark value. It also fails if the dark block sets a token that `@theme` doesn't have, so a misspelled one can't go unnoticed.

**Unit coverage:** `npm test` fails if the unit tests cover less than 80% of the app code. For `frontend/src` that's lines, statements, functions and branches, leaving out the tests and their helpers, `test-setup.ts` and `test-utils.tsx`. For `backend/accountable` it's lines and branches together. The end-to-end tests don't count towards it.

**Code checks:** `npm run check` runs these alongside the type checks and unit tests, then the browser tests, and fails if any of them fail. Warnings fail it too.

- Prettier on the code, settings and styles, 120 characters wide, as the code was already written. It leaves out Markdown, `docs/`, `course/`, `package-lock.json`, `.claude/` and `.mcp.json`, because their authors or their tools write them. It fails on CRLF line endings, so `.gitattributes` has git check text files out with LF, on Windows too.
- ESLint on all the JavaScript and TypeScript, with the recommended rules from ESLint, `typescript-eslint`, React Hooks and `jsx-a11y`, the last two on `frontend/src` only.
- Prettier and ESLint both leave out `.github/modernize/`, which a VS Code extension writes on some computers and git ignores.
- ruff format and ruff check on the backend, with ruff's default rules, 120 characters wide. Ruff also formats Python inside Markdown, so Markdown is left out.
- A complexity of at most 15 per function, through ESLint's `complexity` rule and ruff's C901.
- gitleaks on every commit and on the files as they are now, with gitleaks' own rules. `.gitleaks.toml` leaves out only `.env` and the Python packages in `.venv/`, which git ignores. gitleaks is a program of its own, not an npm or Python package, so it has to be installed, and the check says how if it's missing. It names the file and line of anything it finds, with the secret itself hidden.

`npm run check:quick -- --failures-only` shows only the output of the checks that fail, then the summary.

**Hooks:**

- Before each commit, lefthook formats the staged files with Prettier and ruff and adds the changes to the commit. Then it runs ESLint and ruff check on those files, tsc and ty on the whole project, and gitleaks on what's staged. It leaves out the tests, so a commit takes a few seconds. `npm install` sets it up. If a staged file also has unstaged changes on the lines formatting touches, lefthook stops the commit and leaves both as they were, rather than mix them. Commands in `lefthook.yml` have no double quotes, because lefthook cuts a command off at the first one on Windows.
- When the coding agent finishes a turn, a hook in `.claude/settings.json` runs `npm run check:quick -- --failures-only` and sends what failed back to the agent to fix. It does that once a turn: the next time the agent stops, the hook lets it, so it can't loop. The check takes about 30 seconds, so every turn ends with that wait.
- Another hook stops the agent's file tools from changing any file called `.env`, and stops any shell command that names `.env`, because a command can change a file in too many ways to tell a read from a write. It guards against mistakes. It isn't a sandbox: a command could still reach the file without naming it. If the hook itself fails, the edit or command is stopped too.

**Subagents:** the coding agent has two, in `.claude/agents/`. Both run on Sonnet, report what they find and change no code.

- `reviewer` reviews a branch or a commit with `docs/REVIEW.md` and reports its findings by severity. It has no tools that edit files. Its own hook allows only shell commands on a short list that read, such as `git diff`, `git log`, `git show` and `grep`. The hook also stops anything that could write a file or run another program, such as a redirect, `$(...)` or `git diff --output`. If the hook itself fails, the command is stopped too.
- `ui-check` opens each page of the running app with the Playwright MCP server, signed in as a made-up teammate with `npm run dev`, in both modes, and checks it against the brand skill and this spec. It has no shell and no tools that edit files. Its browser tools can save files, so its own hook stops them saving anywhere but `.playwright-mcp/`, which git ignores. If the hook itself fails, the browser tool is stopped too. Only its instructions tell it never to change a record.

**CI:** `.github/workflows/ci.yml` runs on every push, to any branch, on GitHub's Ubuntu runner. It installs gitleaks and runs it on every commit first, so a leaked secret fails the run straight away. Then it installs Node 26 and the latest uv, and runs `npm run check:quick`. That leaves out the end-to-end and speed tests, so they run only on a developer's own machine, through `npm run check` or `npm test`. It uses no secrets, and its token can only read the repo.

**End to end (Playwright Test)**, with the installed Chrome. CI doesn't run these:

- The tests run on several workers, chosen from the machine's cores and memory, and `ACCOUNTABLE_TEST_WORKERS` sets the number by hand. Each worker has its own servers, on ports from 5200 and 8800, and its own temporary database, with `reuseExistingServer` off. If they reused a server, they could attach to a running copy of the app and change real data. Tests that stop and restart the app start their own copy, on ports from 5300 and 8900.
- Every test starts signed in as Dana Brooks, from a saved sign-in, apart from the ones about signing in.
- Every test fails on any console error it didn't name in advance, and on any request to an address outside the computer. Both checks cover every tab the test opens. The second one proves the offline requirement. Tests that expect a failed request, such as the 404 behind N4, name the exact message.
- Drags use `page.mouse` with several small moves, because dnd-kit needs to see the pointer travel.
- The board shows a move before it's saved, so a test that reloads, leaves the page or reads the server after a move first waits for the server to have it.
- Tests fill and empty their database by running Python. If that fails, the error gives the exit code and everything it printed, including where Python was if it crashed.
- A stress run fills a test database to the limits in Q1 and checks the timings, taking the median of five readings. It runs last and alone, because timings need a quiet machine.
- On Windows, tests stop a copy of the app by ending all its processes, because Windows can't send it a signal. They wait for the app to exit, and ignore an error from `taskkill` itself, because some of the processes can end first. The Ctrl+C test is skipped there.
- Tests reach the app at 127.0.0.1, so a slow lookup of the name `localhost` can't stall them, and Chrome runs with `--disable-gpu`, because browsers compiling shaders side by side can hang on macOS.
- Each run leaves an HTML report, with a screenshot of each failure, in `playwright-report/main` and `playwright-report/speed`.

| Area | Requirements | Tests |
|---|---|---|
| Start and land on the dashboard | C1, C2, N1 to N5, M1 to M5 | `e2e/start.spec.ts` |
| Signing in and out, made-up teammates, added by | U1, U3, U4, U10, U11, U15 | `e2e/sign-in.spec.ts` |
| Email and password, tokens, names | U2, U5, U8 to U10, U12 to U14, U16 | `frontend/src/components/SignIn.test.tsx`, `backend/tests/test_sign_in.py`, `backend/tests/test_people.py`, then by hand, below |
| Search | K1 to K7 | `e2e/search.spec.ts`, `backend/tests/test_search.py` |
| The team's time zone | Today | `backend/tests/test_time_zone.py`, `frontend/src/lib/dates.test.ts` |
| The built app | C8 | `backend/tests/test_pages.py`, then by hand, below |
| Tables, forms, delete, reset, empty | T1 to T9, F1 to F9, D1 to D3, C3 to C6 | `e2e/records.spec.ts`, `e2e/data.spec.ts` |
| Tooltips on cut-off table text | T11 | `frontend/src/components/DataTable.test.tsx`, `frontend/src/crm/pages/Contacts.test.tsx`, `frontend/src/crm/pages/Organizations.test.tsx` |
| Filter and record pages | T6, R1 to R5 | `e2e/records.spec.ts` |
| Pipeline | P1 to P9, S1 to S6 | `e2e/pipeline.spec.ts` |
| Activities and timelines | A1 to A5, S2, H6 | `e2e/activities.spec.ts` |
| Dashboard figures | H1 to H8, S1 | `e2e/dashboard.spec.ts` |
| Five answers, two clicks | H9 | `e2e/problem.spec.ts`, then by hand, below |
| User menu, light and dark mode | N7, N8, L1 to L4, L6 | `e2e/mode.spec.ts` |
| Look and brand | Visual design, L5 | By hand, against the design reference and the dark mode screenshots |
| Layout, console, keyboard, Chrome | N3, Q2, Q3, Q4 | `e2e/quality.spec.ts` |
| Speed at the limits | Q1 | `e2e/stress.spec.ts` |
| Keeping data safe | Security | `e2e/security.spec.ts`, `backend/tests/test_every_route.py`, `backend/tests/test_security.py`, `backend/tests/test_postgres.py` |
| When things go wrong | N4, N6, F10, F11, D1, P4 | `e2e/failures.spec.ts`, `frontend/src/crm/forms/forms.test.tsx`, `frontend/src/crm/queries.test.tsx` |
| Layout rules | Layout rules | `backend/tests/test_layout.py`, `frontend/src/layout.test.ts` |

### By hand

Tests can't settle everything. The app is also used in Chrome at 1440 by 900 and 1280 by 720 the way a salesperson would, including with an emptied database, after a restart and with the network off, and each screen is compared with the design reference, in light mode and dark mode. The project owner checks that someone with no instructions can answer the five questions from the dashboard (H9), and has the final say, including on how it looks. Passing tests is necessary, but it isn't enough.

Before a change that touches the database, sign-in or the built app is merged, `npm start` is used against Supabase: signing in with a real email and password, adding, changing and deleting one record of each kind, moving a deal, searching, opening the dashboard, and signing out. After it's deployed, the same is done at the `onrender.com` address.
