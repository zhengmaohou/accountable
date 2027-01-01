The MVP is built and its automated tests pass. `docs/spec.md` describes the whole product as it stands today, and `docs/TECH_STACK.md` has the stack. The MVP's intent and the build plan that was followed are in `docs/changes/mvp/`. Stage 6 is complete.

## Docs reorganized

The docs are ready for future changes. `docs/intent.md` and `docs/plan.md` moved, unchanged, to `docs/changes/mvp/`, and each later change gets its own `docs/changes/<branch name>/`. `docs/spec.md` was rewritten to describe the whole product: it now holds the problem statement and the list of what's not in Accountable yet, and the decisions from its old Concerns list, the plan's layout rules and the lasting design points from the plan's Risks are folded into the requirements and design. `AGENTS.md` points to the spec first, and `docs/REVIEW.md` flags code the spec doesn't describe. No app code changed. `e2e/security.spec.ts` now looks for the spec's new title, "Spec: Accountable", when checking that Vite won't serve `docs/spec.md`, because the old title was gone and that check could no longer fail.

## Coding standards

`docs/STANDARDS.md` holds the project owner's coding standards. `AGENTS.md` points to it, and `docs/REVIEW.md` checks every change against it.

## Code checks

`npm run check` runs Prettier, ESLint (the recommended JavaScript, TypeScript, React Hooks and accessibility rules), ruff format, ruff check, a complexity limit of 15 per function, tsc, ty and gitleaks, then everything `npm test` runs, and fails if any of them fail. `npm run check:quick` leaves out the end-to-end and speed tests, and `npm run format` fixes the formatting. `npm test` now also fails if the unit tests cover less than 80% of the app code. gitleaks has to be installed separately, and the check says how if it's missing.

Everything the checks found was fixed in the code, with no rule turned off or loosened:

- **Formatting:** Prettier and ruff format reformatted the code at 120 characters wide, as it was already written.
- **Complexity:** the deal, contact and organization forms, `api()`, the data table and the board were split into smaller functions and components. The deal form was at 42.
- **React Hooks:** the forms use `useWatch` in place of `watch`, the table's search box no longer sets state in an effect, and the board reads its refs only in effects and handlers.
- **Accessibility:** the record picker says what it opens, and the board's pick-up handlers sit on the cards instead of a plain `div`.
- **Types:** ty found 71 problems. The routes now build the reply models they say they return, updates mark an unsent field with Pydantic's `MISSING` instead of `None`, new ids come back through `RETURNING`, and FastAPI's dependencies use `Annotated`. The same 741 requests gave byte-identical replies before and after.
- **Coverage:** frontend unit coverage was 56%. New tests cover every page, the charts, the shell, the routes and the pipeline board, and it's now about 98% of lines and 95% of branches. The backend is at 99%. A slow timeline test, which timed out with coverage on, now finds its button once instead of searching the page each time.

`typescript-eslint` can't read TypeScript 7, so the root has TypeScript 6.0 for ESLint alone, and the type check still uses TypeScript 7. `docs/specs/architecture.md` has the details.

## Hooks

Three hooks run the checks without anyone having to remember them:

- **Before each commit:** lefthook formats the staged files and adds the changes to the commit, then runs ESLint, ruff check, tsc, ty and gitleaks. It leaves out the tests and takes a few seconds. `npm install` sets it up.
- **When the coding agent finishes a turn:** a hook runs `npm run check:quick` and sends any failure back to the agent, once a turn, so it can't loop.
- **Edits to `.env`:** a hook stops the agent's file tools on any file called `.env`, and any shell command that names it.

Testing them showed that gitleaks only said how many secrets it found, not where, in the hook and in `npm run check` alike. Both now name the file and line, with the secret hidden. `npm run check:quick -- --failures-only` is new: it shows only what failed, and the agent's hook sends that.

## CI

`.github/workflows/ci.yml` runs on every push, to any branch, on GitHub's Ubuntu runner. It installs gitleaks and scans every commit first, so a leaked secret fails the run straight away. Then it installs Node 26 and the latest uv, and runs `npm run check:quick`. It uses no secrets.

CI used to run `npm run check`, and the end-to-end tests took up most of each 15-minute run. It now leaves them out, along with the speed tests, so they run only in `npm run check` on your own computer. The step that uploaded the Playwright report went with them.

Running the checks on Linux for the first time found two things, both now fixed:

- **`npm run dev` could finish before the backend had stopped.** concurrently starts each server through a shell, and on Linux that shell stays in between. A stop ends the shell at once, so the script exited while the backend still held its port, for up to about 100ms. Starting again straight away said the port was in use, and one end-to-end test failed that way. Each server now starts with `exec`, so the shell becomes the server. The Mac wasn't affected.
- **There was no Playwright report to keep.** Playwright only wrote the results the summary reads, into the temporary folder, and the screenshots of any failures went with that folder at the end of each run. An HTML report with those screenshots is now kept in `playwright-report/main` and `playwright-report/speed`.

## Improving the harness

`docs/IMPROVE.md` is a short routine for Deploy, after the review fixes and before the merge. It looks back at what went wrong on the change, turns a mistake that has happened twice into a rule or a check, removes what's out of date, and ends by improving itself. `AGENTS.md` points to it.

It was first run on `dark-mode`, before that branch's review fixes, using the review's four findings, the session logs and the hook results. Two mistakes had happened more than once, and `AGENTS.md` now has a rule for each:

- **Commits:** the project owner had to say "Leave the commits to me" in three sessions, and the dark-mode plan still said to commit after each phase. The owner makes the commits, and plans don't schedule them.
- **The spec fell behind the code:** every review so far found something the spec didn't describe, and on `dark-mode` a change was noted in STATUS.md but not in the spec. Work that adds or changes behavior, a file or a test now updates the spec in the same change.

`docs/IMPROVE.md` now says where to look for what went wrong and keeps a list of mistakes seen once, so the next run can tell when one comes back. This section and the third review's open items above were brought up to date.

The second run was on `multi-user`, after the fix for the review's Important finding. It used that review, the person's messages and the Stop hook's results from the branch's nine sessions, and the agents' shell commands. Four mistakes had happened more than once:

- **Servers left running:** the owner asked for the app to be stopped on `subagents`, and twice on this branch. The `npm run dev` that the last ui-check used then ran for an hour after its session ended, until the owner had it stopped. `AGENTS.md` now says to stop every server and background command you start, and to check its ports are free.
- **What git can't give back:** on `dark-mode`, `git checkout --` wiped new code while proving a test failed. On this branch, that same `npm run dev` ran on the owner's own `data/accountable.db`, so the branch's migration upgraded it. `AGENTS.md` now says to break code from your own copy and never undo it through git, and to run the app on a temporary database unless the person asks for their own. This takes the lost-work entry out of Seen once.
- **End-to-end tests that didn't wait:** `mode.spec.ts` scrolled before the table had drawn, and several tests read the API after a move, using a wait that returns at once on a page that's already loaded. Both failed only under a full run's load. `AGENTS.md` now says to wait for the exact thing the next step needs. A lint rule could ban one kind of wait, but the first test had no wait at all, so it's a rule, not a check.
- **Spec claims no test tried:** the spec said the test summary names slow tests, that the local sign-in can't be reached from elsewhere, and that Supabase's keys are fetched at most every 30 seconds. None of those held, and no test tried them. `docs/REVIEW.md`'s spec pass now asks for the test that would catch each such claim being false.

Five mistakes seen once are now in `docs/IMPROVE.md`: `python` in a comment, slowness on a remote database, a check on a header the client sets, the Stop hook running all through a team build, and a fixable bug presented as a library's way. "Leave the commits to me" was said again in three sessions, but no agent committed, and `AGENTS.md` already says it, so nothing was added. `AGENTS.md` and the test instructions below now say `npm test` takes about four minutes, not two. `docs/IMPROVE.md` now says how to find a change's sessions, how to leave out teammate messages, where the Stop hook's failures are, and to read the agents' shell commands for what the person never saw.

The third run was on `company-settings`, after its review, which found nothing Important. It used the review, the person's messages, the Stop hook's results and the agents' shell commands from the branch's three sessions, and searched the sessions of earlier changes for the same commands. The Stop hook never failed, and the checks caught only type errors in the new code, fixed during the build. Three mistakes had happened more than once:

- **Stopping the app by name:** agents stopped `npm run dev` with `pkill -f scripts/dev.mjs` on `mvp`, `dark-mode`, `multi-user` and four times on this branch. That stops every copy of the app on the computer, the person's own and other worktrees' included. Nothing else was running each time here, but `products` started its own app 11 minutes after the last one. `AGENTS.md` now says to stop a server by its process ID. A hook could stop `pkill`, but not `kill $(pgrep ...)` and the other ways to do the same, so it's a rule.
- **Runners of their own for the end-to-end tests:** Playwright refuses to start without the database and slot `npm test` sets up, so on `mvp`, `multi-user` and this branch, agents wrote scripts of their own to run a few spec files, copying that setup. `npm run e2e -- <files>` now does it, taking Playwright's own arguments, and `AGENTS.md` says to use it. Tried on `e2e/settings.spec.ts` alone, with `-g`, and with a name that matches nothing, which fails.
- **A slow-test list from a shared run:** twice on this branch, `npm run check` listed unit tests as taking a second or more while another worktree's run was going, 1 and then 25, and the agent ran them again alone to show each was quick. The summary now says under that list when another run was busy while the unit tests ran. `scripts/test-report.test.mjs` tests it, and fails with the note taken out.

Two mistakes seen once are now in `docs/IMPROVE.md`: a message that looked like a box to type in, and a review finding the request couldn't reach. "Leave the commits to me" was said in three sessions again, and no agent committed. `docs/IMPROVE.md` now says that a change's sessions can be in more than one folder, that another copy of the repo can hold a branch with the same name, and to search earlier changes' sessions for a mistake before calling it new.

`npm run check` passes, with 3,249 tests. It ran while another worktree's tests were going, and its summary listed 23 unit tests as slow, with the new line under them.

## Dark mode

Built on the `dark-mode` branch, following `docs/changes/dark-mode/plan.md`. A round button in the top bar, just before the date, switches between light and dark mode on every screen. It shows a moon in light mode and a sun in dark mode. Light mode is the default. The choice is saved in this browser under `accountable-mode`, and a short script at the top of `frontend/index.html` applies it before anything draws, so a reload in dark mode doesn't flash light first.

- **Colors:** every color is now a token in `frontend/src/styles.css`, with the dark values in one block under `[data-mode="dark"]`. `frontend/src/colors.test.ts` fails if any other file names a color value, or if the dark block sets a token `@theme` doesn't have. Text that sat on Sea Green, Marigold or Coral by inheriting ink now names Midnight, so it stays readable when ink turns Sea Mist.
- **Messages:** they now use the brand's colors in both modes, on the raised surface with no outline. This is the one planned change to light mode besides the button. They also get the brand's focus ring, which Sonner's own styles had hidden.
- **Shadows:** a token like `--shadow-dialog` is used as `shadow-(--shadow-dialog)`, because Tailwind copies a plain `shadow-dialog`'s value into the class, and the dark value then couldn't replace it.
- **Spec change:** the contrast sweep found that error messages beside a field, in the small Alert chip's red, were 2.46:1 on a dark dialog. `docs/spec.md` now has a Raspberry text token for them: the same `#D23E62` in light mode, and `#F591A9` in dark mode, at 5.08:1.

Light mode was compared pixel by pixel with the commit before this change, on the dashboard, the three tables, the three kinds of record page, the pipeline and the Add deal dialog, at 1440 by 900 and 1280 by 720. The local `main` branch is the course's own and has no app in it, so the comparison used commit `f48c944` instead. Before the button went in, every screen was identical. At the end, the only difference was the button's 15px moon icon.

Every screen was also walked in both modes at both sizes, on a temporary database. `docs/changes/dark-mode/` holds the dashboard and the pipeline in both modes. Two things are left for the project owner to judge. In dark mode, a dragged card is the same color as the cards beneath it, as the spec says, so it stands out by its shadow alone, which shows less on the dark board. The browser's own date picker and select lists open outside the page, where screenshots can't reach, so only their `color-scheme: dark` is tested.

`npm test` now runs 1,636 tests, including 50 new ones for dark mode.

## Subagents

Built on the `subagents` branch. The coding agent has two subagents in `.claude/agents/`, and `docs/specs/testing.md` describes them:

- **reviewer** reviews a branch, a commit or a range against `docs/REVIEW.md` and reports Important findings and nits. It runs on Sonnet. A hook in its file lets its shell run only commands that read, such as `git diff`, `git log`, `git show`, `git grep`, `grep` and `sed -n 40,100p`, and stops anything that could write, such as `git checkout`, a redirect into a file or `$( )`.
- **ui-check** checks each page of the running app in the browser, with the Playwright MCP server, against the brand skill and the spec, in light and dark mode, and reports what's broken or off-brand. It runs on Sonnet. Its tool list has none to edit files or type into the app, and a hook keeps it to that list and keeps every file it saves in `.playwright-mcp/`, which git ignores.

Claude Code loads a new `.claude/agents/` folder only when a session starts, so restart it before using them. The hooks in the agents' files run only once the project folder is trusted, and not in a `claude -p` run. Both agents were started with `claude -p --agent`, which confirmed they load and that the reviewer runs on Sonnet. The hooks are tested through their scripts in `scripts/agent-hooks.test.mjs`, but neither agent has done a full run yet. `npm test` now runs 1,689 tests.

## Spec split by area

Done on the `multi-user` branch, before its design. The spec had grown past 850 lines, so it's now split by area, with the wording unchanged. `docs/spec.md` keeps the problem, what Accountable is, the terms, the quality rules and an index. The detail is in twelve files in `docs/specs/`: six product areas, each with its requirements and screen (`shell.md`, `records.md`, `deals.md`, `activities.md`, `dashboard.md`, `running.md`), and six that cover every area (`visual-design.md`, `architecture.md`, `backend.md`, `frontend.md`, `security.md`, `testing.md`). The only edits are links and words like "this file" and "below" that pointed across sections, which now name the file. `AGENTS.md` says to read `docs/spec.md` and then only the area files a change touches, and to keep every file a change affects up to date. `docs/REVIEW.md`'s spec passes cover the area files, and the reviewer and ui-check subagents read them. No code changed.

Two fixes followed. The spec and this file said ui-check runs on the session's model, but its file sets Sonnet, and both now say Sonnet. And `e2e/mode.spec.ts`'s "switching keeps what's on screen" failed once in `npm run check`: it scrolled the page straight after typing, and if the table hadn't drawn yet, the page was too short to scroll and stayed at 0. Holding back the organizations reply for 1.5 seconds made it fail the same way every time. It now waits for the first row before it scrolls, and passes with the delay in place.

## Independent review of multi-user

On 2026-11-04, the branch was reviewed against `week1day5-end`, with an emphasis on code quality and readability. `docs/INDEPENDENT_REVIEW.md` records four Important findings, reproduced with temporary tests outside the repository: a late 401 ending a newer session, a pending move restoring cached data after sign-out, ArrowDown failing to retry an open search error, and local sign-in losing its token when storage writes fail. It also records four non-blocking maintainability recommendations. The review itself changed no application code. `npm run check -- --failures-only` passed all 2,868 existing tests and the code checks in 3m 56s.

The fixes that followed. Each new test was run against the code with its fix taken out, and failed there.

1. **A late 401 could sign out a newer session.** Fixed: each sign-in begins a session with a new id, and `api()` ends the session only if the one the request went out in is still going.
2. **A pending move could put the last session's deals back.** Worse than reported: with a move pending at sign-out, the next person's first move showed the previous person's deals, because the move's saved list outlived the cleared cache. Fixed: `SignedIn` gives each session its own query cache, keyed by the session's id, in place of one cache emptied at sign-out. A late reply now lands in the old cache, which nothing reads. `queryDefaults` moved from `App.tsx` to `lib/queryDefaults.ts`, so `SignedIn` can use it without importing `App.tsx`.
3. **ArrowDown didn't retry with the error showing.** Fixed: ArrowDown always opens the list and tries a failed search again, and a held-down key joins the try already on its way.
4. **Local sign-in lost its token when storage refused it.** Fixed: `session.ts` keeps the token itself when storage can't, until the page is reloaded. Storage stays where each request reads the token, so another tab's sign-out still shows on the next request.

Nits:

1. **The import cycle:** fixed. `session.ts` no longer imports `api.ts`. The sign-in screen asks the local sign-in route for the token and hands it to `signInWithToken()`. `connectionMessage()` is a constant again, `CONNECTION_MESSAGE`.
2. **Typed authorship helpers:** not changed. The helpers are short and named for what they do, and a type for the row would have to describe SQLAlchemy rows, whose columns the type checkers can't see, so it would promise more than it checks.
3. **One Supabase stand-in:** fixed. `frontend/src/test-supabase.ts` replaces the four that differed, and its saved session and events agree, as the real client's do.
4. **The organization query:** fixed. Both halves of the union name every column, and the linked contacts and deals each have a small conversion function.

`main.test.tsx` now imports `App.tsx` up front. `test-utils.tsx` used to load the whole app by importing `queryDefaults` from it, and without that the test paid the app's loading time itself and showed in the slow-test list.

`npm run check` passes, with 2,878 tests.

## Sign-in, search and a user menu: design

On the `multi-user` branch, `docs/spec.md`, the area files and `docs/TECH_STACK.md` now describe Accountable with sign-in, search and the user menu in it, as it will be once the branch merges. Three area files are new: `sign-in.md`, `search.md` and `deploy.md`.

The build plan is in `docs/changes/multi-user/plan.md`. It splits the work into nine parts that share no files, in three phases: sign-in and the database, then search, then the user menu.

## Sign-in, search and a user menu: build

The build was done by an agent team, one agent per part of the plan, each editing only its own files, with the lead merging their work and keeping the spec and this file up to date.

- **Phase 1, sign-in and the database:** done. `npm run check` passes, 2,587 tests, and the project owner walked the shared app on Supabase from `npm start`. The run instructions below describe the local copy's sign-in and how to set up the shared app.
- **Phase 2, search:** done. `npm run check` passes, 2,830 tests. On Supabase, from `npm start`, the project owner searched with the same terms as the local copy and got the same results in the same order, and found the screens quicker after the queries were cut down: "all acceptable", with the Dashboard, at three queries, the slowest.
- **Phase 3, the user menu:** done. `npm run check` passes, 2,856 tests. The menu under your initials holds the theme, Light, Dark or System, and Sign out, and the mode button, `lib/mode.ts` and `e2e/mode.spec.ts` are gone, replaced by `lib/theme.ts` and `e2e/menu.spec.ts`. Until the app knows who's signed in, or if it can't reach the backend, the button shows a person icon and the menu still offers the themes and Sign out. `.claude/agents/ui-check.md` now signs in by choosing a made-up teammate, switches the theme with the menu, and leaves search results to the end-to-end tests.
- **Phase 4, finish:** built and checked, apart from three steps for the project owner below. The last `npm run check` passes, 2,857 tests. Its slow list names two frontend tests at 1.0 and 1.1 seconds, which take 310 and 378ms on their own: every unit layer runs at once in a full check.
  - `npm run check` with the three Supabase settings in `.env` passes, and doesn't reach Supabase: its count of statements on the app's tables, read through the Supabase MCP server, was 1,607 before a run of the backend tests and 1,607 after.
  - ui-check, on a copy from `npm run dev` with a temporary database, found nothing broken or off-brand on the sign-in screen, every page, the menu and the search box, in both modes, with no console errors and nothing loaded from outside.
  - The reviewer found no Important problems. Two of its nits are fixed: pytest now refuses to start with any of the Supabase settings set, since a by-hand run would have pointed the tests at Postgres, and making the local signing key is locked, since two first requests on a new database could race and one get a 500.
  - Known and left as they are: a key fetch that fails isn't rate-limited, so while Supabase is down a request naming an unseen key waits its full 10 seconds and others queue behind it, though it still refuses. Search fetches every match and keeps 5 in Python, fine locally but the heaviest call on Render at the limits. "Last changed by … on Aug 28, 2026" can break inside the date. The Dashboard's "Deals won in November" heading wraps at 1280 wide. The tables' search boxes use the panel color, not the page color. Long emails in the Contacts table end in "…".
  - Fixed after a later ui-check: the search box told screen readers its list was open while it was closed. cmdk sets `aria-expanded` to true on its input after any props it's given, so `Search.tsx` now sets it from whether the list shows. A new unit test fails on the code before the fix. `npm run check` passes, 2,858 tests.
  - Fixed after a later review against `week1day5-end`: the local copy decided "this computer" from the Host header alone, which the client sets, and the trusted host check always lets `localhost` through. Run as Render would run it without its settings, on `0.0.0.0` with `RENDER_EXTERNAL_HOSTNAME` set, a request over this machine's network address with `Host: localhost` listed the teammates, got a token and was signed in. The local sign-in and local tokens now also need the connection to come from a loopback address, which uvicorn takes from X-Forwarded-For only on a connection from this computer. `test_auth.py` sends the local address from four other addresses, and the tests' local clients now come from `127.0.0.1`, as the browser and Vite's proxy do. The 8 new tests fail on the code before the fix, and nothing else does. `npm run check` passes, 2,868 tests.
  - Still open from that review, for the review fixes: the trusted host check may refuse Render's health check, or a custom domain, if they arrive with another Host (unconfirmed until the first deploy). Reads on Postgres run without a transaction, so a page made of several queries, such as the Dashboard, can mix data from before and after a save. `GET /me` gives a 500, not a 401, if the person's `users` row is deleted by hand while the app runs. Its other two nits are the key fetch and search items in "Known and left" above.
  - The owner's own database is already upgraded: the session that ran the last ui-check started `npm run dev` without a temporary database, so `data/accountable.db` has been at migration `0003` since Nov 3 at 22:29, with the four made-up teammates added, and that session kept no copy from before. It still holds its 24 organizations.
  - Still to do: `npm run check` with `.env` moved aside, and a last look at the menu and Sign out on `npm start`. The check on a copy of the owner's own database can no longer show the upgrade from `0002`, unless the owner has a backup from before then.

What Phase 1 added: the `users` table and who added and last changed every record, migration `0003`, Postgres through psycopg with the row-level security check, `settings.py` choosing the copy, the token check in `auth.py` for both copies, the local sign-in routes and four made-up teammates, the sign-in screen and session in the frontend, "Added by" and "Last changed by" on record pages and timelines, `npm start`, `render.yaml`, and a local environment for every other command that leaves out the Supabase settings.

Changes to the plan and spec found during the build:

- **Times on record pages:** R6 shows when a record was added and last changed, but the agreed replies carried only who. The organization, contact and deal replies now carry `created_at` and `updated_at` too, and a record counts as changed when the two differ. So an add sets both from one moment, and renumbering a column leaves the other cards' times alone. Records from before sign-in can have their two times a moment apart, so on those a difference under a second doesn't count. `docs/specs/backend.md` says so.
- **What counts as a change (U10):** a save that alters nothing writes nothing, since the Edit dialogs send every field. A move within a column counts, and dropping a card back where it was doesn't.
- **`settings.py`** is new, and `deals.value` is a 64-bit integer, because Postgres's `integer` stops at about $2.1 billion and the API accepts up to $1 trillion. Both are in the spec.
- **Ids stop at 2,147,483,647,** the largest Postgres's `integer` holds. The API accepted ids up to 2^63, and on Postgres a bigger one would have been a 500. The frontend treats an address past the limit as a missing record without asking.
- **Display names:** Supabase's docs don't say where the dashboard's Display name column comes from. The dashboard's own code takes the first of `name`, `displayName`, `display_name`, then `fullName` and `full_name`, from the person's user metadata, and the backend reads them in the same order.
- **The 401 comes first:** the token check started as a FastAPI dependency, which runs after the body is read, so a request with no token and broken JSON got a 422. It's now a middleware, so every address under `/api` refuses anyone not signed in, whatever the body.
- **`GET /me`** lives in `auth.py`, so `users.py` never imports it and the two don't import each other.
- **Keys:** PyJWT drops Supabase's key set after 5 minutes by default (plan risk 5). The backend keeps it until a token names a key it hasn't seen, fetching at most once every 30 seconds.
- **The slow-test list:** the spec said the summary at the end of `npm test` names any unit test that took a second or more, but it didn't. It does now. Two tests it found are being cut down: a timeline test from before this branch, and a new one that paid psycopg's first import.
- **A save that fails in the shared app** now says to check the internet connection (N5), not that Accountable is still running.
- **Tests that raced:** several end-to-end tests checked the API right after a move or tick shown on screen, with a wait that returns at once on a page that's already loaded. They failed under the load of a full run. They now wait for the save's reply. Two copy tests could leave a copy of the app holding its ports when they timed out, and now always stop it.
- **Fewer queries (Phase 2):** each list, record page and timeline is now one query, and the Dashboard three, where Organizations had made 9 and Contacts and the Dashboard 5 each. Every reply is byte-for-byte what it was, checked on 1,524 replies, and `test_limits.py` caps the queries per call so they can't creep back. With the sign-in check and reads fixed in Phase 1, a screen costs about 2 round trips on Postgres, where it took 8 to 16 at the walk.
- **Search (Phase 2):** one query answers all three kinds at once, so a keystroke costs one round trip. SQLAlchemy's `autoescape` can't go with `func.lower` on the search text, so `search.py` escapes `%` and `_` itself. SQLite's `lower` is replaced with Python's, so "ÉMILE" finds "émile" on both databases. While the next search loads, the last results stay on screen (K8, new).
- **NUL in text (Phase 2):** Postgres can't store a NUL character in text, so any request body or search holding one was a 500 there, though SQLite stored it. Every text field and search's `q` now refuse it with a 422, and `test_every_route.py` sends one to every text field the app has.

`TZ` is Europe/London, the team's time zone. The Supabase project is in us-east, so the Render region is `virginia`, beside it.

The walk on Supabase so far, with `npm start` on this computer:

- **Tables and row-level security:** the first start built every table with the sample data, and row-level security is on for all seven, `alembic_version` included, confirmed through the Supabase MCP server. The security advisors list the seven tables having row-level security with no policies, which is intended, since no policies shuts the Data API out, and suggest turning on leaked password protection in Supabase Auth. The performance advisors list only unused indexes on a database nobody has used yet.
- **Nothing secret in the page:** `frontend/dist` holds the Supabase URL and the publishable key, and no database host or address. `gitleaks dir` finds nothing with `frontend/dist` in place (plan risk 9). The local signing key was tested separately and isn't flagged either.
- **Slow from London:** every screen took about 5 seconds the first time, and a rename felt slow. The cause: each API call made 8 to 16 round trips to the database, one after another. The sign-in check took a connection of its own on every request just to read the `users` row, and every read paid for a BEGIN and a ROLLBACK. From London to us-east each round trip costs about 80 to 150ms. Inside Postgres, every query took under half a millisecond. The sign-in check now remembers each person in the process, and reads on Postgres skip the transaction. Render runs beside the database, where a round trip is 1 to 2ms. The region in `render.yaml` had been `frankfurt`, which would have made every query on Render cross the Atlantic too.

## Build progress

- **Phase 1, a shell that runs:** done.
- **Phase 2, database, rules and sample data:** done.
- **Phase 3, the API:** done. At the 1,000 contacts, 500 deals and 5,000 activities limit, the dashboard's data arrives in about 22ms against a 200ms limit.
- **Phase 4, tables and forms:** done.
- **Phase 5, record pages and timelines:** done.
- **Phase 6, pipeline:** done. The first board used `@dnd-kit/sortable` and had a 241ms task at the limits, so it now has one draggable and a droppable per column, and slides the cards apart itself. The longest task while dragging into a 240-card column is about 70ms to 180ms, against the project owner's limit of about 250ms. `@dnd-kit/sortable` is gone and the spec says why.
- **Phase 7, dashboard:** done. It was checked against the mockup at both sizes with sample data, an empty database and data at the limits.
- **Phase 8, finish the build:** done.

## Compared with the chosen mockup

The app was compared with `docs/mockups/4-chosen-design.html` using Playwright, at 1440 by 900 and 1280 by 720, with the sample data seeded for the mockup's date of Oct 31, 2026. The Pipeline matches the mockup exactly. The Dashboard's layout, figures and charts match to within a pixel, and its Recent activity list holds different entries, because the mockup's are examples. Organizations, Contacts and Deals aren't in the mockup, and use the same shell, colors and type.

## Review findings

The `mvp` branch was reviewed against `main` using `docs/REVIEW.md`. `npm test` passed at the time (657 tests), so none of these were caught by a test. Each was reproduced on a throwaway copy of the app. All of them are now fixed, with tests.

### Important

1. **Other local pages could reach the data.** Vite's default CORS setting trusts localhost origins, so a page on another local port could read and change every record through `/api`, and download `data/accountable.db` through `/@fs/`. Outside websites were still blocked. (Spec: Security) Fixed: CORS is off in Vite, and it serves only `frontend/` and the packages.
2. **Show more blanked the timeline at 500 entries.** The list asked for a growing `limit`, the API caps `limit` at 500, and the 422 that followed emptied the list. (A5) Fixed: timelines load a page at a time, and a failed Show more keeps what's showing.
3. **Changing the stage overwrote a typed close date.** Moving between open stages cleared it when adding a deal and put back the saved date when editing one. (S1, F8) Fixed.
4. **Deleting the only row on the last page left an empty table with no paging.** The page number stayed in the address, so a refresh didn't help. (T5) Fixed: an address past the end moves to the last page.
5. **Overlapping moves lost their messages.** Only the latest move showed its message, and a failed first move said nothing. (P4, P8) Fixed: the messages run for every move, even after leaving the board.
6. **A failed read showed a blank page with no message.** This covered the dashboard, the tables, the pipeline, the record pages and the timelines. Fixed: each says so and offers Try again. (N6)

### Nits

1. **Bad addresses:** `/deals/abc` and very large ids showed a blank page, a very large id was a 500 from the backend, and an unknown address showed React Router's developer error page with no top bar. (N4, Q2) Fixed.
2. **Invisible save error:** an error on a field the form doesn't show, such as logging an activity on a deal that has since been deleted, showed nothing. Fixed: it shows as a message.
3. **The dashboard's won links used a text search for "won"**, so an open deal called "Wonderland rollout" appeared among the wins. (H2) Fixed: they filter on the stage.
4. **The activity delete dialog didn't name the activity.** (D1) Fixed.
5. **`components/Shell.tsx` imported from `crm/`**, which the plan's layout rules don't allow. Fixed, and a test now enforces the rule.

### Found while testing the same ideas elsewhere

Applying each failure above to other features turned up these, all fixed:

- **A failed read looked like real data:** the Pipeline showed $0 totals and Contacts showed zero counts.
- **Forms hid failed reads:** the contact form offered "No organizations match" and an Add button, the deal form's button did nothing, and a delete dialog stayed on "Checking what's linked" for good.
- **Input the backend couldn't store crashed it with a 500:** text with no valid encoding in any text field, and an activity time at the very start or end of the calendar.
- **The When box dropped the seconds:** an activity logged just now sorted below things that happened moments earlier, and any edit quietly moved its time.
- **A double click sent twice:** in Chrome, an instant double click logged an activity twice, and sent a delete twice, which could leave the dialog open with an error. Saving an organization, contact or deal was already safe.

### What the tests now cover

`backend/tests/test_every_route.py` takes the list of routes from the app, so a new route gets its checks automatically. `e2e/security.spec.ts` goes through the Vite address, because the old security tests only reached the backend. `e2e/failures.spec.ts` runs each failure across every screen it applies to.

That brought `npm test` to 1,291 tests. The new ones were also run against the code as it was before the fixes: 123 backend, 64 frontend and 54 end-to-end tests fail there. The rest pass on both, because they guard behavior that was already right.

## Second review

A second review of the `mvp` branch against `main` using `docs/REVIEW.md` found these, with all 1,291 tests passing. Each was reproduced in Chrome or with a test before the fix, and all are now fixed, with tests.

### Important

1. **A failed refresh said nothing.** A screen only reported a failed read if it had nothing to show, so the dashboard could keep showing $84,500 with $184,500 on the server. A test asserted this on all 11 screens, which is why nothing caught it. (N6) Fixed: the screen keeps what it has, says "Couldn't refresh this, so it may be out of date" and offers Try again.
2. **Two failed moves could leave a card in the wrong place.** Each failure put back a copy of the whole board, and the later copy still held the earlier move. With the backend gone, a card stayed in Won under a message saying it was back, with the wrong board total. Ticks did the same. (P4) Fixed: the board shows what the server has confirmed plus the moves still on their way, and a failed tick puts back only its own follow-up.
3. **The first load could stay blank.** Any good reply cleared the connection message without reading again what had failed, which left no message and no Try again. (N5) Fixed: whichever reply shows the connection is back, what failed is read again.
4. **Ids were reused.** Deleting the newest record freed its id for the next one, so an old address opened a different record. (N4) Fixed: the `0002` migration rebuilds every table so ids are never reused, and `data/accountable.db` picks this up by itself at the next start, keeping every row. Migrations now run in one transaction with foreign keys off, because rebuilding a table with them on deletes linked activities and blanks links.

### Nits

1. **Ticks could flicker back:** two quick ticks read everything again after the first, which brought the second back for a moment. Fixed: it reads once, after the last.
2. **Empty-looking picker:** while its list loaded, the contact form said "No organizations match" and offered Add. Fixed: the form waits, as the deal form does.
3. **Timeline paging:** a change in another window could repeat or skip an entry on Show more. Fixed: each entry shows once, and the timeline reads again if the list moved.
4. **Website checks disagreed:** the browser passed `http:example.com` and the backend refused it. Fixed: both now run the same cases from `shared/website-cases.json`.
5. **Raw SQL:** the check constraint was a SQL string. Fixed: it's a SQLAlchemy expression, and a test now enforces that.

Three smaller points from the same review are fixed too:

- **Stale error:** adding a contact from the deal form filled in the organization but left "Choose an organization" showing.
- **A card moved above itself:** an API call that moved a card across columns with itself as the place left it unplaced, tied with another card. It now goes to the end. The app can't send this.
- **The spec's file tree** now lists `test-plan.mjs`, `test-report.mjs` and `test-servers.mjs`.

`npm test` now runs 1,352 tests.

## Third review

A third review of the `mvp` branch against `main` using `docs/REVIEW.md` found these, with all 1,352 tests passing.

### Important

1. **"Today" froze in an open tab.** The top bar's date and the Late and Overdue chips read the clock once while drawing. A tab left open overnight kept yesterday's date until a full reload, and a deal due yesterday didn't show as late on the Pipeline. Reproduced in Chrome by moving the clock past midnight. (T8, P6) Fixed: `lib/useToday.ts` checks the clock every minute and whenever the window is used again, because timers stop while a laptop sleeps. The dashboard reads its figures again when the day changes, because the backend works them out for one day. The 16 new tests were also run against the code before the fix, and all but the one guarding against needless reads fail there.
2. **The fixes from the first two reviews aren't committed.** `frontend/vite.config.ts` at the last commit has neither `cors: false` nor `fs.allow`, and the `0002` migration isn't tracked, so merging the branch as committed would bring those problems back. Fixed: committed in `27c1570`.

### Nits

1. **Clear search also clears the filter:** with a status or stage filter on, it drops the filter as well as the search, though T7 only mentions the search. A test asserts this for the won list, so it's deliberate, but the spec doesn't say so. Fixed: T7 now says so.
2. **SQLite handling outside `db.py`:** `crm/timeline.py` works around SQLite returning union columns as text, and the plan keeps SQLite-specific code in `db.py`. It's harmless today. Still open.

`npm test` now runs 1,368 tests.

## Small fixes after the reviews

- **Values over $1 trillion** were refused with "Enter a whole number of dollars, zero or more". The message now gives the limit. (F6)
- **Text had no longest length.** Notes and descriptions now take up to 10,000 characters and any other text up to 200, checked in the forms and the backend. (F6)
- **A main contact chosen after a deal was won** stayed a lead. They now become a customer, as the contact on a newly won deal does. (S5)
- **Screen readers read out a card's id during a drag.** They now say the deal's name and the column it's over. (P9)
- **The drag speed test's title** said no task went over 250ms, but the test checks the middle one of five drags. The title and a comment now say so.

## Shared code out of crm/

Done on the `prepare` branch, ahead of business areas beside the CRM, such as products, settings and invoices. The code any area needs moved out of `crm/` to the top level, on both sides, so a new area never imports `crm/`. The app does the same as before.

- **Backend:** `who.py` moved up from `crm/`, and now also gives a table its four who-and-when columns, which were in `crm/tables.py`, and holds the `Authorship` reply model. The new `api.py` has what was generic in `crm/schemas.py`: the base request model and its check on text a database can't store, `FieldError`, the 422 messages, and the field types for names, emails, websites, ids, dollars, paging, today and now. The CRM's own messages stay in `crm/schemas.py`, and `main.py` hands them to the error handler, so each later area keeps its own. The made-up teammates moved from `crm/sample_data.py` to `users.py`, because any area's sample records are put down to them.
- **Frontend:** `crm/RecordLayout.tsx` is now `components/RecordLayout.tsx`. `crm/forms/server-errors.ts` is now `lib/saveErrors.ts`, with its test, and `useCloseIfUnreadable.ts` moved to `lib/`. The picker check `link()` joined `lib/validate.ts`. The new `lib/records.ts` has the `Person` and `Authorship` types and the hooks that save a record and delete one, which were in `crm/queries.ts`.
- **Layout tests:** `frontend/src/layout.test.ts` now checks every file outside `crm/` but `App.tsx`, not only `components/` and `lib/`, so a later area's folder is covered too, as the backend's test already did. The backend's test also checks that it found `main.py`, so it can't pass by looking in the wrong place. Both were shown to fail on a made-up area that imports `crm/`.

Left in `crm/`: the dates the sample data uses, the chart helpers and the delete dialogs' shared code, because no other area needs them yet. `docs/INDEPENDENT_REVIEW.md` still links to `crm/who.py`, as a record of the code it reviewed.

## Test runs in several worktrees at once

`npm run check` in two worktrees at the same time used to fail in one of them. Every run put its servers on the same ports, from 5200, 8800, 5300 and 8900, so the second run's servers couldn't start: "Port 5200 is already in use". Shown by running `npm run check` in two new worktrees in `.claude/worktrees/` at once, on the code as it was: one passed, and the other failed both its end-to-end and speed tests that way. A second clash turned up in the main checkout: ESLint doesn't follow `.gitignore`, so it linted the 284 files of the worktrees inside `.claude/worktrees/` and failed on 168 errors in them.

- **Ports:** each run takes a slot, by listening on the slot's port, and its servers use that slot's block of ports, from 20017 up. The operating system frees the port when the run ends, even after a crash. A slot where another program already has one of the run's ports is passed over: a VS Code helper was listening on 23977 on this Mac. There's nothing to set. `scripts/test-runs.mjs` is new, `scripts/test-plan.mjs` has the layout, and `playwright.config.ts` refuses to start without a slot, as it does without a database.
- **Workers:** a run reaching its end-to-end tests divides the machine's workers by the runs busy at that moment, its own included, so two at once on 10 cores take 3 each rather than 6.
- **Speed tests:** one run at a time holds the speed tests' turn, and starts them only once no other run is busy with its checks or end-to-end tests. A run waits to start its checks while another holds the turn. That includes the Stop hook's `npm run check:quick`, so an agent's turn can end a few minutes later while another worktree is running `npm run check`. Claude Code gives a Stop hook 600 seconds by default, and the longest wait seen was 4 minutes 41 seconds, all told.
- **ESLint** now leaves out `.claude/worktrees/`, as git does. It lints the same 143 files as before in the main checkout.

Proved twice with the new code, between this checkout and a worktree in `.claude/worktrees/`:

- **Started together:** both took 3 workers and passed every test, 2,889 each, in 5m 54s and 6m 18s. One run alone takes 4m 11s.
- **Started 100 seconds apart, with a `check:quick` in a third worktree started once the first run took the speed tests' turn:** all three passed. The first run's speed tests waited for the second run's end-to-end tests, and the second run's speed tests and the `check:quick` waited for the first run's speed tests. The second run's unit tests ran beside the first run's 6-worker end-to-end tests, so they took two to four times as long, and the summary listed 29 of them as over a second. That list is information only.

The speed figures were the same in every run, alone or shared: the dashboard's data in 24 to 26ms, the top bar's search in 178 to 181ms, and the worst task in each drag at a median of 70 to 79ms.

## Products: design

On the `products` branch, `docs/spec.md` and the area files now describe Accountable with the price list in it, as it will be once the branch merges. The intent and its decisions are in `docs/changes/products/intent.md`. One area file is new: `docs/specs/products.md`, with G1 to G12. No code has changed yet. The project owner agreed the points below, and the choices in the spec that the intent left open: archiving without asking first, with Restore on its message, the count on Show archived, the message when only archived products match a search, the message for a name an archived product has, prices from $0.00 to $1 trillion, a 405 for deleting a product, and `name_key` for the unique check.

- **Search spans two areas:** the top bar's search moves out of `crm/` to the top level on both sides, as `backend/accountable/search.py` and `frontend/src/components/Search.tsx`. Each area says what to look for and how its results look, so `crm/` and `products/` never import each other.
- **The top bar:** measured on the local copy at 1280px, the bar had 75px to spare and a Products link takes 108px. With one added, the date wrapped onto two lines. The search box goes from 240px to 180px, which leaves about 17px to spare even with the widest date, such as Nov 30, 2026.
- **Archived chip:** a new color token, Sea Mist in light mode and `#3B5862` in dark mode, because ink on the Line token's dark value is only 4.37:1.
- **Q1** now includes 500 products, so the stress run covers the Products table.
- **For the build:** the run instructions below described search without products, and the SQL under Clear the sample data needed `products` added once the table existed. The build did both.

The build plan is in `docs/changes/products/plan.md`, in four phases. First, search moves to the top level with no visible change. Then come products on the backend, products on the frontend, and the end-to-end tests. It ends with the build. The plan adds three things the spec doesn't say yet, which the build puts in the spec: a top-level `sample.py` for what both areas' sample data share, `name_key` normalized as well as casefolded, and field messages chosen by area.

## Products: build

Built on the `products` branch, following `docs/changes/products/plan.md` through its four phases, each ending with `npm run check:quick` passing. Products is the sixth section: a price list with unit prices in whole cents, unique names, Archive and Restore, a page for each product, and the top bar's search finding active products. Migration `0004` adds the `products` table with no rows, so an existing local copy and the team's Supabase database start with an empty Products section. Every new test was seen to fail by breaking a copy of the code it covers, then putting the copy back.

- **Search moved first, unchanged:** `backend/accountable/search.py` runs the one query over the kinds each area's `search.py` gives it, and `frontend/src/components/Search.tsx` takes its groups from `App.tsx`. `test_search.py` and the moved `Search.test.tsx` passed with nothing they expect changed, and a new cap holds `/api/search` to one query. The plan had each area's select name its own `kind`. The top level adds it instead, from the kind's name, so the two can't disagree.
- **In the spec now:** `sample.py`, in the file tree and the layout rules. `name_key` in NFC form as well as casefolded, in `backend.md`. Field messages picked by the area whose route a request reached, in the layout rules: a product's bad description gets "Check this field", not the CRM's "Enter a description".
- **Also in the spec now:** the archived message stays 10 seconds, in G9, and focus moves to the table's search box when Archive takes a row out, in G10. The plan had the Products page move focus. The shared table does it instead: a row that leaves the table while it has focus hands focus to the search box, once the row has gone, and only if focus fell to the page. The page would otherwise need a handle on the table's search box. `quality.spec.ts` now names N1 in `testing.md`, for its check that the top bar stays on one line.
- **Found by the end-to-end tests:** the Show archived box unticked itself for a moment after a click, because the real app's router updates the address a moment later, and the box was drawn from the address. The unit tests' router updates it at once, so they passed. The box now keeps its own tick and follows the address when something else changes it, as the table's search box already keeps its own text.
- **Test helpers:** `holdSaves` moved from `crm/forms/forms.test.tsx` to `test-utils.tsx`, for the products tests to share. `test-setup.ts` now dismisses Sonner's messages after each test, because Sonner hands a new `Toaster` every message still showing, so one test's "Product archived." turned up in the next. It also fills in jsdom's missing `setPointerCapture`, which Sonner calls when its message is pressed.

`npm run check` passes: 3,245 tests in 4m 05s, with no unit test at a second or more. At the limits, Products opens in 123ms with 500 products, the top bar's search shows its results in 195ms, and the dashboard's data arrives in 26ms. The first full run failed one end-to-end test, `data.spec.ts`'s check after `npm run empty`: the Pipeline's "No deals yet" took more than its 5 seconds to show, though the screenshot shows it there. That step isn't changed on this branch, the test took 11 seconds in the full run against 3 on its own, it passed twice on its own, and the next full run passed. So it looks like the copy that test starts being slow under the run's load, and it may come back on a busy machine.

After the build, `npm run check` failed once more on `data.spec.ts`, in another place: the copy that its `npm run empty` test starts didn't come up within the 60 seconds `startCopy` allows, while another worktree's run had the load average at about 50 on 10 cores. The limit wasn't raised, and the next run passed. ui-check then found nothing broken or off-brand on the products pages, in light and dark, and on the CRM pages next to them. It had two nits: on a product's page, a long email in "Last changed by" pushes the year onto a second line, as on every record page; and three 401s showed on the first load, before sign-in, and none after.

Still to do: the walk on Supabase.

## Products: review

The reviewer found one Important gap: no test checked that the "Product archived." message stays up for 10 seconds (G9), so dropping its `duration` would have put it back to Sonner's 4 seconds with every test still passing. `Products.test.tsx` now checks the message asks for 10 seconds. It was seen to fail with `duration` taken out of a copy of `products/queries.ts`, then the copy was put back. The review's nits are left as they are: a failed Archive is tested end to end from the product's page only, the price message has unit tests only, two Escape presses in `products.spec.ts` have no wait between them, and the table's count of hidden matches ignores filters, which no table uses alongside hidden rows yet.

`npm run check` passes: 3,246 tests in 7m 27s, longer than usual because another worktree's run was going at the same time. The first run failed one end-to-end test, `quality.spec.ts`'s walk through every screen: it ran out of its 30 seconds while opening an organization's page, after visiting the six sections. The next run, with nothing changed, passed it in 8.8 seconds. The cause isn't known. Like the `data.spec.ts` failure in the build, it may come back on a busy machine.

## Products: harness improved

`docs/IMPROVE.md` was followed after the review fixes. The review's four nits are still open, for later. This run used the review, the owner's messages, the Stop hook's results, the calls that hooks stopped and the agents' shell commands, from the branch's three sessions and their subagents, and searched the sessions of earlier changes for the same mistakes. The owner corrected nothing. They said "Leave the commits to me" three times, and no agent committed. The Stop hook never failed.

It also looked at `company-settings`, which isn't merged and has its own harness changes in `c87c78b`. That branch already adds `npm run e2e` for running chosen end-to-end tests, which this branch's build needed (it wrote a runner of its own in `/tmp`). It also adds the rule to stop a server by its process ID, and the note about slow unit tests while another run is busy, so this run doesn't repeat them. Five mistakes had happened more than once:

- **The reviewer's `sed -n` stopped:** the reviewer's shell hook stopped `sed -n 40,100p` and the like 8 times, on `multi-user`, on `company-settings` in two copies of the repo, and 3 times here. In its first pass here, the reviewer left the end-to-end tests, the table rewrite and the search move unread after two were stopped. The hook now lets `sed -n` through when it prints one range of lines, and still stops `-i`, `w`, `e` and every other sed command. Its message no longer offers the Grep and Glob tools, which this Claude Code doesn't have, and points to Read with an offset instead. Of the 13 reviewer commands the hook stopped in the logs, 10 would now run, and the other 3 are `for` loops. `agent-hooks.test.mjs` fails with sed stopped again, and with every sed let through.
- **A bare `python3`:** agents ran `python3` themselves 24 times: 10 on `mvp`, 6 on `multi-user`, 4 on `dark-mode`, once on `prepare`, twice on `company-settings` and once in this branch's build, though the owner asks for `uv run`. A new hook, `scripts/agent-guard-uv.mjs`, stops `python`, `python3`, `pip` and the like where a command starts, and skips quoted text and heredoc bodies. Of the 3,963 shell commands in the logs, it would have stopped 24, each a real run of `python3`, and none that used `uv run`. Its tests fail with the heredoc or quote handling taken out, with it never stopping, and with it stopping every mention of python. It stopped a bare `python3` in this session.
- **A finding the request can't reach:** on `company-settings`, the reviewer said a 5,000-digit tax rate would get an odd message, though the JSON parser refuses it first. Here it said a NUL in a product's name might reach Postgres, though `api.Request` refuses it in every text field. `docs/REVIEW.md`'s Bugs pass now says to follow an input from the request through the framework's parsing and the shared checks before saying what the code does with it.
- **Staging with git:** on `prepare`, an agent moved a file with `git mv` and then ran `git reset` to unstage it. Here, the build deleted one with `git rm` and did the same. A `git reset` on a file also unstages whatever the owner had staged in it. `AGENTS.md` now says to use `mv` and `rm` and leave git's index as it was. A hook could stop `git mv` and `git rm`, but `git add`, `git apply --index` and others stage too, so it's a rule.
- **An end-to-end failure explained without the slow step:** the build's first `data.spec.ts` failure was put down to load, and the review fixes' `quality.spec.ts` failure was left unexplained. Both times the rerun replaced the report, which keeps every step's time. The passing run's report shows that test's steps at about half a second each, so the failed run's report would have shown which step took the 30 seconds. `AGENTS.md` now says to find that step before running the tests again, and where the report keeps it.

One mistake seen once is now in `docs/IMPROVE.md`: a review cut short. `docs/IMPROVE.md` now says that a stopped tool call is in the call's result with `is_error` set, and to check the harness changes on branches not yet merged. The ui-check run, the build's second check failure and two lines that were out of date are now in this file, above.

**For the merge:** both branches change `AGENTS.md`, `docs/IMPROVE.md`, this file, `docs/specs/testing.md` and `docs/specs/architecture.md`, so the second to merge will need the other's lines kept as well. Once both are in, take `company-settings`'s Seen once entry "a finding the request can't reach" out of `docs/IMPROVE.md`, because `docs/REVIEW.md` now has it as a rule.

`npm run check` passes: 3,279 tests in 4m 54s, the 33 new ones being the hooks'.

## Products: independent review fixes

`docs/changes/products/independent-review.md` found two Important problems and one nit. Both Important ones are fixed. Each was reproduced before the fix, and each new test was seen to fail with the fix taken out of a copy of the file, then the copy was put back.

- **A message, and its Restore button, outlived its session (U5).** Sonner keeps its messages for the whole page, and hands those still showing to the next `Toaster` that starts. So after Alex archived a product, signed out and Dana signed in, Dana saw "Product archived.", and its Restore changed the product through Alex's dropped cache, leaving Dana's table out of date. A save whose reply came after sign-out showed its message to the next person too, and that held for every message, not only products'. Two new tests in `Products.test.tsx` failed on the old code, one for each case.
  - `SignedIn` now takes away every message still showing when a session ends, before the next session's `Toaster` starts.
  - Every message now goes through `useNotify` in the new `lib/notify.ts`, which shows it only if the session the component began in is still going. All twelve places that showed a message use it, the CRM's included, and `showSaveError` takes the form's notifier with its other parts.
  - ESLint now refuses `toast` from Sonner in `frontend/src` outside `lib/notify.ts` and the tests, so a new message can't bring this back.
  - Two CRM tests, for a pipeline move still on its way at sign-out, had waited for that move's message to show in the next person's session, which was this bug. They now wait for the move to finish in Alex's own cache, and check the next person sees no message.
- **A long product name was a 500 on Postgres.** The unique index on `name_key` holds the whole key, and Postgres refuses an index entry over 2,704 bytes. That refusal isn't a duplicate, so the API let it through as a 500. SQLite has no such limit, so no test could show it. On a throwaway Postgres 16 in a scratch folder, the review's 8,192-character name was refused, random keys were stored up to 2,690 bytes and refused from 2,700, and the longest key a 200-character name can make, 2,400 bytes, was stored. The cluster was stopped and removed afterwards.
  - A product's name now has 200 characters at most (G2), with spaces at the ends not counted. Past that, the API and the form say "Keep the name to 200 characters or fewer" beside the name, on add and rename. zod already counts characters as Python does, where JavaScript's `length` counts an emoji as two.
  - No character's key is more than 12 bytes, so 200 are at most 2,400. `test_products.py` checks that against `INDEXED_KEY_BYTES`, by finding the character whose key is longest, in 0.2 seconds, so raising the limit past what Postgres can index fails a test.
  - Migration `0004` is unchanged.
- **Left open, for later:** the nit, that "two saves of one name at once" in `docs/specs/testing.md` is tested by taking the check out and saving twice in a row on SQLite, not by two connections at once or on Postgres.

`npm run check` passes: 3,285 tests in 4m 03s, with no unit test at a second or more.

## Company settings: build

Built on the `company-settings` branch from `docs/changes/company-settings/plan.md`, following `settings.md` (B1 to B14). Company settings, in the menu under your initials, opens a page at `/settings` with the business's details for its quotes and invoices. Nothing uses them yet.

- **Backend:** a new area, `company/`, beside `crm/`: the `company_settings` table, `GET` and `PATCH /api/settings`, and the sample company. Migration `0004` adds the table with one row at the blank defaults and nobody recorded, so a database that already exists never gets the made-up company (B13). A new database and `npm run seed` get it through `cli.fill_sample`, and `npm run empty` leaves the settings alone. A save reads the row, checks the name and the prefixes against it and writes, in one transaction under the write lock.
- **Frontend:** `company/settings.ts` and `company/SettingsPage.tsx`, the `/settings` route, and the menu item. `Field` has an optional hint, and `RecordLayout.tsx` exports `WhoAndWhen` for the page's "Last changed by" line.
- **Tests:** `shared/settings-cases.json` holds the tax rate, prefix and clash cases, and both unit suites run them. New: `test_company_settings.py`, `settings.test.ts`, `SettingsPage.test.tsx` and `e2e/settings.spec.ts`. Changed: the migration, CLI, sample data, layout and every-route tests, the menu, app, shell and layout unit tests, `menu.spec.ts` and `quality.spec.ts`. Each new check was shown to fail on code broken for it, with the file put back from a copy after.
- **The clearing steps** below are now one transaction that also resets the company settings, with `DEFAULT`, so their values come from the table. They were run on a throwaway Postgres 16 built from the migrations' Postgres SQL: the records went, the people stayed, the settings went back to B13's defaults with nobody recorded, and a copy broken partway changed nothing. Supabase itself is still to be checked, below.

Where the build settled something or differs from the plan:

- **The company name** has its own check in `company/schemas.py`, not `api.Name`, because `api.Name`'s message is "Enter a name" and B4's is "Enter the company name".
- **B7** now says trailing zeros don't count as decimal places, so 8.8750 is accepted as 8.875, and that .5 and 5. are numbers. Both sides read the rate from its text with one pattern. The backend's check uses no `Decimal` arithmetic, which rounds past 28 digits: a rate of 99 followed by 32 nines after the point would have been saved as 100. That case is in the shared cases.
- **A rate that isn't text or a number,** such as `true` or a list, gets the range message. Ruff's TRY004 wanted a TypeError there, which Pydantic doesn't turn into a message, so it would have been a 500.
- **The page didn't fit at 1280 by 720** at first: it ran 9px past the window. The gap between fields in the panels is now 10px rather than the forms' 14px, and the space under the button 12px. With an error showing, the page grows by a line and can scroll. The rate and terms boxes are short, so % and days sit beside the number, which `settings.md`'s screen now says.
- **The double-press test** in `SettingsPage.test.tsx` presses twice with nothing between. With user-event's double click, the button had time to disable between the clicks, so the test passed even without the guard.
- **`quality.spec.ts`'s Tab walk** now names a box by its `<label>` when it has no `aria-label`, so its new test can name the settings boxes.
- **The ask for a company name** (B14) was first a box on the page color, rounded like the inputs, as the spec's screen said. ui-check's screenshots showed it looked like an empty box to type in, especially in dark mode, so on the owner's say it's now ink text after a Cerulean information icon, with nothing behind it. `settings.md`'s screen and `visual-design.md`'s Information color say so.

`npm run check` passes: 3,248 tests, of which 2,032 backend, 953 frontend, 255 end-to-end and 8 speed, with no unit test taking a second or more.

Checked by hand on temporary databases: the page in Chrome at 1280 by 720 and 1440 by 900, in light and dark mode, with a field error, "Settings saved." after Enter, and the keyboard alone from the menu to Save settings, with a focus ring on each box and no console errors. A second database built only to `0003`, with a record in it, then started with `npm run dev`, kept its record, got the blank defaults, and asked for the company name until one was saved.

Still to do:

- **The project owner, on the shared app** (plan, By hand): `npm start` against Supabase, which runs migration `0005` there, as the next deploy would, after the products' `0004` if that hasn't run yet. Check that the page asks for the company name and shows nobody as having changed the settings, save the real details and see them as a second teammate, and on a Supabase project that still has the sample data, run the new clearing steps. Then, with the owner's go-ahead, the agent checks row-level security on `company_settings` and runs the security advisors through the Supabase MCP server, reporting only.
- **Before merging:** done in the merge with `main`, below: this branch's migration is now `0005`.

## Company settings: review

The reviewer subagent reviewed the branch against `main`, leaving out style. It found nothing Important, and `npm run check` passed afterwards, with 3,248 tests. Three nits are open, for the review fixes:

1. **No test for the save lock:** nothing fails if the read before a save moves outside `db.writing()`, which B5 and the plan's risk 7 rely on.
2. **The clearing steps aren't tied to the table:** a column added to `company_settings` later could be left out of the clearing SQL below with no test failing.
3. **The seed prompt** doesn't say how much of the settings it replaces.

A fourth, that a 5,000-digit tax rate gets an odd message, was dropped: Python's JSON parser refuses it first, and FastAPI answers with a 400 before the check runs.

## Company settings: independent review

`docs/changes/company-settings/independent-review.md` found two Important problems, both now fixed. Each new test failed on the code before its fix.

1. **A pending save threw away what was typed meanwhile.** Only Save settings was disabled during a save, and when the save came back, the form was reset to what had been sent, so a box changed in the meantime went back without a word. A test that holds the save, types a new phone number and then lets the save finish showed the old number. The page now keeps anything changed since Save settings was pressed, still to be saved, so a teammate's save can't replace it either (B10), and the other boxes show what was saved. B8 says so. The new test in `SettingsPage.test.tsx` also fails if the kept change isn't left unsaved.
2. **A rate sent as a JSON number was rounded before it was checked.** FastAPI reads a body with Python's JSON reader, which makes 8.8750000000000001 the float 8.875, so it was saved as 8.875, 100.000000000000001 as 100, and 1e-999999999 as 0. The plan's risk 4 assumed a float keeps what was sent. The settings' routes now use `api.ExactNumbersRoute`, which reads a number with a point or an exponent as a `Decimal` with every digit, and the rate's check reads that from its digits and exponent, without writing it out in full or rounding it. New tests in `test_company_settings.py` send the JSON as text, because a Python float would lose the digits before the request went. They fail again with the route class taken out. Other routes read their bodies as before.

The review's third point, that no test overlaps two saves to prove the read and check happen under the write lock, is the same as the first nit of the review above, and is still open.

## Company settings: merged with main

`main`, with Products in it, was merged into `company-settings`. What the merge settled:

- **Migrations:** both branches added `0004` on top of `0003`. Products merged first, so this branch's migration is now `0005_company_settings.py`, with `down_revision = "0004"`, and its upgrade test starts from a database at `0004`, as the team's will be. No database that lasts had run the old `0004`: neither this worktree nor the main checkout has a `data/accountable.db`, and Supabase hadn't been upgraded yet (Still to do, above).
- **Field messages:** `main.py` picks the messages of the area whose route a request reached, as Products made it, and a request to `/api/settings` gets the company's. Their names no longer have to differ from every other area's, so the test for that is gone, and so is the comment in `company/schemas.py` that said so.
- **Layout rules:** `test_layout.py` finds each area by its `tables.py`, as Products made it, so it finds `company/` too. `company/` is the one area others may import, so it's left out of the check that no area imports another. `architecture.md`'s layout rules say so.
- **Messages:** the Settings page shows "Settings saved." and its errors through `useNotify`, as every message now must (U5), and its test uses the shared `holdSaves` in `test-utils.tsx` in place of its own copy. The App test's and `settings.spec.ts`'s counts of top bar links on `/settings` are 6 now, with Products. The first full run after the merge failed `settings.spec.ts` on that count, which still said 5.
- **Sample data and clearing:** `cli.fill_sample` fills the CRM, the products and the sample company. The clearing steps truncate `products` too, inside the transaction that resets the settings.
- **Harness:** `docs/IMPROVE.md` keeps both branches' changes. As Products' note for the merge asked, the Seen once entry "a finding the request can't reach" is out, because `docs/REVIEW.md` now has it as a rule.

`npm run check` passes: 3,659 tests in 4m 17s, of which 2,276 backend, 1,102 frontend, 272 end-to-end and 9 speed.

## Prepare: the checks on Windows

Done on the `prepare` branch, first, before the shared code for quotes, invoices and bills. `main` had moved to the course's Day 2 build, where the checks had never been run on Windows. On the project owner's Windows computer, `npm run check` failed there before any change: Prettier on 85 files, ESLint, the secrets check, three unit tests and six end-to-end tests. Every intent's first criterion is that `npm run check` passes, so each of the three developers' agents would have met the same failures and made the same fixes. The fixes are the ones the owner's own Day 2 build already had, on the branch `my-week2day2`, fitted onto this code, which shares its test runs out another way. The app does what it did, apart from the one address the local copy's Vite server now refuses, below.

- **Line endings:** Prettier failed 85 files, because git had checked 149 files out with Windows line endings on this computer (`core.autocrlf` is on) and Prettier expects Unix ones. `.gitattributes` now gives every checkout Unix line endings, a new worktree's included, and the 149 working copies were converted. Git lists those as modified until they're next added, though their contents are the same, so they don't go into a commit.
- **Another tool's folder:** Prettier and ESLint read `.github/modernize/`, where another tool keeps its own files on this computer, and which git ignores here. It was all ESLint failed on. Both now leave it out.
- **The editor's settings:** Prettier now leaves out `.vscode/` too. Opening a worktree in VS Code writes its settings there in the editor's own format, and each of today's worktrees is opened that way.
- **Secrets in files:** gitleaks read `.venv/Lib/site-packages` and reported 7 look-alikes there. `.gitleaks.toml` now allows `.venv/`, which git ignores.
- **The pre-commit hook's secrets step:** lefthook on Windows hands the step's script to `sh` inside double quotes of its own, so the double quotes around the script's message ended it early. The message is in single quotes now. The script was run that way here, inside double quotes, and passes. The hook itself wasn't run, because the owner makes the commits.
- **Three unit tests assumed a Mac or Linux:** two in `frontend/src/layout.test.ts` compared paths written with forward slashes with Windows' own, and now compare them with the same slashes on every system. One in `scripts/test-plan.test.mjs` expected `/tmp/run/worker-3/test.db`, and now builds the path the way the code does.
- **Stopping a copy of the app:** five end-to-end tests start a copy of the app of their own, four in `start.spec.ts` and one in `data.spec.ts`. They stopped it with a signal, as Ctrl+C does on a Mac. Windows has no such signal, so only the first process ended and both servers kept running, holding their ports and their temporary folder. On Windows a copy now runs in a hidden console of its own, and the test presses a real Ctrl+C in it. The five tests in `data.spec.ts` that come after the one that failed now run on Windows too, with `npm run seed` and `npm run empty` started the way Windows requires.
- **Addresses that name another computer:** the sixth test asks Vite for `//docs/spec.md`, among other addresses. On Windows a path that starts with two slashes names a folder on another computer, and Vite went looking for it on the network, about two seconds a time, so the test ran out of its 30 seconds. The Vite server now refuses any path that starts with two slashes, forward or back, as written or as `%` codes, with a 400. This is the one change to the app: [Security](specs/security.md) has the rule, and `e2e/security.spec.ts` has a new test for it.
- **Workers that fit the memory:** Windows counts the memory it has promised to programs, and once that reaches its limit a new program can't start, so a test that starts one fails for no reason of its own. On Windows the end-to-end tests now also fit their workers to the memory still free to promise when they start, 2GB a worker after 4GB set aside, and the line above them says so. On this computer, with 22 cores, that was 10 workers in place of 13, with 25GB free.

Left as they are, each for a reason:

- **Two runs' end-to-end tests at the same moment** each see the same free memory, so together they can still run short. The owner's Day 2 build ran them one run at a time. This branch keeps the course's way, which shares the workers out, because the next Prepare step, where test runs take turns, changes it again. It did: on Windows one run's end-to-end tests now go at a time, in [Prepare: test runs take turns](#prepare-test-runs-take-turns).
- **The unit tests that start a Node process** have the usual 5 seconds here, where the owner's Day 2 build gave them 30 for a busy computer. None failed, so nothing was loosened. The same step will show whether they need it. It showed they do, and they have 30 now.
- **Unit tests at a second or more.** Alone, `npm run check:quick` lists 11 on this computer, the slowest at 2.2 seconds, all from before this change. Each of the three intents says every unit test, old and new, runs in under a second on this computer, so each developer's agent would meet the same list. The owner settled it in the next step: [Prepare: shared code for quotes, invoices and bills](#prepare-shared-code-for-quotes-invoices-and-bills) quickens them once.

Each fix was seen to be needed first. Before any change, `npm run check:quick` failed Prettier, ESLint, the secrets check and the three unit tests, and the three end-to-end files failed six tests, passed 25 and left ten servers running on ports from 20019, which were stopped by their process IDs. The new end-to-end test got a 200 where it expects a 400, after 1.8 seconds, before the Vite server refused such paths. The new tests of the workers got 13 where they expect 6, before the workers fitted the memory.

`npm run check` passes on this Windows computer: 3,686 tests in 6m 02s, of which 2,291 backend, 1,112 frontend, 274 end-to-end and 9 speed, with nothing left running and no folder left behind. Its summary said another test run was busy beside its unit tests, most likely the quick check that ends the coding agent's turn, and listed 20 unit tests at a second or more.

## Prepare: shared code for quotes, invoices and bills

Done on the `prepare` branch, after the Windows fixes above, before three developers build quotes, invoices and bills side by side. It makes once what two or more of them would each have made or changed in shared code. Most of it is the course's own Prepare commit, `c96044e` on `week2day3-intents`, which was made on this same code and makes the choices the project owner agreed here. It was applied to this branch, read through, fitted to Windows and added to. The PDFs and the dashboard's Money section stay with the features, to be brought together after the merges. Only what lets each feature add its part without changing the same shared files is here. The app does what it did, apart from the top bar below 1536px wide, which the owner agreed.

From the course's commit:

- **Imports between areas go one way:** a later area may import the CRM's and the products' tables and the CRM's stage rules on the backend, and their `queries.ts` and the CRM's `deals.ts` on the frontend, and any area may import `company/`. The CRM and products never import a later area, and later areas never import each other. `test_layout.py` reads imports with `ast`, so it can tell `crm.tables` from `crm.routers`.
- **One list of areas in `main.py`:** each area's routers, field messages, search kinds and holds, so a later area joins with one entry. A field error gets the messages of the area its route starts with, and `test_layout.py` checks no two areas' routes start with the same word. Routes outside any area, such as `/api/search`, now get no area's messages, where they used to get the CRM's. None of their fields is one the CRM's messages name, so every message is the same.
- **Held records (D4):** an area says which of its columns hold a deal or an organization, as a `Hold` in `holds.py`. The CRM's delete routes refuse a held record with a 409, and list what holds it in `delete-impact`'s new `held_by`, always empty for now. Its dialog then says what holds it and offers only Close.
- **Panels and sections (R7, H10):** `App.tsx` hands the deal and organization pages the panels later areas add, and the dashboard the sections, each list empty for now. None of the Money section is built.
- **The top bar (N1):** `App.tsx` gives the shell its sections. Below 1536px wide the links drop their icons and have 8px either side rather than 12px, so nine fit at every width from 1280px.
- **Quote and invoice numbers (B15):** `number_counters`, from migration `0006`, and `take_number` in `company/documents.py`, with `current_settings` for the details and tax. `npm run seed`, `npm run empty` and the clearing steps start each count again at 1.
- **Sums (B16, B17):** `company/tax.py` and `company/tax.ts`, with `shared/totals-cases.json`. Quantities are whole numbers from 1 to a million, and a subtotal is at most $1 trillion.
- **Seed and empty:** the wipe takes every table but the people's and the settings' from the metadata, each before the tables it points at, so a later area's tables are wiped without anyone listing them. Each area's `tables.py` gives the records the message counts, as `RECORDS`.
- **Downloads:** `download()` in `lib/api.ts`, with the token in its header. Nothing downloads a file yet, and no PDF is made.
- **Charts:** `ChartTooltip`, `useSize`, the axes' text and `niceTop` moved to `components/charts/`, and the 12 months to `months.py`.
- **Status chips:** `visual-design.md` agrees each document status's chip, all from tones `Chip.tsx` already has.

Added here, because all three features would each have met them:

- **No list of areas or count of sections to keep in step.** The two layout tests check that the first areas are found, not the exact list, so a new area edits neither. The tests that counted six sections, in `App.test.tsx`, `quality.spec.ts`, `settings.spec.ts`, `start.spec.ts` and `menu.spec.ts`, now take the sections from `SECTIONS` in `App.tsx` or in `e2e/helpers.ts`. Two branches that each changed a 6 to a 7 would have merged cleanly and both been wrong.
- **Saves with nothing to send.** The backend refuses a POST or PATCH that doesn't say it's JSON, with a 415, and `api()` only said so when it had a body. A button that only marks a record, such as Mark sent or Issue, would have failed in the browser while the backend's tests, which always send a body, passed. `api()` now says so on every POST and PATCH.
- **A box for dollars and cents:** `components/MoneyInput.tsx`, taken out of the product form, which uses it.
- **Text limits:** the 200 and 10,000 characters moved from `crm/schemas.py`, which a later area may not import, to `api.py`.
- **Months in sample data:** `add_months` moved from `crm/sample_data.py` to `sample.py`.
- **Requirement ids:** `docs/spec.md` gives quotes QT, invoices IN and bills BL, since Q and B are taken.
- **Unit tests under a second:** every intent says every unit test, old and new, runs in under a second on this computer, and `npm run check:quick` listed 11 old ones over it. The table and form tests that topped the list now read rows straight from the page, find a button by its words, and put a box's text in at once with `fill` in `test-utils.tsx`. The list is down to four kinds that can't get there as they are, named in `docs/specs/testing.md`, and `AGENTS.md` says they aren't a change's to quicken. The fourth, the test in `test_products.py` that goes through every Unicode character, was the agent's call to leave: working the keys out all at once was tried and was slower.

Fitted to Windows: the frontend layout test compares paths with the same slashes on every system, as its older checks do since the fixes above.

Checked here, on this Windows computer:

- **The top bar,** in headless Chrome with three links added in the page for Quotes, Invoices and Bills, and the widest date, Nov 30, 2026. At 1280 nine sit on one line with 44px to spare and no scrollbar, which is the course's 29px with a 15px scrollbar. At 1440 they have 204px, at 1535 299px, and at 1536, with their icons, 12px. Nothing runs over at any of them.
- **The layout rules,** with a made-up later area on each side. The backend's test let it import `crm.tables` and `crm.rules` and failed it for `crm.routers`. The frontend's let it import `crm/queries.ts` and `crm/deals.ts` and failed it for `crm/StageChip.tsx`. Both still found the first areas with the made-up one there.
- **Each test added here was seen to fail first:** a POST and a PATCH with nothing to send had no content type, `MoneyInput` didn't exist, and `sample.py` had no `add_months`.

Not checked here:

- **Postgres.** The course's commit says its migration was run on a throwaway Postgres 16. Here only the tests ran, which write the migrations out for Postgres without a database.
- **The course's own tests against broken code.** They were run and pass, but weren't each seen to fail again here.

For the three developers:

- **Migrations:** each feature's migration will be the next after `0006`, so the second and third to merge renumber theirs, which `test_the_migrations_have_one_head` makes sure of.
- **`0006` adds `number_counters`, with no rows,** to any database the app next starts on, the local copy's and the team's included.

`npm run check` passes on this Windows computer: 3,839 tests in 5m 34s, of which 2,376 backend, 1,179 frontend, 275 end-to-end and 9 speed, with nothing left running. Its list of unit tests at a second or more had five, all of the four known kinds.

## Prepare: test runs take turns

Done on the `prepare` branch, so that three or four agents, each in its own worktree, can each run `npm run check` or `npm run check:quick` when they finish a piece of work. Until now every run started its checks straight away, waiting only for another run's speed tests. As with the shared code above, the start was the course's own commit for this step, `0c84867` on `week2day3-intents`, applied to this branch and merged by hand where the Windows fixes had changed the same lines. Two things were added for this Windows computer, and it was proved here, in three worktrees.

From the course's commit:

- **Two turns:** a run waits for a turn before its checks and holds it through its end-to-end tests, by listening on the turn's port, 24113 or 24114. They come after every worker's ports, so no port from before moved. `TURNS` in `scripts/test-plan.mjs` is 2.
- **A queue:** each waiting run says on its slot's port when it started waiting, and tries for a turn only when fewer runs are ahead of it than turns are free. So runs go first come, first served, whatever their slots, and the port settles two tries at the same moment.
- **Speed tests first:** a run that has finished its end-to-end tests says so on its slot's port, then gives back its turn. Waiting runs don't take it until every run at that stage has had its speed tests, so the speed tests still run with no other run busy.
- **Saying so:** a waiting run prints why, such as "Waiting for a turn. 2 test runs at a time can go on this computer, and this one is next.", once the reason has lasted two looks, and how long it waited once its turn comes.
- **The Stop hook** has 30 minutes rather than Claude Code's default of 10, in `.claude/settings.json`, because its `npm run check:quick` can wait behind two runs of `npm run check`.
- **`AGENTS.md`** says to let a waiting run wait, and to start `npm run check` in the background or with the longest timeout a shell tool allows.

Added for Windows:

- **One run's end-to-end tests at a time.** The course's two runs do their end-to-end tests side by side, on half the workers each. On Windows the workers are fitted to the memory still free to promise, and two runs reaching that point at the same moment would each count on the same memory. That was seen on this computer on the owner's Day 2 build, where two runs' end-to-end tests together left under half a gigabyte and tests failed. It wasn't tried again here. So on Windows a run takes the end-to-end tests' turn first, by listening on port 24115, and the other prints "Waiting for the end-to-end tests of another test run on this computer." A run waiting for it stays busy, so another run's speed tests wait for it. A Mac and Linux don't take this turn, so nothing changes there.
- **30 seconds for the five unit tests that start a Node process,** in `scripts/agent-hooks.test.mjs`. In the first trial below, the two runs that started together each failed the same two of them, timed out at the usual 5 seconds after 5.1 to 7.9. The owner's Day 2 build had given them 30 for this reason, and the Windows fixes above left that out until one failed.

Proved by starting `npm run check` in three new worktrees in `.claude/worktrees/` at the same moment, on this computer, with 22 cores and 32GB. Each line of their output was stamped with its time, and a script looked every two seconds or so, 411 times, at what each run said on its slot's port, which turns were held and how much memory Windows could still promise. It never saw more than two runs busy or more than two turns held. All three passed every test, 3,849 each:

- **The first two** took the turns at once and did their checks side by side. One reached its end-to-end tests at 2m 49s and ran them on 6 workers, sharing the computer with the other's checks. The other waited for them, then ran its own on 9 workers, "not 13, to fit the memory that's free". They passed in 9m 37s and 10m 12s, and their speed tests went one after the other, each once no other run was busy.
- **The third** printed "Waiting for a turn. 2 test runs at a time can go on this computer, and this one is next.", then "Waiting for the speed tests of another test run on this computer." once the first two reached theirs. It got a turn after 10m 12s, had 9 workers to itself, and passed in 16m 32s, of which 6m 20s was its own work.
- **The speed figures** were steady: the dashboard's data in 22 to 26ms, the top bar's search in 201 to 210ms, and the worst task in each drag at a median of 94 to 147ms, against a limit of 250. A run alone, before this change, gave 100.
- **Memory** free to promise never fell below 8.4GB. Nothing was left running, no folder was left behind, and the worktrees were removed after.

The first trial, before the 30 seconds, took turns the same way, and its third run passed after waiting 11m 09s. Its first two runs failed only those two unit tests.

The tests for the end-to-end tests' turn were seen to fail first, with no such turn, and three of the four again with the turn broken so that a run goes ahead without waiting, on a copy of `test-runs.mjs` put back after. Several of the turn tests rely on timing, so the file was run 10 times here and passed each time. The course's own tests were run and pass, but weren't each broken again here.

Not tried: four runs at once, though the queue is the same for any number, and a Mac or Linux, where this change is the course's own.

`npm run check` passes in the main checkout: 3,849 tests in 6m 01s, of which 2,376 backend, 1,189 frontend, 275 end-to-end and 9 speed, with four unit tests at a second or more, three of the known kinds and one timeline test that isn't on the list in a quiet run.

## Bills: design

On the `bills` branch, `docs/spec.md` and the area files now describe Accountable with bills in it, as it will be once the branch merges. The intent and its three decisions are in `docs/changes/bills/intent.md`. One area file is new: `docs/specs/bills.md`, with BL1 to BL24. No code has changed yet, and nothing below has been built or tried.

The spec makes these choices that the intent left open. The project owner hasn't agreed them yet:

- **Paid:** Mark paid takes one click and records the backend's today, with Mark unpaid on its message, as Restore is on a product's. The Edit form of a paid bill has a Date paid box, which can't be in the future.
- **Limits:** a bill number has 50 characters at most and is compared ignoring case. An amount and a tax go up to $1 billion each, not the $1 trillion of a price, so that the dashboard's totals stay exact in the browser. A due date can't be before its bill date.
- **The table:** it opens with overdue bills first, then unpaid, then paid, and has a filter for All, Unpaid, Overdue and Paid, where Unpaid includes the overdue ones.
- **An organization's page:** the Bills panel shows 10 bills at most, with "See all" opening the table for that supplier alone.
- **Category colors:** the brand's five colors and the soft bar grey for Other, with Coral and Raspberry changing places from the brand's order. In the brand's order, Marigold sits against Coral on the stacked chart, which the chart validator fails at 14.5 against 15. In the order chosen, every pair of neighbors passes in both modes.
- **The timeline:** bills due in the next 30 days are blocks in ink on a day axis, as tall as their totals, each a link to its bill.
- **Q1** now includes 2,000 bills, so the stress run covers the Bills table and the Money section's figures.
- **Not searched:** the top bar's search doesn't find bills.

For the build:

- **Sample suppliers:** the bills area's sample data adds five organizations to the CRM's table, so a new database has 29, not 24. The tests that count 24 need to follow.
- **Shared components:** a table row and a record page's header take two buttons today, and a bill needs three: Mark paid, Edit and Delete.
- **The supplier picker:** offering to add an organization needs the CRM's organization form, which `App.tsx` has to hand to the bills area.
- **This file:** the run instructions below don't mention bills, and the SQL under Clear the sample data needs `bills` in its `truncate`, since a bill points at its organization.

For the merge: `quotes` and `invoices` are being designed at the same time, in their own worktrees. All three change the same lines of the spec, such as the list of sections and what other areas add to the CRM's pages, and each will add a migration `0007`. The invoices intent adds a dashboard section headed Money too, and the intent here says the second of the two to merge puts both under one heading.

## Bills: build

Built on the `bills` branch from `docs/changes/bills/plan.md`, following `bills.md` (BL1 to BL24). Bills is the seventh section in the top bar. It holds the bills the business receives from its suppliers, each organization's page lists its bills, and the dashboard has a Money section below its own part.

- **Backend:** a new area, `bills/`, the first built on the CRM: the `bills` table, the routes under `/api/bills`, `mark-paid` and `mark-unpaid` among them, `GET /api/bills/summary` for the Money section, and the sample suppliers and bills. Migration `0007` adds the table empty, with a unique index on each supplier's bill numbers and row-level security on Postgres. A bill's supplier is the first hold (D4): an organization with bills can't be deleted, through the page, the API or the database.
- **Frontend:** `bills/`, with the Bills table and a bill's page, the form, the delete dialog, the organization's Bills panel, and the Money section with its timeline and spending chart. `DataTable` takes a `rowExtra` button before Edit, and `RecordHeader` an `extra` one. `App.tsx` adds the section, the two routes, the panel and the Money section, and hands the CRM's organization form to the bills area for the supplier picker.
- **Sample data:** 70 bills from five new supplier organizations and from Stonebridge Accounting, which is a customer too. A new database now has 29 organizations.
- **Tests:** new are `test_bills.py`, `test_bills_summary.py`, a test file beside each file in `frontend/src/bills/`, `RecordLayout.test.tsx` and `e2e/bills.spec.ts`. The plan's other test files changed as it listed, and `frontend/src/layout.test.ts` too. Each new check was seen to fail on code broken for it, from a copy that was put back after, never through git: 302 breaks to the unit-tested code and 14 to what the end-to-end tests cover. Seven got past a test the first time. Four showed a real gap, and the tests now catch them: one tax rate in the sample data, the timeline's axis, and the spending chart's stacking and its order. The other three broke nothing the spec asks for.

Where the build settled something, or differs from the plan:

- **A double click on Mark paid could end as Mark unpaid.** Once a mark is saved, the button turns into its opposite under the pointer. The guard products use for Archive only covers a press while the first is on its way, and on a quick local backend the second press of a double click landed after it. So a mark of a bill is ignored for half a second after that bill's last mark was saved. The message's Mark unpaid is exempt, because that press is meant. BL9 and `frontend.md` say so, and a unit test and an end-to-end test each failed first.
- **A row's extra button gives its whole name,** such as "Mark LS-20418 from Lumen Stack paid", where Archive's gives a word the table joins to the row's name. The spec's wording can't be made that way.
- **A row's link** is in the first column, Supplier, as `DataTable` has it. For screen readers it carries the bill's number too, so no two rows' links share a name.
- **The supplier-only view:** its filter counts that supplier's bills, and its Add bill fills the supplier in. BL13 now says so.
- **The organization's panel** has a query key of its own, a fourth beside the plan's three, because it reads `/api/bills?organization_id=7`.
- **A month's spending** in the summary's reply is a plain mapping, not a model with a field for each category, so the six categories stay listed once in the backend. Its shape is held by `test_bills_summary.py`.
- **The foreign key test** in `test_migrations.py` now accepts an index that starts with the key's columns, which is what `backend.md` says the unique index on a bill's supplier and number is.
- **Lists read less:** the list of bills and the summary's unpaid bills read only the columns a list shows. At 2,000 bills the list takes about 28ms and the summary about 19ms, in one and two queries.
- **Two layout faults showed only in a browser:** the spending chart's axis figures were cut off, and a timeline block in the last days could run under the axis figures. The axis is now 58px wide, and the timeline keeps 44px clear at the right.

Checked by hand on a temporary database, on ports of its own, which was stopped after: the Bills table, a bill's page and its form, and the dashboard at 1440 by 900, where the Money section starts at the window's foot and fits once scrolled to, and the top bar at 1280 by 720, where the seven links fit one line. The browser's console had no errors.

`npm run check` passes on the finished code: 4,583 tests, of which 2,891 backend, 1,384 frontend, 297 end-to-end and 11 speed, with no test from this change at a second or more. At 2,000 bills the Bills table opened in 0.2 to 0.3 seconds and the Money section's data arrived in about 25ms.

It took four runs to end on that pass. The first passed, and its list showed one new table test at 1.3 seconds, which now reads its headings straight from the page, and takes about 0.13 seconds alone. The next two failed on tests this change doesn't touch, different ones each time, and nothing was changed between the last three runs:

- **Run two,** with another worktree's run on the computer: `scripts/test-runs.test.mjs` "says why it's waiting once the reason lasts", which then passed three times of three alone, and `e2e/stress.spec.ts` "a search keystroke updates within 100ms", at 103.8ms against 48.9ms the run before and 26.8ms the run after.
- **Run three:** four end-to-end tests timed out together, one on each worker. Three never began: their worker's own server took over 30 seconds to answer the sign-in every test starts with. The test before them took 20 seconds in place of 3, and every test after passed.

Still to do:

- **Tests that fail on a busy computer:** the two timing tests in run two failed on code that hadn't changed. The first now has `quotes`' fix here too, and the second was seen once. Both are under "Bills: harness improved", below.
- **The project owner, on the shared app** (plan's first risk): `npm start` against Supabase runs migration `0007` there. Then a bill number used twice for one supplier, which Postgres refuses in its own way, deleting an organization that has bills, and the clearing steps below, which now truncate `bills` too. Nothing here ran against Postgres: the migration was checked as the SQL Alembic writes for it.
- **Before merging:** `quotes` and `invoices` each add a migration `0007` too. The one-head test fails the merge until the later one is renumbered. The invoices change adds a Money section as well, and whichever merges second puts both under the one heading.
- **Not proven by a break:** the two new speed tests in `e2e/stress.spec.ts`, which only run in the full check.

## Bills: ui-check

The ui-check subagent looked at the pages this change adds or changes, signed in, at 1440 by 900 in light mode and dark mode, on a temporary database with the sample data, which was stopped after. It covered the top bar, the Bills table with its filter and its one-supplier view, the Add and Edit forms, the delete dialog, a bill's page overdue, unpaid, paid and missing, an organization's Bills panel with 14 bills and with none, the dialog that refuses to delete a supplier, and the Money section with both tooltips. It presses nothing that saves, so marking a bill, saving the form and confirming a delete stay with the tests. Its 41 screenshots are in `.playwright-mcp/`, which git ignores.

It found nothing broken and nothing off-brand, and two nits:

- **The timeline's axis figures were heavier than the spending chart's beside them:** 500, against the 400 the type table gives a chart axis. Fixed, at the owner's "you decide": `DueTimeline.tsx` no longer sets a weight, so the two charts read alike. The Money section's end-to-end test now checks the axis figures of both charts, and was seen to fail on each: on the timeline before the fix, and on the spending chart from a copy that was put back after.
- **A bill that doesn't exist leaves the browser's own 404 line in the console.** Left as it is. The same line shows for a missing deal, contact or organization, where the end-to-end tests name it (N4).

Left for a change of its own: the revenue chart's money and month labels are 500 too, in the CRM's `RevenueChart.tsx`, which this change doesn't touch. Either that chart or the type table's Chart axis line should change, and how the dashboard looks is the owner's call.

`npm run check` passed before the ui-check and again with the fix: 4,583 tests each time, with other worktrees' runs on the computer. The first run's list had one test from this change at 1.2 seconds, the Bills table test that shows each bill's values, which takes under 0.1 seconds alone. The second run's list had none.

## Bills: review

The reviewer went through the branch against `main` and found one Important bug and four nits. It can't run anything, so its three unconfirmed findings were tried in Chrome on a temporary database, which was stopped after.

**Fixed, the Important one: a double click on a row's Mark paid marked two bills (BL9).** The guard against a second press was kept for each bill. Once the first mark was saved and the bills read again, the table sorted the paid bill away and the next unpaid bill took its row. So the second press landed on a bill the guard had never seen, and that bill was marked paid too. On the sample data, three double clicks with 100, 150 and 250ms between the presses each marked two bills.

Now no Mark paid or Mark unpaid button marks anything from the moment a mark is saved until half a second after everything has been read again, whichever bill's button it is. A press on another bill while the first is still on its way goes through, as before, and so does the message's Mark unpaid. The same three double clicks on the fixed code each marked one bill. BL9, `frontend.md` and `testing.md` say so.

Four checks failed on the code as it was, and pass now:

- **`queries.test.tsx`:** a press on another bill within the half second, and one while a slower read is still going after the table has its bills back. One earlier test expected another bill to be markable in that half second, which is the fault itself, so it now expects the opposite.
- **`Bills.test.tsx`:** a press on the bill the table has moved into the marked bill's row.
- **`e2e/bills.spec.ts`:** in a browser, with the page's clock held still, a second click on the same spot sends nothing, and a third, once the half second is over, marks the bill under it.

What it costs: when marking bills one after another, a press that comes sooner than half a second after the table has caught up with the last mark does nothing, and the button doesn't show that. Nothing wrong is saved, and the next press works.

Left as they are, because the owner asked for the Important findings only:

- **A bill dated December 2, 9999 or later gets a 500 through the API,** not a message, because `add_bill` works out 30 days after the bill date even when a due date is sent (BL15). Confirmed: one dated `9999-12-01` is added, and one dated `9999-12-02` fails. Fixed since, under "Bills: independent review", which counted it Important.
- **No test that Add bill fills in the supplier on the one-supplier view** (BL13). The code does it, and the ui-check saw it.
- **An amount or a tax past $1 trillion gets "Enter an amount in dollars and cents",** not "Keep the amount to $1 billion or less" (BL14).
- **Not a fault:** the reviewer thought keyboard focus was lost after Mark paid under All. In Chrome it stays on the row's button where the row stays in the table, and moves to the search box where the row moves past the 50 drawn.

Two things were left for `docs/IMPROVE.md`, and are under "Bills: harness improved", below. The ui-check's browser stayed open on the Playwright MCP server for two and a half hours after its report, holding about 1.5GB while test runs were fitting their workers to the memory left. And the one end-to-end test that had to be seen failing waited 23 minutes for a turn behind two other worktrees' full checks.

`npm run check` passes with the fix: 4,586 tests, three more than before.

## Bills: harness improved

`docs/IMPROVE.md` was followed after the review fixes. This run read the review, the owner's messages, the Stop hook's results, the calls that hooks stopped and the agents' commands and tools, from the branch's three sessions and their three subagents, and searched the earlier changes' sessions for the same habits. The owner corrected nothing. They said "Leave the commits to me" three times, and no agent committed. The Stop hook ran 10 times, 44 minutes in all, and never failed.

**Review findings still open: no Important ones, and eight nits.** The first pass's three are under "Bills: review". The reviewer's own log showed that it had read all the code, but most of the tests only by their names, as its report said. So this run sent the tests to a second pass, which read every test file to its end and found nothing Important and five more nits:

- **No test holds the half second to the end of a slow read** (BL9). The double-click fix's slow-read test presses within milliseconds of the save, so it would still pass if the half second ran from the save. Worth fixing first, because it guards the review's one fix.
- **"Bills from one supplier" is never checked** (BL13). The test named for it only looks for "No bills match."
- **Nothing checks that a failed Money read leaves the dashboard's own part showing** (BL20), though `testing.md` says it's tested.
- **Two tests say more than they do:** `App.test.tsx`'s "adds the Money section below the dashboard's own" never checks the order, and a comment in `e2e/failures.spec.ts` promises a slow second press that the test doesn't make.
- **No test for the room kept for the timeline's money axis** (BL22).

**Found in merged code and not fixed here: a double click on a product's Archive archives two products.** It's the bills fault again. The guard is kept for each product, and only while the first press is on its way. Once the product is archived it leaves the table, the next one takes its row, and the second press archives that one. Tried twice on the sample data, with 150 and 250ms between the presses, and two products left the table each time. This run changes only the harness, so it's the owner's to put in a change.

Seven things had happened on two or more changes:

- **A review that left part of the change unread** (products, bills). `reviewer.md` now says to read every changed file to its end, a test by its body, a new file with Read and a saved output to its end, and to name what it left unread in its report's Reviewed line. `docs/REVIEW.md` says a review isn't finished while a changed file is unread. The Seen once entry is gone.
- **ui-check using a browser tool its list leaves out** (multi-user, company-settings, products, quotes, bills). Claude Code offers a subagent every tool of a server its file names, whatever its tool list says, so it typed on `multi-user` and ran its own Playwright code on the other four, 9 times here. It saved nothing, but only its instructions stopped it. Its hook now stops any browser tool the list doesn't name, reading the list from `ui-check.md`. `agent-hooks.test.mjs` failed first on each of five such tools and through the hook's script.
- **ui-check's browser left open** (company-settings, products, quotes, invoices, bills). On three of those the session closed it. Here it stayed open two and a half hours, holding about 1.5GB. `ui-check.md` now says to close it before the report.
- **A new area that ui-check wasn't told about** (products, bills; `quotes` and `invoices` added theirs by hand). `AGENTS.md` now asks a new area for its line in `ui-check.md`, and bills has its two: to read `bills.md`, and never to press Mark paid or Mark unpaid.
- **The Stop hook checking files a check had just passed.** Four of this session's five runs did, about four minutes each, with the owner waiting and two other worktrees' runs queued behind. A passing `npm run check` or `npm run check:quick` now notes a fingerprint of every file git tracks or would, by its contents, in `node_modules/.accountable-checked`, and the hook leaves the run out when the files now match it, that day. The new `scripts/checked-files.mjs` holds it. Its tests and the hook's failed first.
- **A choice handed back** ("you decide", "what do you think?"), seven times on four changes. `AGENTS.md` now says to give a pick and the reason with any question, and to make a small fix that a check or ui-check calls for without asking.
- **A second press that lands on another record** (products, bills). `docs/REVIEW.md`'s Bugs pass now follows a second press to wherever it lands.

Four went to Seen once: the reviewer's `sed -n '/truncate/p'` stopped by its hook, the test run that had to fail waiting 23 minutes for a turn, the unconfirmed finding that didn't happen, and the test that passes with a weaker fix. `docs/IMPROVE.md` itself now says to read each subagent's own log, to count the Stop hook's time, and to look in merged areas for a fault the review found.

Seen by hand, since no test starts git: with the fingerprint noted, the hook's script ended in under a second with nothing to say. With one new file in the folder the fingerprint no longer matched, and with the file gone it matched again. The fingerprint of this branch's 568 files takes about 0.1 seconds.

**For the merge:**

- **`.claude/agents/ui-check.md`:** `quotes` and `invoices` each add their area file to item 1 of "Before you start", and `invoices` adds to the list of things never to press. Bills' additions are on lines of their own, item 5 and the two paragraphs after that list, so they merge without a conflict. Fold item 5 into item 1 while settling the other two.
- **`scripts/test-runs.test.mjs`:** `quotes` gives "says why it's waiting once the reason lasts" up to 2 seconds to say so. That test had failed under load in this branch's build and on `invoices`, and it failed this run's first check with no other run on the computer. So bills now has `quotes`' change to that file, as commit `75b4445` has it and nothing else, which merges without a conflict while the two stay the same.
- **Nobody else changes** `AGENTS.md`, `docs/REVIEW.md`, `docs/IMPROVE.md`, `reviewer.md`, or the hook scripts and `scripts/checks.mjs`. All three branches change this file, `docs/specs/testing.md` and `docs/specs/architecture.md`, so each needs the others' lines kept.
- **Not weighed:** `harness`, `my-day4`, `my-day5`, `my-week2day2` and `week1day3-charlie` are older lines that aren't on their way to this `main`.

`npm run check` passes: 4,608 tests, the 22 new ones being the hooks'. The first run failed on that one timing test, and the second passed with `quotes`' change to it.

## Bills: independent review

A second reviewer, working on its own, read all 89 changed files and left `docs/changes/bills/independent-review.md`: one Important finding and five nits.

**Fixed, the Important one: a bill dated in the last days of the year 9999 got a 500 (BL4, BL15).** `add_bill` worked out 30 days after the bill date before it looked at the due date that was sent, and no date comes after December 31, 9999. So a bill dated December 2 of that year or later crashed, with a due date or without one. The first review had the same fault as a nit. Now the 30 days are worked out only when no due date is sent. Where there's no such day, the bill is refused with "Enter the due date" beside the due date, in the same reply as its other faults. BL4, `backend.md` and `testing.md` say so.

Two tests in `test_bills.py` failed first, with the crash: bills dated December 2 and December 31, each sent with its due date, and a bill dated December 2 sent with none, alone and with a supplier that doesn't exist. A bill dated December 1 is still due on the 31st.

Its five nits are left as they are, because the owner asked for the Important findings only. Each was already in the reviews above: the message past $1 trillion (BL14), "Bills from one supplier" never checked and Add bill's supplier on that view never checked (BL13), no test of the dashboard's own part beside a failed Money read (BL20), and no test of the room kept for the timeline's axis (BL22). With the two it didn't list, the test of the half second after a slow read and the two tests that say more than they do, seven nits are open.

`npm run check` passes: 4,610 tests, the two new ones being these. The first run failed on one speed test that this fix doesn't touch, "a search keystroke updates within 100ms", which read 102.4ms in a run where every speed test was slower than usual, and the second run passed. It's the second time on this branch, after 103.8ms in the build, so it's one for the next run of `docs/IMPROVE.md`: a timing that the rest of the computer can push past its limit.

A second independent review, `docs/changes/bills/independent-review-cp.md`, found no Important findings and no nits, so nothing was changed for it. It doesn't say which commit or which files it read, and it names none of the seven nits the other reviews found, three of which were checked against the code here. So it adds no finding, and it isn't a reason to count those seven closed. `npm run check` passed again with that file in the folder, on the same 4,610 tests.

## Quotes: design

On the `quotes` branch, `docs/spec.md` and the area files now describe Accountable with quotes in it, as it will be once the branch merges. Nothing is built yet. `docs/specs/quotes.md` is new, with QT1 to QT33 and the screens, the quote document included, and the intent is in `docs/changes/quotes/intent.md`.

The spec settles these, which the intent left open. The owner hasn't agreed them yet, so none is in the intent:

- **The company's details on a sent quote.** Sending fixes the company's name, address, email and phone on the quote, as it fixes the tax and Prepared for. The intent fixes only the tax and the two names, and says the PDF has the company's details from Settings. Left to follow the settings, a sent quote's PDF would change whenever the company's address did.
- **Accepting needs an open deal with no accepted quote.** So accepting is always what wins the deal, and a deal dragged to Won or Lost first has to be moved back before one of its quotes can be accepted. The page shows Accept only then, and otherwise says why. That is also what stops a won deal's other sent quotes being accepted, which the intent asks for.
- **A draft can't be declined.** The intent says a draft made by mistake stays a draft, and that a sent quote can be declined by hand. So an unwanted draft counts in the Draft figure for good, unless it's reworked into the deal's next quote.
- **Sending and adding need an open deal too,** and sending needs at least one line, an organization on the deal, a valid-until date of today or later, and a company name in Settings.
- **Nothing is saved until Save quote,** so a New quote that's abandoned never uses up a number. Copy to new draft saves at once.
- **Where a quote starts:** an open deal's Quotes panel, and the Quotes section, which first asks which open deal.
- **Asking first:** Mark as sent, Accept and Decline each ask, because none can be undone.
- **Prepared for is two names:** the organization's and the main contact's, with no email or address.
- **Any saved quote can be downloaded.** A draft's PDF is marked Draft.
- **Copies** are on the same deal, with a new number, 30 more days and the original's lines as they are.
- **Value means before tax,** in the figures above the Quotes table and the panels, as a deal's value is. The table and the quote show the total too.
- **The six figures above the table are also its status filter,** as on Contacts.
- **Limits:** 100 lines a quote, and Q1 now covers 1,000 quotes with 5,000 lines, a 100-line preview within 100ms and its PDF in under a second.
- **The preview is one sheet that grows,** and the PDF breaks into pages. It stays white with Midnight ink in dark mode, through four paper tokens, because it shows the paper the customer gets.
- **No timeline entry** for sending, accepting or declining, beyond the deal's move to Won. Quotes aren't in the top bar's search or on the dashboard.
- **PDF:** fpdf2, with static TTF copies of the brand fonts in `backend/accountable/quotes/fonts/`, and `pypdf` for the tests to read the PDFs back. The intent wants the plan to make the case for any new dependency, so the plan can still change this, and the spec with it.
- **The CRM:** `crm/rules.py`'s `change_stage` takes a value, which accepting a quote passes, so the quotes area never writes a deal itself.

The course's own spec for quotes, commit `a92f0dc`, was read for its layout and for what it covers. This one differs from it where the owner's answers do: accepting leaves the deal's other quotes alone rather than declining them, a draft can't be declined, Prepared for has no email, and the ids are QT, as `docs/spec.md` agreed.

For the build: the SQL under Clear the sample data needs `quote_lines` and `quotes` in its `truncate`, the run instructions should mention Quotes, and the font files have to be fetched once from Google Fonts, the build's one step that needs the internet. The migration is `0007`, which the second and third features to merge renumber.

## Quotes: build

Built on the `quotes` branch, following `docs/changes/quotes/plan.md` through its four phases, each ending with `npm run check:quick` passing. Quotes is the seventh section: a quote on an open deal, with lines from the price list, the tax from Company settings, a live preview beside the form, Mark as sent, Accept, which wins the deal at the quote's value, Decline, Copy to new draft and Download PDF. Migration `0007` adds `quotes` and `quote_lines` with no rows, so an existing local copy and the team's Supabase database start with an empty Quotes section. Nothing is committed: the owner makes the commits.

- **The PDF was proved first.** fpdf2 2.9.0 came with fontTools 4.69.1 and Pillow 13.0.0, as wheels, and pypdf 7.4.2 joined the dev group. The two font families came from Google Fonts' repository as variable files, and fontTools cut the three static files in `backend/accountable/quotes/fonts/` from them once, beside each family's OFL text. A 100-line quote draws in about 0.15 seconds here and every word and figure reads back.
- **Where the build went past the plan's list of files.** `components/DataTable.tsx` can now have rows with no Edit or Delete, its own words when it's empty, and words for a filter with no rows, which QT29 and QT31 need and every other table leaves alone. `styles.css` keeps the focus ring on a date box while any part of it has focus: Chrome's calendar button is a Tab stop inside the box where `:focus-visible` is false, which the keyboard test found on the quote form's Valid until box. The deal and activity forms' date boxes gain the same ring. `status.ts` is `status.tsx`, because it holds the status chip.
- **Words the spec didn't have, now in `quotes.md`.** A move QT2 doesn't allow: "QT-0004 has already been sent.", "QT-0004 is still a draft. Mark it as sent first." and "QT-0004 has already been accepted." A new quote or a copy on a closed deal: "This deal is closed, so it can't take a new quote." The owner hasn't agreed these.
- **Also decided in the build, and in the spec now.** A line's error is named from 0, as `lines.0.quantity` for the first line. A draft on a deal that has closed can still be saved, though not sent. The preview's foot has the quote's number alone, with no "Page 1 of 1", because it's one sheet that grows. A line too long for any page, such as a 10,000-character description, runs on from one page to the next, the only thing that does. The PDF's Qty, Unit price and Amount columns are as wide as their widest figure. A quote's page reads the database twice and the list once, held by `test_limits.py`, because each read is a round trip on the shared app.
- **Found by the tests.** fpdf2 swaps `{nb}` in any text for the number of pages, so a description with `{nb}` in it would have printed a number: the placeholder is turned off. React Hook Form hands out the form's own lines, not a copy, so "what was sent" changed as more was typed and typing during a save was lost: the page takes a copy. The seven sections broke two tests that counted six stops in the top bar, which now count from the sections list.
- **Found by hand, in Chrome on a temporary database.** The PDF's foot had the quote's number in Instrument Sans, and it's in JetBrains Mono now, with a test that names each font. The Draft chip on the PDF had square corners, because fpdf2 shrinks a radius of half the height or more. The preview and the PDF were compared side by side for a three-line quote and a 100-line one, the Quotes table, a draft, a sent quote and both panels were looked at in light and dark at 1280 by 720 and 1440 by 900, and New quote to Mark as sent was done by keyboard alone. One nit is left: a draft's chip beside the page title is in the quiet tone, which is the page's own color, so there it reads as the word alone.
- **The sample quotes.** 40 of them: an accepted quote at each of the 15 deals won in the last three months, at the deal's value to the cent, accepted by whoever moved the deal to Won at that moment, and 25 on the 16 deals in Proposal and Negotiation: 9 drafts, 13 sent, 2 expired and 1 declined with a newer quote on its deal. A seed takes about 0.05 seconds longer for them.
- **Tests that changed.** `test_cli.py`'s check that seed starts each count at 1 now expects the sample quotes to be QT-0001 to QT-0040 and the next to be QT-0041. `test_every_route.py`'s check that no read lets another origin see its reply adds a deal first, because `GET /quotes/new?deal_id=1` is a 404 without one. `test_delete.py`'s "no area holds a deal yet" is now "quotes hold their deal".

`npm run check` passes: 4,635 tests in 10m 02s, while another test run shared the computer, with 283 end-to-end tests and the 12 speed tests among them. No test this build adds took a second or more. The old ones on that list were the known four kinds, the `test_cli.py` tests that seed the whole sample data, and `test_sample_data.py`'s check that the content is the same each time, which fills every area twice and now fills the quotes too. At the limits, with 1,000 quotes and 5,000 lines, the Quotes table opens in 169ms, a keystroke in a 100-line quote updates the preview in 35ms, and its PDF arrives in 223ms.

**Agreed by the owner on 2026-12-30:** the quote document stays white with Midnight ink in dark mode. They saw the white sheet on a quote's page in the Dark theme and asked about it. Checked in Light, Dark and System, with the computer light and dark, the sheet, its Draft chip and its headings' band are the only light surfaces in dark mode, and the Quotes table, its figures, the form and the panels all follow the theme. Given the choice of the sheet following the theme, with the PDF then no longer matching the preview's colors, they kept it white. So that one is no longer among the choices in [Quotes: design](#quotes-design) still waiting for them.

**A harness test that failed under load, fixed.** A later `npm run check` failed one test, with the quotes code untouched: `scripts/test-runs.test.mjs`, "says why it's waiting once the reason lasts". The bills worktree's end-to-end tests were running beside it, and the code checks took three to ten times their usual time. The test waited a fixed 100ms and then expected a waiting run to have said why. A run says so only after two looks, each asking the other runs over sockets, which that load stretched past 100ms. Alone it passed 3 runs in 3, and with 26 busy processes beside it it failed 1 in 4 the same way, with no call counted. Seven checks in that file lean on the same 100ms, so each now waits, for up to 2 seconds, until the run has said it, and the one that failed then waits its 100ms again before counting the calls, so it still catches a second one. With the same load it passed 10 runs in 10. The file is the same on `main`, `bills` and `invoices`, where it can still fail this way until this merges.

**Two new tests made quicker.** The first test in `Quote.test.tsx` and in `Quotes.test.tsx` took 1.0 to 1.1 seconds in two full checks in a row, both while another worktree's run shared the computer, which counts as a failure for this change. Alone they took 0.2 to 0.4 seconds, most of it asking the page for things by role, which makes the test's page work out every element's role and name each time. Both files now find a title, a button or a link by its tag and its words, and a panel, a line or a dialog by an attribute, as `testing.md` says to for full tables. Alone, the two tests now take about 0.1 seconds, and only five of the 79 in those files take more than that.

**ui-check, on 2026-12-30.** The ui-check subagent looked at every page this change adds or changes, signed in, at 1440 by 900 and 1280 by 720, in light and dark: the Quotes table and its filters, a quote in each status, a new draft, the closed-deal and missing pages, the dialogs, the panels on three deals and an organization, the top bar's seven sections and the date boxes' focus rings. It found one thing broken, nothing off-brand, and two nits. Its screenshots are in `.playwright-mcp/`, which git ignores.

- **Broken, and fixed:** at 1280 wide the All figure's amount was cut short, as `$1,035,209.…`, because 13 characters at 24px need 181px and the button gives 174px. Each amount is now at the headline size, or only as much smaller as fits its button: 22px for that one at 1280, and 24px for all six at 1440. `quotes.spec.ts` checks that no amount is cut short at 1280, and was seen to fail first.
- **Nit, fixed after:** a sent, accepted or declined quote's page had two scrollbars, and so did a new draft's. The sheet's box was as tall as the window but started 136px down the page, under the top bar and the title, so the page scrolled by 136px and the sheet scrolled inside itself as well. A quote's page is now as tall as the window, as the Dashboard and the Pipeline are, and its two columns each scroll by themselves under the title and buttons, with the thin scrollbar the Dashboard's lists have. A quote with no form has one scrollbar, the sheet's. A long draft's form scrolls in its own column, so Save quote and the preview stay in view, where before the title and buttons scrolled away with the page. Under 720px tall the page scrolls too. Two tests in `quotes.spec.ts` hold this, and were seen to fail first, with the page scrolling by 136px and by 1,230px. Looked at in Chrome on a temporary database at 1280 by 720 and 1440 by 900, in light and dark, and at 1280 by 600 and 1440 by 1400.
- **Nit, left:** a quote that doesn't exist logs one line in the console, "Failed to load resource: 404". The browser writes that line itself for any reply of 404, and a page can't stop it, so every missing record's page has it: `start.spec.ts` and `menu.spec.ts` expect it for a missing deal, contact and organization. It isn't something this change caused, and the only way to lose it is for the backend to stop answering 404 for a missing record, everywhere. No end-to-end test opens a missing quote. `Quote.test.tsx` covers that page.

After the harness test, the two quicker tests and the figure's fix, `npm run check` passes again: 4,636 tests in 19m 27s, with two other test runs sharing the computer for much of it, and no test this build adds among those that took a second or more.

After the scrolling fix, `npm run check` passes: 4,638 tests in 13m 33s, with 286 end-to-end tests. One test this build adds was among those that took a second or more, for the first time in five full runs and with another run busy on the computer: `QuoteForm.test.tsx`, "Add product adds the product chosen as a new line at the end", at 1.1s. Alone it takes 0.14s. If it's there again on the next run, it needs making quicker.

**Review, on 2026-12-30.** The reviewer subagent read the branch against `main`, five commits and 79 files, with style left out, and ran nothing. It found four important things and five nits, and nothing on security, the migration or the speed. Each of the four was checked against the code before anything changed.

- **Fixed: a save could put the old values back.** `useSaveQuote` dropped the save's reply and relied on reading the quote again. If that read failed, the form was filled again from the quote as it was before the save, under "Quote saved.", and Mark as sent would then send what wasn't on screen. The reply now goes straight into the query cache, as the settings' save does. `Quote.test.tsx` fails the read after a save, and was seen to fail first with 40 where 50 was saved.
- **Fixed: a save was refused after a teammate removed one of its lines,** with "This line isn't on this quote", where QT15 says the last save wins. The form now sends each saved line's product beside its id, and a save that names a line on no quote any more puts it back as a new line of that product. Another quote's line, a line sent twice, a removed line with no product beside it and any id on a new quote are refused as before, and so is a line whose product was archived meanwhile, with the archived product's words. Three tests in `test_quotes.py` and one in `quotes.spec.ts` hold this, each seen to fail first.
- **Fixed: typing during a new draft's first save was lost,** because that save opens the quote's own page, whose form is a new one. What was typed meanwhile, and the box in focus, now go with the navigation and are taken once, so a reload still shows the quote as saved. Two tests in `Quote.test.tsx` and one in `quotes.spec.ts` hold this, each seen to fail.
- **Left, by the owner's decision on 2026-12-30: the PDF leaves out characters its fonts don't have.** Instrument Sans has the Latin alphabet with its accents, the euro sign and curly quotes, and no Greek, Cyrillic, Chinese, Japanese, Arabic or emoji, read from the font files. QT28 now says so as a known limit.
- **Nits, left for the owner to decide:** Copy to new draft leaves the page with unsaved edits dropped and no warning. Mark as sent on an untouched page that hasn't read again can send a teammate's newer lines. Cancel during Mark as sent, while its save is running, closes the dialog but the quote is still sent. A company address of about 50 lines runs off the PDF's first page. A refused Accept, Decline or Send leaves the page as it was until the window is used again.
- **Seen while fixing, and left:** Mark as sent and Decline also drop their replies and rely on the read after them, as the save did. There the cost is only a page that stays behind, with the message that it couldn't be read again, until the window is used again.

After the review's fixes, `npm run check` passes: 4,646 tests in 20m 38s, with 288 end-to-end tests, while another run shared the computer. Six of this build's backend tests were among those that took a second or more, each for the first time: four in `test_quotes.py` (an add that crashes gives its number back, a quantity of a million, the first save's number and date, the valid-until date) at 1.4s to 1.6s, and two in `test_quote_pdf.py` (a description longer than a page, 100 lines) at 1.1s and 1.2s. The Add product test from the run before wasn't there. Any that is there again on the next run needs making quicker.

**Two PDF tests were on the slow list two runs in a row,** in the check after the review's fixes and in the next, which took 29m 16s with two other runs on the computer: `test_100_lines_run_onto_further_pages_each_with_the_headings_and_its_number`, which pays for drawing and reading back the 100-line PDF that the two tests after it share, and `test_a_description_too_long_for_one_page_runs_on_with_every_word`. Alone they took 0.18s and 0.24s. Both are quicker now:

- **The fonts.** About a third of the time a short quote's PDF took was fontTools going through the fonts' layout tables (GDEF, GPOS and GSUB) as fpdf2 wrote the PDF out. fpdf2 never reads them, because it places each character by its own glyph. The three files in `backend/accountable/quotes/fonts/` now have none, with their outlines, widths and names untouched, and are half the size. Every page of four quotes, a 100-line one and one with accents and signs among them, is drawn byte for byte as before, and reads back the same. A test holds that the tables stay out, and was seen to fail first.
- **The long description** is 700 words over three pages, where it was 1,500 over five. A page that is all description is still among them.

Alone the two now take 0.15s and 0.10s. The 100-line one can't go much lower without drawing fewer than 100 lines, which is what it's there to show.

After that, `npm run check` passes: 4,647 tests in 27m 13s, about ten minutes of it waiting for a turn behind two other runs. Neither PDF test was among those that took a second or more, and no test of this build's was there for a second run in a row. Ten tests in `test_sample_data.py` were there for the first time, at 1.0s to 2.1s, two of them this build's, on the next quote's number and on the quotes being filled last. Each seeds a fresh database, which takes 0.26s to 0.6s alone, so they're the ones to watch on the next run.

Still to do: the nits the review's second pass left, under Quotes: harness improved below, and the owner's walk on the shared app, which runs this change's migration on the team's database, `0008` since [the merge with `main`](#quotes-merged-with-main), and is the proof that the fonts reach Render.

## Quotes: harness improved

`docs/IMPROVE.md` was run on `quotes` on 2026-12-30, after the review's fixes. It used the review, the owner's messages in the branch's two sessions, those sent while the agent was working included, the Stop hook's results, the agents' shell commands, each subagent's own log, and the other worktrees' records and harness commits.

**Open from the review, for the review fixes.** The first pass had read most tests by their names and left 13 spec files unread, and nothing had reviewed its fixes. A second reviewer pass read those, every test by its body. It left nothing unread, and found two Important things and five nits:

- **Important, fixed after, below: a change typed back to what it was, while a save is on its way, was lost** (QT15). With 40 saved, type 41, press Save quote, and type 40 before the reply: the form ends up showing 41. `useQuoteForm` in `frontend/src/quotes/QuoteForm.tsx` fills a form from the newest reply while nothing in it differs from what it was filled with, and typing the old value back makes that so. Tried in Chrome with a throwaway end-to-end test that held the reply back, on the code as it is and with the save as it was before the review's fixes: 41 both times, so it's older than the fixes. The same steps keep 40 in `Quote.test.tsx`, whose stand-in backend answers at once.
- **Fixed here: the index in `docs/spec.md`** said `running.md` holds M1 to M7 and `deploy.md` W1 to W9, though the design added M8 and W10. The new check below can't pass until the index is right, so this run put it right.
- **Open, nits:** `test_a_long_name_wraps_within_its_column` only counts the words read back, so it would pass with nothing wrapped. A line the save put back keeps its old id in the form if something was typed during that save, so the next save puts it back again. No PDF test draws the accents and signs QT28 says the fonts hold, which is the test that would catch a bad cut of the fonts. No test leaves a page with unsaved typing and comes back, or checks focus after an ordinary save. The PDF test that renames an organization patches it by the deal's id, which works only while both are 1.
- **A test that couldn't fail, tightened after, below:** "leaves a typed form alone when a newer reply arrives" in `Quote.test.tsx` still passed with the `!isDirty` guard taken out of a copy of `QuoteForm.tsx`, because it looks before the form would have been filled again.
- **Open, older than this change:** B2 in `docs/specs/settings.md` still says "one of the five sections", and there are seven.

**What had happened more than once,** with what this run changed:

- **A screen that fits at 1440 and not at 1280.** The top bar's date wrapped on `products`, the settings page ran 9px past the window on `company-settings`, an amount on the dashboard's Money band had 4px to spare on `invoices`, and here the All total was cut short and a quote's page scrolled by 136px. `quality.spec.ts`, which already opens every screen at both sizes, now fails on any figure cut short, and was seen to fail on the old All total at 1280 and pass at 1440. `ui-check.md` now measures every page it checks at 1280 by 720, whatever size it was asked for: until now it checked 1440 alone unless told.
- **A fault that needs something still on its way.** A late 401 and a move that finished after sign-out on `multi-user`, a second press that landed on another record on `bills`, and here typing during a first save, a read that failed after a save, and the open finding above. The unit tests can't show the open one, because their stand-in backend answers at once. `docs/REVIEW.md` now has a pass for a form that saves, and says the fixes get a pass of their own. `AGENTS.md` says a test that something doesn't happen is seen to fail with the guard taken out, and that a fault needing a late reply is tried end to end with the reply held back.
- **A count in the spec kept in step by hand.** B2's five sections, and here the two ranges in the index, which the design, the build, ui-check and the first review pass all went by. `scripts/spec-index.mjs` compares the index with every file in `docs/specs/`, and finds an id used twice too, as two branches can each take the next one. `scripts/spec-index.test.mjs` runs it on the spec in every check, and failed on the two ranges first.
- **The slow-test list from a shared run.** `company-settings` had it twice, `invoices` made tests quicker twice because of it, and here two PDF tests that take 0.18s and 0.24s alone were on it twice, which led to the fonts being cut down and one more full check. `AGENTS.md` and `docs/specs/testing.md` now say a test on the list two runs in a row is a failure only at 0.3 seconds or more alone, the line `testing.md` already drew, and `AGENTS.md` says how to time one alone.
- **"How long?"** The owner asked on `harness` and again here, where the eighth full check sat ten minutes in a queue. `AGENTS.md` now says to give the likely time before starting `npm run check`, and to say when it's waiting for a turn.
- **`docs/STATUS.md` said more than was tested.** It said typing during a save is kept, which held only for a saved draft, and that `menu.spec.ts` expects a missing quote's 404 line, which it expects for a deal. `AGENTS.md` now says to write only what a test or a command showed, and to name the case.
- **A look the owner first met on screen.** The message drawn like a box on `company-settings`, and here the sheet that stays white in dark mode, which the design's concerns didn't list and the owner asked about. `AGENTS.md` now says to list each place a screen departs from the rest of the app with the concerns. This takes the box entry out of Seen once.

**Seen once,** now in `docs/IMPROVE.md`: the port another worktree's app had, a check run again on files it had just passed, and characters nobody saw on the PDF.

**Already fixed on `bills`,** in its commit `3596022`, and seen again here, so not repeated: the reviewer leaving files unread, ui-check using `browser_run_code_unsafe`, which its list doesn't name, nine times, and leaving its browser open, and the Stop hook checking again what a check had just passed. Here it ran 12 times for 59 minutes and never failed, and all 8 runs in the build's session followed a check that had passed on the same code. `npm run check` itself ran 9 times on this branch.

**What the merge needs to keep from both:**

- `.claude/agents/ui-check.md`: this branch's step 1 is `main`'s again, and its own additions are on lines of their own: step 5 for the Quotes pages, which `bills` numbers 5 too, the paragraph on 1280 by 720, and the line on Copy to new draft and Download PDF.
- `AGENTS.md`: five additions here, each a paragraph or sentence of its own, beside the three on `bills`. The slow-test sentence is changed in place.
- `docs/REVIEW.md`: a new pass in the list, and a paragraph before Important, where `bills` adds one too.
- `docs/IMPROVE.md`: a sentence on its opening line, four new places to look at the end of step 1, and Seen once, where `bills` changed the list too.
- `docs/specs/testing.md`: the Speed paragraph is one line that `bills` and this branch both changed.
- `scripts/test-runs.test.mjs` is the same file on `bills` and here. `invoices` still has `main`'s, which can fail under load.
- `e2e/helpers.ts` lists the top bar's sections, and each branch adds its own. The tests count them from that list.
- After the merge, `quality.spec.ts`'s new check runs on the bills' and invoices' screens for the first time.

**For the owner to decide:** a line in `docs/STANDARDS.md` that a form that saves is tested end to end with its reply held back, for typing meanwhile, a change typed back, and a teammate's save. And whether `npm run dev` should take the next free ports by itself.

`npm run check` passes, with 4,653 tests.

## Quotes: fixes after the second review pass

- **A change typed back to what it was while a save is on its way now stays** (QT15). A draft's form takes no reply while a save of its own is on its way, and the page puts what was typed meanwhile over the save's reply once the save is done, as it already did for other typing. `quotes.spec.ts` holds the save's reply back, types 41 back to 40, finds 40 in the box with 41 saved, and saves the 40. `Quote.test.tsx` does the same with the read after the save held back, which is what lets a unit test show it. Both were seen to fail first, with 41 in the box.
- **The test that couldn't fail can now.** "leaves a typed form alone when a newer reply arrives" waits until the page shows who made the newer change before it looks at the form. With the guard taken out of a copy of `QuoteForm.tsx`, it fails with 60 where 41 was typed.
- **Found on the way, for the owner: the Company settings page loses the same change** (B10). Tried in Chrome on a temporary database with the save's reply held back: a company name changed, saved, and typed back before the reply, came out as the changed name. `SettingsPage.tsx` fills a form that has nothing different from what it was filled with, as the quote's form did. It's on `main`, so this branch leaves it.
- **Two Company settings tests looked at the page too soon.** After the full check below had passed, the Stop hook's quick check failed once on "saves once, however quickly Save settings is pressed" in `SettingsPage.test.tsx`, with another run busy on the computer. It waited for "Settings saved." to be asked for, then read the page at once. Measured three times, the rate box still holds the typed 8.50 at that instant, and the saved 8.5 is drawn a moment later, so the test passed only when that redraw came first. It and "keeps what's typed while a save is on its way", which read the page the same way, now wait for the page to show what was saved. The failure itself couldn't be made to happen again: the test passed 19 more times, alone and with its whole file, 16 of them with 24 to 26 busy processes beside it. `AGENTS.md` now says a test waits for the page, not for the message.

Still open: the second pass's five nits, and B2's five sections.

`npm run check` passes, with 4,655 tests. After the two settings tests were changed, `npm run check:quick` passes, with 4,354.

## Quotes: independent review fixes

`docs/changes/quotes/independent-review.md` read the branch through `a3ce7c8` without running anything, and found two Important things. Both were checked against the code first, and both are fixed.

- **A line's refusal could show under another line** (F2, QT15). The backend names a line's error by its place in the request, and the form put it under whatever line was at that place when the reply came. A line removed while the save was on its way moved the lines below it up, so a refusal for the removed line showed under the one that took its place. Each line in the form now has a key of its own, and a refusal goes to the line it was sent for, wherever that is by now. If that line has gone, it shows as a message with the line's name. Two tests in `QuoteForm.test.tsx`, one in `Quote.test.tsx` and one in `quotes.spec.ts`, which archives a product, holds the refusal back and removes the line, each failed first.
- **Two cases `docs/REVIEW.md` asks for had no end-to-end test with the reply held back.** `quotes.spec.ts` now holds the page's save back while a teammate's save lands, and finds both in the form and on the record. And it holds the save back, makes reads of the quote fail, and finds what was saved in the form. Both pass on the code as it is, so each was seen to fail from copies: with nothing read again after a save, the teammate's value never shows, and with the save's reply left out of the cache, the box goes back to 40.

`npm run check` passes, with 4,661 tests.

A second independent review, `docs/changes/quotes/independent-review-cp.md`, found nothing Important and no nits. Nothing changed for it, so the check wasn't run again: every changed file was last saved before that check began.

## Quotes: merged with main

`main`, with Bills in it, was merged into `quotes` on 2026-12-30. Git stopped on 36 files. What the merge settled:

- **Migrations:** both branches added `0007` on top of `0006`. Bills merged first, so this branch's migration is now `0008_quotes.py`, with `down_revision = "0007"`, and its upgrade test starts from a database at `0007`, with the bills table in it, as the team's will be. No database on this computer had run the old `0007`: none of the four worktrees but the main checkout has a `data/` folder, and its `data/accountable.db` is at `0004`, read without changing it. The team's Supabase database wasn't looked at. If `quotes` was ever started against it before this merge, it's at `0007` with the quotes tables and no bills table, and the merged app would stop at `0008`, so that needs settling before the walk on the shared app.
- **Top bar:** eight sections, with Bills seventh, as on `main`, and Quotes eighth, because a later area adds its section to the end. N1, the shell's screen, QT1 and the search box's screen say eight. The tests count from the two lists of sections, so only `App.test.tsx`'s title and `main.test.tsx`'s list of names changed. The Bills table's Tab count in `quality.spec.ts` was a figure for seven sections, and now follows the list as the others do.
- **An organization's page:** the Bills panel comes straight after the page's own, which the bills' test in `App.test.tsx` holds, and the Quotes panel below it. R7 says so. A deal's page has the Quotes panel alone, and the dashboard the Money section.
- **Holds:** two now, a bill on its supplier and a quote on its deal. `test_delete.py` had a test on each branch saying its own hold was the only one. They're one test that expects both, in the order `main.AREAS` gives them. D4, the terms in `docs/spec.md`, `backend.md` and `testing.md` name both.
- **The shared table:** `DataTable` keeps both changes: rows with no buttons, its own words when it's empty and for a filter with no rows, from quotes, and a button of the area's own before Edit, from bills. Its types allow that button only on a table that has Edit.
- **Seed, empty and the limits:** `cli.fill_sample` fills the bills after the company's settings, and the quotes last. Seed and empty count the bills, then the quotes. `limits_data.py` fills 2,000 bills and 1,000 quotes.
- **Two places git merged without a conflict, and wrongly.** In `limits_data.py` the bills' rows had landed inside the quotes' helper, where the names they use don't exist. They're back in `fill`. In `test_limits.py`, the test of how often a screen asks the database had lost the bill's id from its addresses, because quotes had moved that line into a helper. Both would have failed in the first test run, and neither showed as a conflict.
- **Clearing the shared app:** the `truncate` under Clear the sample data names `quote_lines`, `quotes` and `bills` in its one statement, and C11 says why.
- **Harness:** `AGENTS.md`, `docs/REVIEW.md` and `docs/IMPROVE.md` keep both branches' additions. In Seen once, each branch had taken out the entry it had turned into a rule, and both are out. `ui-check.md` has the bills' item 5, the quotes' as item 6, and both lines on what never to press.
- **Layout tests:** `layout.test.ts` expects both `bills/` and `quotes/` among the later areas, and keeps each area's own test of what it may import.

`npm run check` passes, on its first run after the merge: 5,422 tests in 9m 43s, of which 3,485 backend, 1,608 frontend, 315 end-to-end and 14 speed. Before it, the backend's and the frontend's unit tests had passed when run by hand. At the limits with both areas' records in, the dashboard's data arrives in 33ms and the Money section's in 26ms, Bills opens in 222ms and Quotes in 205ms, a keystroke in a 100-line quote updates the preview in 8ms, and its PDF arrives in 235ms. Seven unit tests took a second or more, while the summary said another run was busy on the computer: six of the four known kinds in `testing.md`, and `Timeline.test.tsx`'s "shows more after 50 entries" at 1.1s, an older test that neither change touched. `quality.spec.ts`'s check for figures cut short ran on the bills' screens for the first time and found none.

For the owner to decide, since the merge chose them: Quotes after Bills in the top bar and on an organization's page, where Products, Quotes, Bills and Deals, Quotes, Bills would keep selling together. Either is one line in `App.tsx` and `e2e/helpers.ts`, plus the bills' test of where its panel sits.

## Invoices: design

On the `invoices` branch, `docs/spec.md` and the area files now describe Accountable with invoices and payments in it, as it will be once the branch merges. Nothing is built yet. `docs/specs/invoices.md` is new, with requirements IN1 to IN37, the company settings gain B18 to B21 for how invoices look, and the intent is in `docs/changes/invoices/intent.md`.

The spec settles these, which the intent left open:

- **One layout for the preview and the PDF (IN20).** The backend places everything on an invoice's page, and the preview and the PDF each only draw that. It's what makes "a PDF that looks like its preview" something a test can hold to, for every design, color and logo, and it leaves one copy of each design to keep. The cost is that the live preview asks the backend each time typing pauses.
- **The PDF library.** The spec names ReportLab, with Pillow, which it needs. Both resolve with uv for Linux as ready-made wheels, with no system packages. They're new dependencies, and the plan still has to make the case for them.
- **Fonts on the PDF.** The same three typefaces as the app, as TrueType files in the backend, because the Fontsource packages hold only web fonts.
- **Where the look lives.** The design, the accent color and the logo are company settings, kept and saved in `company/` with the rest of the Company settings form, so one Save settings saves them and a later area can read them. The sample invoice beside them is the invoices' own, handed to the page through `App.tsx`. The logo's bytes sit in the settings' one row and no ordinary read selects them.
- **The logo travels as JSON.** It's base64 text in the settings' save, so the API still takes nothing but JSON, and the backend checks it by reading it as a picture.
- **The three designs:** Classic, Modern and Minimal, each using the accent color its own way, with the app's fonts on white paper in both modes.
- **Statuses.** Four are kept, draft, issued, paid and void, and six are shown. Part paid and overdue are worked out on each read, and an overdue invoice that's part paid shows as Overdue.
- **Limits the intent didn't give:** 1 to 100 lines, Bill to of up to 8 lines and 500 characters, a logo of up to 2,000 pixels a side as well as 1 MB, 4.5:1 against white for the accent color, a payment dated today or earlier, and no issuing until a company name is saved.
- **Deals.** An invoice holds its deal and not its organization. A deal with invoices can still change stage, and an invoice's organization is its deal's as it is today.
- **Search.** The top bar's search doesn't find invoices. The Invoices table's own search does.
- **The Money section** is headed Money, with panels that name themselves, Customers owe and Payments received, as the bills intent expects, so whichever of the two merges second puts both under the one heading.
- **Sample data.** One void invoice with its replacement, beyond the statuses the intent lists, so that every status has an example, and a payment in each of the last 12 months.
- **Speed.** Q1's limits now include 500 invoices with 1,500 lines and 1,000 payments, and three new timings: the Money section's data, an invoice's preview and its PDF.
- **Requirement ids.** Everything invoices adds is numbered IN in its own file, the sample data's rules included, so it can't clash with an M or H number another branch adds.

Not settled, and not checked:

- **ReportLab on Render.** It installs for Linux, but no PDF has been made there. The by-hand check of the shared app in `docs/specs/testing.md` covers it.
- **Merging.** The migration is written as `0007`, which quotes and bills will each use too, so the later ones renumber. All three branches add a section to the top bar, and bills adds a Money section of its own.

## Invoices: build

Invoices and payments are built on the `invoices` branch, to `docs/changes/invoices/plan.md`, in its order of work. The plan's commit was taken as the owner's yes to its two picks: ReportLab for the PDF, and one named exception in `frontend/src/colors.test.ts` for the message "Enter a color such as #3B4CCA".

- **Backend:** `backend/accountable/invoices/` holds the tables, the rules, the routes and their reads, the paper's layout in three designs, the PDF, the fonts and the sample invoices. Migration `0007` adds `invoices`, `invoice_lines` and `invoice_payments`, and five columns to the settings' row: `design`, `accent_color`, `logo`, `logo_type` and `logo_fingerprint`. `company/logo.py` checks an uploaded logo, and `GET /settings/logo` sends it. `api.py` names a field inside a list by its path, such as `lines.2.quantity`.
- **Frontend:** `frontend/src/invoices/` holds the Invoices table, a draft's form with its live preview, an issued invoice's page with its payments, the panels on a deal's and an organization's page, the dashboard's Money section and the settings' sample invoice. The Company settings page has the Documents panel. `components/Confirm.tsx` asks before issuing, `DataTable` can have rows with no buttons and its own words when empty, and `lib/saveErrors.ts` puts a list field's message beside its line.
- **New dependencies:** `reportlab` and `pillow`, with `charset-normalizer`, which ReportLab needs. The font files in `backend/accountable/invoices/fonts/` came from the Instrument Sans, Instrument Serif and JetBrains Mono projects on GitHub, with their OFL licenses beside them.
- **Phase 1's measurements,** before anything was built on them: ReportLab registers the five fonts in under 20ms, lays out 100 lines in 5ms and writes a four-page PDF in 22ms. Chrome's text widths match ReportLab's to 0.01 points with kerning and ligatures off, and differ by up to 4.7 points a line with kerning on, so the preview turns both off (IN20).

What differs from the plan, each decided during the build:

- **The reads moved out of `router.py`** into `invoices/queries.py`, so the preview and the PDF share one read and stay inside the query budgets in `test_limits.py`. `invoices/fonts.py`, and `draft.ts`, `AddLine.tsx`, `usePreview.ts` and `test-utils.tsx` in the frontend, are files the plan didn't list. So is `backend/tests/invoice_helpers.py`.
- **A status mark is one item of the paper,** with a `stroke` for its outline's width, which the plan's example left out. `docs/specs/backend.md` now says what a mark holds.
- **The company's details have a most they show on paper:** two lines for the name, eight for the address, two each for the email and the phone, three for the tax label. The spec gave the address's only. Without the rest, a very long name or tax label could push the page's contents off it (IN24).
- **The void sample invoice's replacement is issued later than its deal's win,** within the last 30 days. IN35 said every sample invoice is issued within a few days of its win, and IN36 couldn't then hold on the last days of a long month. `docs/specs/invoices.md` says so now.
- **Words the spec didn't give:** "Choose a product from the price list", "This product is archived. Choose an active one", "Choose how it was paid", "Choose a design", "Invoice not found", "Payment not found", "There's no logo.", and "Void. It owes nothing." in a void invoice's Balance panel.
- **A save elsewhere doesn't read the logo again.** `lib/records.ts` leaves a read marked as kept until it changes alone, so the logo, up to 1 MB, is fetched once and again only when the settings' fingerprint changes.
- **Existing tests that changed:** the dashboard's "fits 1440 by 900" test now checks that the dashboard's own part fits, since the page scrolls on to Money (H10). The settings' fit test checks the first three panels, as `settings.md` says. The tab-order tests count the new section and the Documents panel's controls. One menu test counted six sections by hand and now reads the shared list. `test_every_route.py` allows `GET /settings/logo` its 404 on an empty database, and `test_company_settings.py` reads the shared cases as UTF-8, which Windows doesn't assume.
- **The sample data tests seed each day in two steps,** the CRM, products and company first and the invoices when an invoice test first asks, each kept for the file's other tests. Filling both for one test took 0.7 seconds alone, which is over a second inside the check.

Checked by hand, on a temporary database, in Chrome at 1280 by 720 and 1440 by 900: the Invoices table, a draft, an issued, a part-paid, an overdue invoice, the Money section and the Documents panel, in light and dark mode, with no console errors. The PDF of a three-line invoice in each design, with the sample logo, and of a 100-line one, which runs to five numbered pages with the headings repeated and the totals together. The keyboard alone from New invoice to an issued invoice. The app was stopped by its own process ID after, and ports 5173 and 8765 are free.

`npm run check` passes on this branch: 5,466 tests, of which 3,686 backend, 1,477 frontend, 290 end-to-end and 13 speed. It took 35m 33s, most of it waiting for turns behind another worktree's run. Alone, the speed tests gave 10ms for the Money section's data, 136ms for the Invoices table, 210ms for a 100-line draft's preview after a keystroke, and 77ms for its PDF. No unit test this branch adds was on the list of those taking a second or more. One harness test, `scripts/test-runs.test.mjs` "says why it's waiting once the reason lasts", failed once in an earlier quick check while another run was busy, and passed in the full check. It waits 100ms for something to settle, and this branch doesn't touch it.

Not done, and why:

- **The paper printed, for each design, color and logo,** is the owner's check in `docs/specs/testing.md`.
- **ReportLab and the fonts on Render** are proven only by a PDF downloaded from the shared app. No agent runs `npm start`. The first `npm start` or deploy after this merges runs this change's migration on the team's database, `0009` since [the merge with `main`](#invoices-merged-with-main), and nothing takes it back.
- **Two PDF libraries.** The quotes branch uses fpdf2 and pypdf. Both will be on `main` until quotes are drawn by the invoices' layout.

## Invoices: ui-check

The ui-check agent checked the pages this change adds or changes, signed in, on a temporary database: the Invoices table, a new and a saved draft, an invoice in each status, the dashboard's Money section, the panels on a deal and an organization, and the Documents panel, at 1440 by 900 in light and dark mode and at 1280 by 720 in light mode. It found nothing broken and nothing off-brand, and five nits. Three came from this change and are fixed, each with a test that failed first:

- **An open deal's Invoices panel said two things:** "No invoices yet." and "Invoices can be created once this deal is won." IN27 gives a deal that isn't won only the second, so the panel now says only that. `panels.test.tsx` holds it for each stage.
- **Add line cut a long product name short,** such as "Group-wide license, per site per ye…". A name now runs onto another line, with its price beside the first. IN7 says so, and `e2e/invoices.spec.ts` checks a long name is shown whole.
- **The Money band's narrowest blocks left 4px between an amount and the block's edge at 1280 by 720,** and a larger amount would have been cut. A block is now never narrower than what it says, with its padding, and the band wraps if the five can't fit side by side. `docs/specs/visual-design.md` says so, and `e2e/invoices.spec.ts` measures the room in every block with the late blocks at their narrowest.

Two weren't from this change and are left as they are:

- **Four 401 errors in the console before signing in.** The agent's browser held a session from an earlier temporary database, which this copy refused, as it should (U6).
- **"Deals won in December" wraps onto two lines at 1280 by 720.** This branch doesn't change the dashboard's own panels.

Tests in `InvoiceForm.test.tsx` were made quicker twice, because a few were on the list of slow tests in a full check while another run shared the computer. Two that took over 0.3 seconds alone now pick from a list once, where they picked three times. The test of what choosing a deal fills in became two, each with one pick, and the form's tests find the deal's picker by its id, since asking for it by role and name reads the whole page each time. Every test in the file now takes about 0.2 seconds or less alone.

`npm run check` passes after all of this: 5,469 tests, of which 3,686 backend, 1,478 frontend, 292 end-to-end and 13 speed, in 20m 12s with another worktree's run sharing the computer. One thing it shows that isn't fixed: the sample invoices are filled through the invoices' own rules, which takes about a quarter of a second, so every test that seeds a database is that much slower. The seed tests in `test_cli.py` now take 0.35 to 0.45 seconds alone, old ones and new ones alike, and a few of them were on the list of slow tests in that run. None of this branch's tests has been on it two full runs in a row.

## Invoices: independent review

The reviewer agent reviewed the branch against `main`, skipping style. It found four Important problems and five nits, with nothing in security, and no test covered any of the four. Each was confirmed before it was fixed, and each fix has a test that failed first.

Important:

1. **A JPEG holding several pictures, as many cameras write, got a 500 as the logo.** Pillow calls such a file MPO, which the check had no type for. It's now saved as its first picture, a plain JPEG. `company/logo.py`, `test_logo.py`. (B20)
2. **Issue could issue a draft nobody at that screen had seen.** With nothing typed, Issue skipped the save and issued what the backend held, which a teammate could have changed. Issue now reads the draft again first, and if it has changed it shows the new one, says so and doesn't ask. The form also shows a teammate's newer save whenever it's read again, unless something has been typed. `InvoiceForm.tsx`, `InvoiceForm.test.tsx`, and `e2e/invoices.spec.ts` with the teammate saving from another session. (IN12)
3. **A photo turned by its EXIF data printed sideways on the PDF,** while the browser showed it upright. Such a file is now saved upright when it's uploaded, so every page and every PDF, and any PDF library a later area brings, shows the same. Its other EXIF data goes with it. `company/logo.py`, `test_logo.py`. (B20, IN20)
4. **"Newest first" broke when the invoice prefix ended in a digit,** once the prefix changed. The table now sorts by issue date, then by the digits the number ends in. Two invoices issued the same day on either side of such a change can still be out of order, since the number alone can't say which part is the prefix. `Invoices.tsx`, `Invoices.test.tsx`. (IN25, B15)

Nits, all fixed:

- Typing in Bill to while Save draft is on its way stays in the form, still to be saved, and is taken along when a new draft's first save moves the page to the draft's own address. Issue doesn't ask after such a save. The first fix held for Bill to only. The second review pass, below, found that, and it now holds for a line too.
- A draft's page shows the banner when reading it again fails, as an issued invoice's page does.
- The Issue dialog no longer comes back after Cancel and a refresh: the address stops carrying the question once it's been read.
- `sample_settings`, which nothing called, is gone.
- B2 no longer counts the sections.

One change is to the harness, not to invoices. `scripts/test-runs.test.mjs` "says why it's waiting once the reason lasts" failed in two of the eight check runs on this branch that day, each time while another worktree's run shared the computer. It waited a fixed 100ms for a run to say why it's waiting, and under that load the run can take longer. The test now has the change `bills` and `quotes` already made to it, taken as it stands, so the three branches hold the same file: it waits until the run has spoken, for up to 2 seconds.

`npm run check` passes after the review's fixes: 5,484 tests, of which 3,691 backend, 1,487 frontend, 293 end-to-end and 13 speed, in 8m 34s on a quiet computer, with none of this branch's tests among those taking a second or more.

One window is left open on purpose: between Issue reading the draft and the person confirming, a teammate's save would still be issued unseen. Closing it needs the issue request to say which version was on screen, which is a change to the API.

## Invoices: second and third review passes

Nothing had reviewed the review's fixes, and the first pass had read most tests by name only, so the reviewer agent made a second pass over commit `4cfb472` and the invoice tests, read in full this time. It found five Important faults, four of them in the fixes themselves. Each was tried before it was written down: three with a throwaway unit test that failed as the reviewer said it would, one with a script, one by reading. All five are fixed, each with a test that failed first. A third pass, over those fixes, found two more corners of the same faults, also fixed.

Important, fixed:

1. **Typing in a line while a save was on its way was lost,** and adding or removing a line then left the line cards out of step with the form. The form's copy of what it sent shared its lines with the live form. It now takes a copy all the way down, and when something was typed meanwhile it replaces nothing on screen: only what counts as saved moves on. A new draft's first save takes the whole typed form to the draft's own page. `frontend/src/invoices/InvoiceForm.tsx`. (IN12, B8)
2. **A change typed back again while the save was on its way was overwritten** by the save's reply (third pass). The form is now left alone while a save is on its way, and works out afresh whether it differs from what was saved. `InvoiceForm.tsx`. (IN12, B8)
3. **A save that worked, followed by a read that failed, put the old values back** under "Draft saved." The save now puts its reply where the page reads from, as the settings' save does. `frontend/src/invoices/queries.ts`. (IN10, IN12)
4. **A picture with damaged EXIF data got a 500 as the logo.** EXIF data that can't be read now says nothing about how the picture is shown, so the file is kept as it is, as it was before the first fix. `backend/accountable/company/logo.py`. (B20)
5. **Unsaved typing on a draft was dropped when the day changed,** and after the first fix still was if the new day's read failed (third pass). An invoice's read is now one read that's made again when the day changes, not a new one for each day, so the page keeps what it has while that's on its way and if it fails. `queries.ts`. (IN10)

Test gaps, closed:

- "A failed issue gives its number back" now fails the save after the number is taken, where it failed before it.
- The tests of typing during a save type in a line, add one, remove one and type a change back, on a saved draft and on a new one.
- The most each of the company's details shows on paper (IN24) is tested for the name, the email, the phone and the tax label, counting every line.
- Money owed with none of it overdue shows no overdue line, and an overdue invoice with a payment offers no Void (IN15).
- A logo saved again keeps none of its EXIF data, and one that can't be written again is refused with the usual message.

One suspected gap wasn't one: with the write lock taken away in a scratch test, each of the three at-the-same-moment tests failed in 12 tries of 12.

Still open, all nits:

- Typing while Issue reads the draft again still asks, and confirming issues the saved draft without it. The read takes a moment.
- A logo written again upright can come out over 1 MB and be refused, though the file sent was under it. Not confirmed.
- If a teammate has already issued the draft, Issue says the draft has changed.
- A JPEG holding several pictures whose EXIF data can't be read is refused, where a single picture like it is kept.

The third pass found nothing wrong in security, and nothing these fixes made worse. Its two Important findings are 2 and 5 above. Nothing has reviewed the fixes to those two.

`npm run check` passes after all of it: 5,508 tests, of which 3,705 backend, 1,497 frontend, 293 end-to-end and 13 speed.

## Invoices: harness improved

`docs/IMPROVE.md` was followed for this change, from the review's report, this file, and the logs of the change's three sessions and their subagents.

What went wrong on this change:

- **The plan didn't reach the branch.** Asked for `plan.md` beside the intent, the planning session put it in the app's review sidebar only. The build session found none and wrote another, and the build prompt was sent twice. The plans for company-settings and quotes went to both places, so this is in Seen once.
- **The review's fixes brought four Important faults of their own,** which only a second pass found, and the fixes to those left two corners for a third: see above. The first fixes' tests typed in the one box that worked.
- **The review found four Important faults, none with a test:** two from a real phone or camera photo used as the logo, one from a teammate saving a draft before Issue, and one from a prefix ending in a digit. The first pass read most tests by name only, as reviews on products, bills and quotes did.
- **The Stop hook ran 12 times over the three sessions, 51 minutes in all, and never failed.** Most runs came straight after a check that had passed on the same files.
- **`npm run check` ran seven times in the build session,** twice on files a check had just passed, and failed twice on the harness's own timing test and never on this change's code.
- **`npm run e2e -- e2e/stress.spec.ts` found no tests,** as it did on quotes, because the speed tests are a project of their own.
- **ui-check left its browser open,** and its first page logged four 401s from the build agent's earlier session in the same browser.
- **A fix was taken out of a kept copy to see a test fail, and the run then waited ten minutes for a turn** with the code still broken.

What this run changed, all in the harness:

- **`AGENTS.md`** says how to run the speed tests with `npm run e2e`, which two changes have now tripped on.
- **`scripts/test-runs.test.mjs`** is the file `bills` and `quotes` have, taken as it stands.
- **`.claude/agents/ui-check.md`** has the invoices' two additions on lines of their own, where the build had written them into sentences the other branches leave alone.
- **`docs/IMPROVE.md`** has seven more entries in Seen once and two more things to look at in its first step: the sessions before the build, and what a count in the logs really counted.
- **This file** lost three notes that the build had made out of date: the fonts and sample logo not existing yet, the clearing steps being as they were, and the ui-check and review still to come.

Fixes for the rest are on branches not merged yet, so this run made none of them again:

- **`bills`:** the reviewer reads every changed file and each test by its body, and names what it left unread. The Stop hook leaves its run out when a check has passed that day on the same files. ui-check closes its browser and uses only the tools its list names.
- **`quotes`:** a review pass for a form that saves, a pass over the review's fixes, which this change shows is needed, a rule to see a test fail before counting on it, ui-check measuring at 1280 by 720, saying how long a check will take, and timing a slow test alone before quickening it.

What the merge needs to keep from each:

- **`.claude/agents/ui-check.md`:** `bills`, `quotes` and this branch each add an item 5 under Before you start and a line under Leave the data alone. Keep all of them and number the items 5 to 7.
- **`AGENTS.md`:** this branch adds one paragraph after the one on `npm run e2e`. `bills` and `quotes` change other paragraphs under Checks and tests. Keep all three.
- **`docs/IMPROVE.md`:** all three add to step 1 and to Seen once. Keep every line, and leave out "products, a review cut short", which `bills` took out of Seen once because it's a rule there.
- **`scripts/test-runs.test.mjs`:** the same on all three, so there's nothing to choose.

`npm run check` passes with this run's changes: 5,484 tests, as before, since the run added none.

## Invoices: the independent review

`docs/changes/invoices/independent-review.md` has one Important finding, and it's fixed.

- **A long word in the company's details could tie up every invoice preview and PDF.** The settings accept a company name, address, email, phone and tax label of any length, and the paper's layout wrapped the whole of each on every render. Breaking a word too long for its line measured the piece so far again for every letter. Measured before the fix: a name of 80,000 letters took 0.12 seconds to lay out, and a word of wide letters padded with accents that take no room took four times as long each time it doubled, 0.89 seconds at 10,100 characters, so one of 100,000 would have taken over a minute.
- **The fix is in the layout, not in what the settings accept,** so nothing already saved is refused. `wrap` in `backend/accountable/invoices/layout.py` now looks at no more of a detail than the lines it may show could hold, measures each word and letter once, adding the widths up in the fonts' own units so a line breaks exactly where it did, and stops at the last line shown. No line is longer than 500 characters. The address stops at its eight lines the same way.
- **Tests,** each seen to fail first: for each detail, each design and five kinds of long text, the layout asks the fonts to measure no more than a short invoice does plus a little, in `test_invoice_layout.py`. Through the routes, a name and address saved as a teammate would save them leave the sample preview, an invoice's preview and its PDF cheap, in `test_invoice_pdf.py`. And lines still break exactly where measuring each whole line would break them: a plain version of wrapping is kept in the tests as the reference, on texts that sit exactly on a line's edge and sixty random ones. That test caught two slips in the rewrite itself. The rewrite was also compared with the old wrapping on 30,000 random texts in a scratch script, with none different.

`npm run check` passes after it: 5,588 tests, of which 3,785 backend, 1,497 frontend, 293 end-to-end and 13 speed.

## Invoices: merged with main

`main`, with Bills and Quotes in it, was merged into `invoices` on 2026-12-30. Git stopped on 41 files. What the merge settled:

- **Migrations:** `main` had `0007` for bills and `0008` for quotes, so this branch's migration is now `0009_invoices.py`, with `down_revision = "0008"`, and its upgrade test starts from a database at `0008`, with the bills' and quotes' tables in it, as the team's will be. No database on this computer had run the old `0007`: of the four worktrees only the main checkout has a `data/` folder, and its `data/accountable.db` is at `0004`, read without changing it. The team's Supabase database wasn't looked at. If `invoices` was ever started against it before this merge, it's at `0007` with the invoices' tables and no bills table, and the merged app would take that for the bills' `0007` and stop at `0009`, so that needs settling before the walk on the shared app.
- **Order:** `main`'s areas keep their places and invoices comes after them, because a later area adds itself to the end. The top bar has nine sections, with Invoices ninth. `main.AREAS`, `cli.RECORDS` and `cli.fill_sample` have bills, quotes, then invoices. A deal's page has the Quotes panel, then Invoices, and an organization's has Bills, Quotes, then Invoices. N1, IN1 and the shell's and the search box's screens say nine. `App.test.tsx` holds the order of the sections and of the panels on both pages.
- **The dashboard's Money section:** bills and invoices had each added a section headed Money, and both intents said the second to merge puts them under one heading. The dashboard now draws a section and its heading once for each name it's given, and puts each area's part under it in the order `App.tsx` lists them: the bills' figures and charts, then Customers owe and Payments received. Each area's `MoneySection` gave up its own section and heading, and the invoices' two panel headings went down a level, to sit under Money. The heading is `main`'s, set as a page title, where this branch had a smaller one. H10, BL20, IN29, `frontend.md` and a new Money section screen in `dashboard.md` say so. `Dashboard.test.tsx` holds one heading for parts that share a name, and `App.test.tsx` the two parts in order.
- **Holds:** three now, in the areas' order: a bill on its supplier, and a quote and an invoice each on their deal. Each side had a test that named its own holds as the only ones, and they're one test in `test_delete.py` that expects the three. D4, the terms in `docs/spec.md`, `backend.md` and `testing.md` name them.
- **The shared table and dialog:** quotes and invoices had each given `DataTable` rows with no buttons and its own words when empty, under different names, and each had written `components/Confirm.tsx`. `main`'s `DataTable` and `Confirm` are kept, with their tests, and the Invoices table passes `addLabel` and `emptyMessage` where it passed `empty`. Two of this branch's `DataTable` tests that `main` had no match for are kept.
- **A line that isn't a line:** this branch's `api.py` names a field inside a list by its path, and with it a quote sent `lines: [3]` got its message under `lines.0`, where `test_quotes.py` expects `lines`. That test failed in the first run of the backend's tests after the merge. Such an item is now named as the list, for quotes and invoices alike, and `test_invoices.py` has a test of it for invoices.
- **Seed, empty and the limits:** seed and empty count the bills, the quotes, then the invoices and payments. `limits_data.py` fills 2,000 bills, 1,000 quotes and 500 invoices, with the company's settings filled once for both kinds of document. `test_limits.py` times both of the Money section's reads and keeps each area's count of queries. `test_sample_data.py` keeps this branch's seeding in two steps, with the bills and the quotes in the first and the invoices in the second.
- **What git merged with no conflict, and wrongly.** `main.test.tsx`'s list of the top bar's sections had lost Invoices. `e2e/data.spec.ts` read the Money section's one table, where there are now two, so it reads the spending chart's own. Two speed tests in `stress.spec.ts` had one name, which Playwright doesn't allow, and are now "on bills" and "on invoices". The first two failed the first full check after the merge, and nothing else did.
- **Dependencies:** `pyproject.toml` and `uv.lock` have both sides' packages, and `uv lock --check` passes. So the backend has two PDF libraries, fpdf2 for quotes and ReportLab for invoices, as this branch's build notes said it would.
- **Docs:** every spec file that named one side's areas names all three. `docs/spec.md` said seven sections and six kinds of record on `main`, with eight and seven listed, and says nine of each now. `docs/IMPROVE.md` keeps every branch's entries, and `ui-check.md` has items 5 to 7 and each area's line on what never to press. The `truncate` under Clear the sample data names the invoices', the quotes' and the bills' tables in its one statement, and C11 says why.

Seen in Chrome on a temporary database, with a throwaway script, at 1440 by 900 and 1280 by 720, in light and dark: one Money heading over both parts, with the section 748px tall at 1440 by 900, where the window has 832px under the top bar. The nine section links are each on one line at both widths. An organization's page has its Bills, Quotes and Invoices panels in that order, and a deal's its Quotes and Invoices. The console had no errors. The app was stopped by its own process ID after, and ports 5183 and 8775 are free. The ui-check agent wasn't run.

`npm run check` passes on the merged files: 7,280 tests in 10m 43s, with nothing else running on the computer, of which 5,017 backend, 1,912 frontend, 333 end-to-end and 18 speed. The run before it, the first after the merge, failed on the two tests above and passed everything else. At the limits with all three areas' records in, the dashboard's data arrives in 27ms, and the Money section's in 18ms from bills and 12ms from invoices. Bills opens in 213ms, Quotes in 216ms and Invoices in 160ms. A 100-line quote's PDF arrives in 203ms, and a 100-line invoice's preview follows a keystroke in 207ms and its PDF arrives in 55ms. Nine unit tests took a second or more: seven of the four known kinds in `testing.md`, and two older tests that this merge didn't touch, `Timeline.test.tsx`'s "shows more after 50 entries" at 1.0s and `DealForm.test.tsx`'s "a contact added from the picker clears the organization's error when it fills the organization in" at 1.0s, which was at 1.1s in the run before. `quality.spec.ts`'s check for figures cut short ran on the invoices' screens for the first time and found none. This paragraph was written after that check, and nothing else has changed since it.

For the owner to decide, since the merge chose them:

- **Invoices last,** in the top bar and on a deal's and an organization's page. Quotes then Invoices then Bills would keep selling together.
- **The bills' part of Money above the invoices'.** What customers owe could come first. Either is one line in `App.tsx`, plus the tests of the order.
- **Money's heading at the size of a page title,** as `main` had it, where this branch's was a section heading's.
- **Two icons that look alike:** Bills has lucide's receipt and Invoices its receipt-text. They show only from 1536px wide.

## Company settings: the old values put back after a save

After the merge with `main`, a full check failed one frontend test, with the computer busy: "saves once, however quickly Save settings is pressed, says so and shows who saved" in `SettingsPage.test.tsx`, with "expected '8.875' to be '8.5'". Alone, it passed 15 times of 15. The fault was in the page, and is fixed.

**The cause.** When a save came back, `SettingsForm` filled its boxes from the reply, and then put the settings from before the save back in them for a moment. `submit` resets the form from the reply, so the form has nothing typed. That redraws the form with the `settings` it was last handed, which are still the old ones: TanStack Query puts a reply where the pages read from at once, and tells React a moment later, with `setTimeout(0)`, while React's own redraw comes by `setImmediate`, which is sooner. The form's effect, which fills an untouched form from `settings` for a teammate's newer save (B10), then filled it from the old ones. Once React was told, the effect ran again with the reply.

**What showed it.** Each of these was a temporary file, deleted after:

- **A record of every reset, redraw and reply after the save.** The rate box went 8.50, 8.5, 8.875, 8.5, in every run recorded: 81 on a quiet computer, 750 with 26 to 30 busy processes, and 3 beside the whole frontend layer, the backend's tests and ESLint. Four of those were the test file itself, untouched, read through an extra setup file, and the rest a copy of its steps. The old rate was in the box for about 2.5ms on a quiet computer and about 14ms under that last load.
- **The same failure, made to happen.** The test as this branch had it before the merge, which read the page straight after "Settings saved.", failed with those words 1 time in 150 with 30 busy processes and 2 in 200 under the check's kind of load, and 0 in 150 on a quiet computer. The test as it stands, which waits up to a second for the page, as `main` changed it, passed all 500 of the same rounds.

**Not shown.** The test as it stands was never made to fail: not in those rounds, not in 300 with a random delay on every timer and reply, and not in 56 with its own thread stalled for 1.1 seconds at one of seven moments after the save. And made to fail on purpose, it reports line 265, where the report had line 272, which no version of the file in this repo has for that assertion. So the run that failed may have had the test as it was before the merge. Either way the old values came from this fault.

**The fix.** The effect fills the form from the newest settings the query holds, through `useNewestSettings` in `company/settings.ts`, in place of the ones handed to the form. `frontend.md` says so. In a record of the fixed page, the box goes 8.50, 8.5 and stays.

**The test.** "keeps the saved values in the form when the save is back before the page is told of it" in `SettingsPage.test.tsx`. `holdNews`, new in `src/test-utils.tsx`, holds back TanStack Query's telling the pages, so the save is back first every time, and the save runs inside `act`, so the form has done all it's going to do before the test looks. On the page as it was, it failed 6 runs of 6, with "expected '8.875' to be '8.5'" while the page still said "Last changed by Dana Whitfield". It takes about 0.15 seconds alone.

**The same shape elsewhere, not looked into and not changed:** the quote form's effect in `quotes/QuoteForm.tsx` and the invoice form's in `invoices/InvoiceForm.tsx` each fill an untouched form from what the page hands them.

`npm run check` passes with the fix: 7,281 tests in 10m 02s, with nothing else running on the computer, of which 5,017 backend, 1,913 frontend, 333 end-to-end and 18 speed. The new test wasn't among the seven unit tests that took a second or more: five of the four known kinds in `testing.md`, and two older tests in `crm/forms/` that this change doesn't touch, "the organization form stays open with what was typed if the save fails, and says so" at 1.2s and "adding a deal saves what's shown" at 1.0s. This section was written after that check, and nothing else has changed since it.

## Money: one section

Bills and Invoices had each added its own part of the dashboard's Money section, one above the other, with three different splits of the width, two kinds of heading for the same kind of figure, and two charts by month with different axes. On the branch `money` it's one section: what customers owe us on the left, what we owe suppliers on the right, in four panels of one size. The request came without an intent or a plan, so there's no folder for it in `docs/changes/`.

- **Two sides built alike.** The top panels say what's owed, how much is overdue, how many are unpaid, and when: how late customers' money is, and the bills due in the next 30 days. The bottom ones say what has moved: this month's total with last month's beside it, over 12 bars. The screen is in one place now, [dashboard.md](specs/dashboard.md#money-section), and `bills.md` and `invoices.md` keep what each side counts and its own charts.
- **No figure is lost,** and two are new on screen, both from replies the backend already sent: the number of unpaid invoices and last month's spending. The backend's code didn't change.
- **The band is now five columns.** The band of how late the money is was 76px tall in a panel that now matches its neighbor's 340px. As columns, the amounts compare by height, their words are in ink under them and no longer white on Cerulean and Raspberry, and a long amount can't wrap the row.
- **Shared code:** `components/MoneyPanels.tsx` holds the panels and `components/charts/MonthlyBars.tsx` the months and the money axis, because the two areas can't import each other. The dashboard puts parts of one section side by side in the order `App.tsx` lists them, so swapping the sides is that one line and its tests. `LoadFailed` can sit in a column that keeps the page's margins.

Seen in Chrome on a temporary database, with a throwaway script, in light and dark at 1440 by 900 and 1280 by 720: the section is 766px tall at each, where the window has 832px under the top bar at 1440 by 900, with nothing scrolling sideways and no console errors. Also seen, in light at 1440 by 900 with the replies changed on the way: nothing owed and nothing spent, the suppliers' figures failing to load, and failing to refresh. The app was stopped by its own process ID after. The ui-check agent wasn't run.

For the owner to know:

- **The two bottom charts each set their own money axis.** With the sample data both top out at $50k. With other figures they can differ, and then equal heights aren't equal money. One axis for both would need one reply for both areas.
- **The cash flow change** in the `cash-flow` worktree plans a chart at the top of this section, across both sides. The section's grid has a place for two columns, so that change will need to give a part the full width.

`npm run check` passes: 7,287 tests in 47m 01s, of which 5,017 backend, 1,916 frontend, 336 end-to-end and 18 speed. Most of that was waiting for other worktrees' runs. At the limits, the Money section's data arrives in 21ms from bills and 10ms from invoices. Nine unit tests took a second or more with another run sharing the computer, and none is in a file this change touches. This paragraph and one correction to the count of new figures above were written after that check, and nothing else has changed since it.

## Refactor: characterization tests for quotes and invoices

Done on the `refactor` branch, before quotes and invoices are refactored. 63 new backend tests record what the two do today, and no app code changed. `docs/specs/testing.md` says what they cover.

- **`test_quotes_and_invoices_characterized.py`**, 38 tests: each line's amount, the subtotal, the tax and the total, and the numbering.
- **`test_pdfs_characterized.py`**, 25 tests: what the PDFs contain, read back from the file the API sends. `pdfs_characterized/` has a sent quote's PDF, and a part paid invoice's in each design, in full.

They use only the API, through `characterization.py`, because the tests there were for the PDFs mostly call the code a refactor would move, such as `pdf.render` and `layout.lay_out`, and none read the words back out of an invoice's real PDF.

**Seen to fail.** The app's code was broken in 30 ways, each in a copy outside the repo, such as tax rounding down, one count for both kinds of number, and a quote's PDF leaving out tax at 0%. At least one of the new tests failed for each.

**Differences the tests keep**, which code shared by the two could change unnoticed. Each has a test:

- A quote takes its number at its first save, and an invoice when it's issued.
- A draft quote has a PDF, marked Draft. A draft invoice's is refused.
- At a tax rate of 0%, a quote's PDF shows the tax as $0.00, and an invoice's leaves it out.
- A quote can come to $0.00, and an invoice can't.
- A quote's PDF shows the company's whole address, and an invoice's its first eight lines.
- A quote's PDF keeps two spaces typed together, and an invoice's closes them up.
- A new design, accent color or logo changes an issued invoice's PDF, and never a sent quote's.

**Not covered.** No frontend test was added. `QuoteDocument.test.tsx`, `draft.test.ts` and `tax.test.ts` already run the cases in `shared/totals-cases.json`, but they import the code they test, so they may need changing if it moves.

`npm run check` passes: 7,344 tests in 28m 35s, of which 5,080 backend, 1,913 frontend, 333 end-to-end and 18 speed. It waited 9m 26s of that for a turn, and shared the computer with other worktrees' runs. None of the new tests was among the unit tests that took a second or more. This section and the lines in `docs/specs/` were written after that check, and nothing else has changed since it.

## Refactor: one code for quotes' and invoices' lines, totals and PDFs

Done on the `refactor` branch, after the characterization tests above. Quotes and invoices share the code for their lines, their totals and their PDFs, and a quote's PDF takes the design, accent color and logo chosen in Settings. The database, the API's routes and the pages are as they were.

- **Shared, in `company/`:** `lines.py` and `lines.ts` have the rules for lines both had a copy of. `layout.py`, `pdf.py`, `fonts.py` and `fonts/` came from `invoices/`, and `quotes/paper.py` and `invoices/paper.py` each say what goes on theirs. `ProductPicker.tsx` is the list both forms add a line from.
- **One PDF library.** ReportLab stays, and fpdf2 went, with the fontTools it brought and the quotes' own copy of the fonts. `uv.lock` lost those two packages and gained none.
- **Kept apart, because they differ today:** each form's line row, how each form reads a box it can't make sense of, each area's messages about a product, and the differences listed in the section above, except the last. That one was a sent quote's PDF never taking a new look, and now it does.

**The characterization tests.** All 63 passed, unchanged, after each step that moved code into one place. The last step gave quotes the new look, and three of the 63 changed with it, as the project owner chose on 2026-12-31:

- `test_everything_on_a_quotes_pdf`: `pdfs_characterized/quote.txt` has the same 41 pieces of text in the same order, in new places, fonts and colors.
- `test_a_sent_quotes_pdf_never_changes` is now `test_a_sent_quotes_pdf_keeps_what_it_says_and_takes_the_new_look`.
- `test_where_a_long_name_wraps_on_a_quote`: the name wraps in new places, because its column is narrower.

`test_quote_pdf.py` was rewritten for the shared layout, and `test_invoice_layout.py`, `test_invoice_pdf.py` and `draft.test.ts` changed only in where they import from.

**Seen to fail.** The shared code and the quote's part of it were broken in 22 ways, each in a copy outside the repo, such as the quote's route leaving out the logo and a line split across two pages. At least one test in `test_quote_pdf.py`, `test_pdfs_characterized.py` or `test_quotes.py` failed for each. Two got through at first, so `test_quote_pdf.py` gained a test that the totals never pass a page's foot and one that a long name stops clear of the Draft label.

**Known gaps:**

- The preview on a quote's page still has Accountable's own look, not the one its PDF has (QT27). The project owner chose on 2026-12-31 to leave it for a change of its own.
- A company address of more than about 44 lines runs off the foot of a quote's first page. The code before this one drew it off the page too.

`npm run check` passes: 7,413 tests in 40m 55s, of which 5,149 backend, 1,913 frontend, 333 end-to-end and 18 speed. It waited 21m 19s of that for a turn, and shared the computer with another worktree's run. None of the tests this change added was among the unit tests that took a second or more. This paragraph was written after that check, and nothing else has changed since it.

## Refactor: merged into main

`refactor` was merged into `main`, with the one Money section in it, on 2026-12-31. Git stopped on one file, this one, where each side had added its sections in the same place. All three are kept, whole: Money's first, because it was on `main` first, then the refactor's two.

- **What both sides changed:** besides this file, six docs: `docs/spec.md`, and `architecture.md`, `backend.md`, `frontend.md`, `testing.md` and `visual-design.md` in `docs/specs/`. Git merged them with no conflict. Every line either side added is in the merged files, compared line by line, and outside the records of past work, here and in `docs/changes/`, nothing names a file the refactor moved or removed.
- **Code:** no code file was changed on both sides, so each is as its own branch left it.
- **Dependencies:** `uv lock --check` passes. `uv sync --frozen` took fpdf2 and fontTools out of this checkout's `.venv`, so the tests ran without them.

`npm run check` passes: 7,419 tests in 10m 11s, with no other worktree's run going, of which 5,149 backend, 1,916 frontend, 336 end-to-end and 18 speed. Six unit tests took a second or more, none in a file this merge or either side's change touches. This paragraph and the next were written after that check, and nothing else has changed since it.

**A copy of the app that didn't stop, once.** The run before that one failed one end-to-end test, `data.spec.ts`'s "an emptied database stays empty after a restart", and passed everything else. The report shows it used its two minutes before opening any screen, and the copy's backend was still running afterwards: after Ctrl+C it had closed its port, then waited with no time limit for something that never came (`py-spy dump --locals`). What it waited for isn't known. Neither side of the merge changed `e2e/helpers.ts`, `scripts/` or `main.py`, which start and stop the app. The file then passed four times in four with `npm run e2e -- e2e/data.spec.ts --repeat-each=4`, and again in the full check. If it comes back, a limit on how long uvicorn waits as it stops (`--timeout-graceful-shutdown`) is the first thing to try, and isn't tried here.

## Cash flow: design

On the `cash-flow` branch, `docs/spec.md` and the area files now describe Accountable with the cash flow chart in it, as it will be once the branch merges. The intent and its agreed decisions are in `docs/changes/cash-flow/intent.md`. One area file is new: `docs/specs/cash-flow.md`, with CF1 to CF18. The opening balance is B22 in `settings.md`. The build's plan is `docs/changes/cash-flow/plan.md`.

The spec makes these choices that the intent left open. The project owner has agreed the first five and the colors:

- **A new area that reads two others:** `cash_flow/` reads the bills' and the invoices' tables, which the layout rules said no later area does. It's the one exception, it only reads, and nothing imports it.
- **The switch is a tick box**, like Products' Show archived, because the app has no switch. It's off at each visit, and isn't offered without an opening balance, because the band sits on the balance line.
- **A month opens a dialog** with what's expected in it. It's the app's first dialog that only lists things.
- **Two figures** head the panel: the balance today, and the balance expected at the end of the third forecast month.
- **Nothing twice:** an open deal that already has an invoice that isn't void is left out of the likely money.
- **Colors:** Sea Green for money in, Marigold for money out, ink for the balance and Cerulean for the likely band. The dataviz validator passes the three together for telling colors apart in both modes. It fails their lightness, as it does the brand's bright colors elsewhere, and three soft shades are new.

These two were smaller, and the owner hasn't been asked about them:

- **Averages:** each paid invoice counts once, whatever its size or age, up to its last payment, and halves go to the later day.
- **The sample opening balance** is $45,000.00.

## Cash flow: merged with main

`main`, with the Money section redrawn as one section, was merged into `cash-flow` on 2026-12-31. Git stopped on 11 files, all of them docs or the ui-check guide. This branch had changed no code, so the code is `main`'s, unaltered: `git diff MERGE_HEAD` over `frontend`, `e2e`, `backend`, `shared` and `scripts` shows nothing. What the merge settled:

- **The Money section's order:** this branch had Cash flow, then the bills' part, then the invoices', one above the other. `main` has the invoices' and the bills' side by side. The spec now has Cash flow first, across the full width, and `main`'s two sides under it, customers at the left and suppliers at the right. H10 and the screen in `dashboard.md` say so, and BL20, IN29, CF1, `architecture.md`, `frontend.md`, `testing.md` and `docs/spec.md` agree.
- **What fits in a window:** `main` said all of Money fits at 1440 by 900. With Cash flow above, it doesn't, so the spec says the heading and Cash flow fit together, and the four panels under them fit together. By adding up the spec's sizes, those four are 692px tall, where the window has 832px under the top bar. Measured in the ui-check, they are.
- **The bills' and invoices' panels** are as `main` describes them, with its names, five columns in place of the band, and words. This branch had only moved the old ones.
- **One line git didn't stop on:** `cash-flow.md` had its two figures laid out like the bills' three, which `main` no longer has in a row. It names the dashboard's Open pipeline figure instead, which is what those three followed.

`npm run check` passes on the merged files: 7,287 tests in 19m 29s, with another worktree's run sharing the computer, of which 5,017 backend, 1,916 frontend, 336 end-to-end and 18 speed. Those are the counts `main` had, because this branch adds no tests yet. This paragraph and the next were written after that check, and nothing else has changed since it.

**A harness test that failed once, cause not found.** The `npm run check:quick` after that check failed one test of 6,933: `scripts/test-runs.test.mjs`, "gives the turns in the order the runs started waiting, whatever their slots". The merge changes nothing in `scripts/`. The output that was kept had the test's name but not its error. The file then passed 39 times of 39 on its own, 24 of them six at a time and 12 with all 22 cores kept busy, and the next `npm run check:quick` passed all 6,933 in 5m 41s. Nothing was changed for it. The Stop hook now keeps the whole output of a failure, so the next one will show its error.

## Cash flow: build

Built on the `cash-flow` branch, following the five phases of `docs/changes/cash-flow/plan.md`. The dashboard's Money section now starts with the cash flow, across its full width: money in and out for the last 12 months, the balance, and a forecast of the next three months from open invoices and unpaid bills.

- **Backend:** a new area, `cash_flow/`, with `GET /api/cash-flow` and no tables of its own. Migration `0010` adds two blank columns to `company_settings`, for the opening balance and its date. At the limits in Q1 the route makes 7 reads, which `test_limits.py` holds it to.
- **Frontend:** a new area, `cash-flow/`, with the panel, its chart and the dialog a month opens. Company settings has a Cash panel. At 1280 by 720 its foot is at 695 of the window's 720px, so it fits, as `e2e/settings.spec.ts` checks.
- **Sample data:** three customers pay late, two bills are due further out, and the opening balance is $45,000.00. Seeded on 108 days on temporary databases, it met every line of CF18, and the lowest balance was $44,118.07.

Where the build differs from the plan, or settled something it left open:

- **The box can change the chart's scale** (the plan's first risk, with its pick). Ticking it changes no figure, but the money axis may go up to fit the band, and then the bars are drawn shorter. CF11 said the bars don't change, and now says this. The figure under "Expected by" also adds a line, which moves the chart down 18px.
- **`sample-story`** wasn't in `main` when this was built, so Phase 4 went ahead without it. It changes the sample invoices too, so check CF18 again once both are together.
- **Not on the plan's list of files:** `crm/pages/Dashboard.tsx` lets a part take the full width, and `lib/dates.ts` has a month's name with its year and a month's last day.
- **`cash_flow/queries.py`** isn't given today, as the plan had it, because none of its reads need it.
- **Two x axes on the chart.** Recharts makes the bars no wider than the closest two places on their axis, so today's point, part way along a month, shrank every bar to a sliver. The line has a hidden axis of its own. `CashFlowChart.test.tsx` holds the bars' width on three days of a month.
- **The spec** also said there were 70 sample bills. There are 72.

**Found, and left alone:** the app's form dialogs lose the keyboard's place when they close. After Add deal or Add bill is opened by keyboard and closed with Escape, the focus is on the page's body and not the button, as a throwaway end-to-end test showed. Radix only gives it back to a trigger of its own, and these dialogs have none. The cash flow's dialog gives it back itself, as CF16 needs.

The unit tests for the panel, the chart and the dialog, and all the end-to-end tests, were written after the code they cover. So the page was broken on purpose, from a copy put back after: the unit tests noticed all 20 breaks, and `cash-flow`, `dashboard`, `quality` and `menu` in `e2e/` noticed 8 between them. The new checks in `failures`, `data`, `settings` and `stress` pass, but weren't seen to fail. The tests for the forecast and the sample data were seen to fail before their code was written. Of 28 breaks made there afterwards, one goes unnoticed: it makes a read fetch rows it doesn't need, and changes no figure.

`npm run check` passes: 7,632 tests in 16m 34s, of which 5,228 backend, 2,039 frontend, 346 end-to-end and 19 speed. Another worktree's run shared the computer, and 50 unit tests took a second or more. One is from this change, `test_a_balance_from_long_ago_counts_everything_since`, at 1.2s. Alone it takes under 0.2s, so that was the load. This paragraph was written after that check, and nothing else has changed since it.

## Cash flow: ui-check

The ui-check subagent went through the dashboard's Money section and Company settings, signed in, at 1440 by 900 in light and dark and at 1280 by 720 in light, on temporary databases dated December 31, 2026. A second copy had no opening balance. It found the figures it read right, the panels fitting at both sizes, the keyboard working with the focus coming back, and no console errors. The empty chart and a balance below zero weren't in its data.

- **Fixed:** the dialog's groups didn't line up with each other, because each sized its own columns. They share one set now. `e2e/cash-flow.spec.ts` checks it, and was seen to fail on the old dialog.
- **Older than this change, and left alone:** at 1280 by 720, the heading "Deals won in December" wraps onto two lines. A ticked box turns solid Sea Green with no check mark, everywhere the app has one. Tax rate and Payment terms are in Instrument Sans, where the new Cash boxes are in JetBrains Mono, as the spec asks of numbers.
- **For the owner:** with the box ticked on the sample data, the money axis goes from $300k to $800k, so most bars are a few pixels tall. CF11 allows it.

## Cash flow: review

The first review of this change was made on 2026-12-31, at the start of the `docs/IMPROVE.md` run. The commit named "Deploy: review fixes" holds only the ui-check's fix, and no reviewer had read the change before it. Two reviewer passes shared the 76 files, one the backend and one the frontend and the end-to-end tests. They found nothing wrong with the figures, the security or the panel.

Fixed on the same day, with the owner's agreement:

- **Important: two end-to-end tests read the balances before they may have arrived.** Both are in `e2e/data.spec.ts`. With the cash flow's reply held back two seconds in a copy of the file, the first failed with 0 balances of 15, and the second didn't get to run. They wait for the 15 rows now, and the copy passes.
- **Nit: a Cash message stayed after it stopped applying.** Save a balance date with no balance, then clear the date, and "Enter the opening balance" stayed with both boxes empty. Now a change to one box checks the other again when it has a message, and only then, so nobody is told about a box they haven't got to. Tested both ways in `SettingsPage.test.tsx`.
- **Nit: no test held back a save of the Cash boxes** (B8). `e2e/settings.spec.ts` now types another balance while the save's reply is held back, with the read after it failing.
- **Nit: `settings.md` left Cash out** of the panels that fit at 1280 by 720.
- **Nit: the axis of a chart of nothing** read $0.25, $0.5, $0.75, $1. `shortMoney` now gives cents both digits, on every chart that uses it.
- **Nit: `ExpectedDialog.tsx` added up each group.** It shows the reply's own totals now.

The tests for the message, the axis and the totals failed on the old code. The new end-to-end test passed on it, because the form already kept what's typed, and failed with that taken out.

A third reviewer pass read these fixes and the harness change below. It found nothing wrong in the fixes but two lines missing from `testing.md`, and one Important fault in the new hook, all fixed. The hook took any check that was going in the worktree as the agent's own, so with one the person had started, a failure would never have reached the agent. A check now notes which session started it, and the hook trusts only its own. Two of its three nits are fixed too: on a first run the note was written before the packages were in, and it covered any files if git couldn't list them. The third is left: if a check is killed and Windows gives its process ID to another program within the hour, the same session's hook would leave out a run on the same files.

`npm run check` passed with all of it: 7,647 tests in 10m 39s. It passes with the four older forms fixed as well, below: 7,665 tests.

Still open, a nit on the shared app only: a payment recorded in the middle of the read can be counted twice or not at all until the next read, because each query sees the database as it is at that moment. The app's other pages that read with several queries do the same, so it's one for a change of its own. From the code, not tried.

**Found in merged code, and fixed here at the owner's request:** four older forms kept a message after another box had put it right. A unit test for each failed on the old code. All but the bill number's were also tried in Chrome, with throwaway end-to-end tests.

- **Add bill and Edit bill:** "The due date can't be before the bill date" stayed once the bill date was put right.
- **Add bill and Edit bill:** "This supplier already has a bill with this number" stayed once another supplier was chosen, though each supplier has numbers of its own. The unit test covers Add bill.
- **Company settings:** when the two prefixes clash, the message beside the invoice prefix stayed once the quote prefix was changed.
- **Quotes and invoices:** a message about the subtotal, such as "An invoice needs a total above $0.00", stayed once a line's price or quantity was put right. It already went when the line was removed.

`frontend/src/lib/useRecheck.ts` now has the rule once, for these forms and the Cash panel, and F2 describes it. A second review found two more, each with a test that failed first: on a quote, each key in a price or quantity redrew every line once a subtotal had been refused, where Q1 has it redraw one, and a message didn't come back once the boxes had been as saved for a moment. A review of the first version found two faults, each now with a test that failed first: choosing the same supplier again took away the message about the number, and a message that went while a box was blank didn't come back when the same mistake was retyped. Taking out each of its guards made a test fail: checking only where a message has shown, forgetting that after a save, and leaving the number alone when the supplier is the same.

## Cash flow: independent review

`docs/changes/cash-flow/independent-review.md` has one Important finding, and it's fixed: no end-to-end test held back a settings save's reply while a value was typed back, or while a teammate's save landed. `e2e/settings.spec.ts` now has three more tests, all on the Cash boxes. One found a fault that was in Company settings before this change.

- **A value typed back to what it was during a save was lost.** With 45000.00 saved, save 1000 and type 45000.00 back before the reply: the box went to 1000.00, though B8 says what's typed stays. The form looked as if nothing had been typed, so the page filled it with the reply. It isn't filled while a save is on its way now, as the quote form already did. The test failed on the old code, and fails again with that taken out.
- **A value typed back to what the save sent** counts as saved, so a teammate's save that lands meanwhile fills the form. This passed on the old code, and fails if the form is never filled again.
- **A teammate's saves before and after the page's own** leave what's typed alone. This passed on the old code, and fails if the form stops keeping what's typed.

The first version of the fix took away the backend's messages when a save with nothing changed was refused. "puts the backend's messages beside their fields" in `SettingsPage.test.tsx` caught it, so the form is now filled only when the newest settings differ from the ones it was last filled with.

A reviewer read the fix and found nothing wrong in the code, and two Important gaps beside it, both closed: `frontend.md` didn't have the new rule, and the unit test of a message coming back no longer met a form being filled again. It meets one now, by a teammate's save, and fails if that makes the page forget the message.

`npm run check` passes with it: 7,668 tests.

A second independent review, `docs/changes/cash-flow/independent-review-cp.md`, found nothing Important, so no code or test changed for it. Its one nit is that the first review still says those tests are missing. That was so when it was written, and the file is a record of the review, so it's left as it is. `npm run check` passed again with this file in the folder, on the same 7,668 tests.

## Cash flow: harness improved

`docs/IMPROVE.md` was run on 2026-12-31. It used the review above, the owner's messages, the Stop hook's results, the agents' commands and ui-check's own log, from the branch's two sessions, and counted the Stop hook's runs in the earlier changes' sessions. ui-check used only the browser tools on its list and closed its browser, both of which earlier runs had to fix.

What had happened more than once, and what this run changed:

- **The Stop hook ran a second check beside the agent's own.** 23 of its runs, on this change and earlier ones, began while a check that the agent had started was still going, and took 172 minutes between them. The two together hold both of the computer's turns, so the other worktrees wait. On this change the hook held up the ends of turns for 146 minutes in all. It now leaves the run out while a check that its own session started is going on the same files, or waiting for its turn (`scripts/checked-files.mjs`, `scripts/checks.mjs` and the hook's script).
- **A failure reached the agent without its error,** four times. The hook sends at most 8,000 characters, and passing tests filled them. Here that left one failed test unexplained. The whole output is now kept in a file that the message names.
- **`npm run check` ran again on files it had just passed** (quotes, invoices, and here, at 10m 37s). `AGENTS.md` now says to tell the person it has passed, and to run it again only if they still want it.
- **A message about two boxes stayed once the other was put right** (company-settings, bills, and here). `docs/REVIEW.md`'s Bugs pass now follows that.
- **An end-to-end test read a table without waiting for it.** `AGENTS.md` had the rule, and the build broke it, so the rule now names the calls that don't wait.
- **`docs/IMPROVE.md`** starts by asking whether a reviewer has read the change, says to look for checks that overlap, and has four new entries in Seen once. One went, now that it's a rule.
- **This file** lost what the build had made out of date under "Cash flow: design" and "Cash flow: merged with main".

The hook's new tests failed first: six in `checked-files.test.mjs` and one in `agent-hooks.test.mjs`. Seen by hand too: run while the check below was going, the hook's script ended in about a second and started nothing.

`npm run check` passed with this run's changes, before the review's fixes: 7,639 tests in 10m 22s, the seven new ones being the hook's.

**For the merge:** no other branch on its way to `main` changes `AGENTS.md`, `docs/REVIEW.md`, `docs/IMPROVE.md` or `scripts/`. `refactor` changes other lines of `.claude/agents/ui-check.md`, which merges without a conflict. A trial merge with `refactor` stops on this file, `docs/spec.md`, `architecture.md`, `frontend.md` and `settings.md`, and one with `sample-story` on this file, `architecture.md` and `invoices/sample_data.py`, where both change the sample invoices.

## Cash flow: merged with the refactor

`main`, with the refactor of quotes and invoices in it, was merged into `cash-flow` on 2026-12-31. Git stopped on eight files: six docs and the two forms. What the merge settled:

- **The two forms:** the refactor moved what their lines share into `company/lines.ts` and `company/ProductPicker.tsx`, and this branch made a message about the subtotal go once a line puts it right. Both stay. `InvoiceForm.tsx` takes the most lines there can be from `company/lines.ts` and the check on its lines from `draft.ts`. In `QuoteForm.tsx`, this branch's `subtotalProblem` is still the one check, for a save and for a change to a line, and adds up with the refactor's `subtotalOf`.
- **The docs:** where both sides had changed one sentence or paragraph, in `docs/spec.md` and `settings.md`, it says both: quotes and invoices share their look, and the settings hold the opening balance. In `architecture.md`, `backend.md` and `frontend.md` each side's own paragraphs are kept whole. In this file the refactor's sections come first, because they were on `main` first.
- **What git merged by itself:** nine more files that both sides had changed, compared line by line with each side, and nothing was lost.
- **Dependencies and migrations:** `uv lock --check` passes. `uv sync --frozen` took fpdf2 and fontTools out of this worktree's `.venv`. The refactor has no migration, so `0010` stays as it is.

`npm run check` passes on the merged files: 7,800 tests in 10m 39s, of which 5,360 backend, 2,071 frontend, 350 end-to-end and 19 speed. Seven unit tests took a second or more, none in a file this merge had to settle. This paragraph was written after that check, and nothing else has changed since it.

## Finish: the dashboard's Deals won heading at 1280

On the branch `finish`, from `main` with the refactor and the cash flow in it. ui-check found "Deals won in December" on two lines at 1280 by 720, where it's on one at 1440. The heading's code is older than both of those changes.

- **The fix:** the Deals won panel is now at least 348px wide. At 1440 its share of the row is more than that, so nothing changes there. The funnel beside it is narrower at 1280, so its caption lost a word to stay whole: "Value reaching each stage, and share carried forward". Last month's name isn't shortened, because "Nov 5" reads as a date.
- **Test:** `e2e/dashboard.spec.ts`, "the bottom row's headings stay on one line at 1280 by 720, whatever the month". On the old code it failed for six months: January, February, September, October, November and December, with counts of 28. With the old caption put back from a copy, it failed on the caption.

`npm run check` passes: 7,801 tests in 10m 20s, of which 5,360 backend, 2,071 frontend, 351 end-to-end and 19 speed. Five unit tests took a second or more, none in a file this change touches. This paragraph and the next were written after that check, and nothing else has changed since it.

**ui-check** went through every page on that code, signed in, on a temporary database at `0010`, at 1440 by 900 in light and dark and at 1280 by 720 in light. It found nothing broken, both of the row's texts whole at both sizes, and the Money section's figures the same as the database's. An earlier run that evening was on `finish` before it had the refactor and the cash flow, so it says nothing about those two. Its two off-brand findings are fixed in the next section. Found and not changed, all older than this change: at 1280 by 720 the Pipeline page scrolls by 40px. A ticked box has no check mark. A date can break across two lines in a Details panel. The Draft chip beside a title has the page's own color.

## Finish: the font of chips and of document numbers

The two off-brand findings of the ui-check above, on the same branch.

- **Chips:** the Late chip in the Deals table took JetBrains Mono from its cell. `Chip` sets Instrument Sans itself now, so no chip can take a cell's font.
- **Numbers in page titles:** an invoice's and a bill's are in JetBrains Mono at weight 500, as a quote's already was, as the project owner chose on 2026-12-31. `PageHeader` and `RecordHeader` take the number the title ends with. "Bill" before a bill's number stays in Instrument Sans. The type table in `visual-design.md`, `invoices.md` and `bills.md` say so.
- **Tests:** a line or two in three end-to-end tests that were already there: "the Late chip shows beside a late deal's close date, and Last activity is right", "an issued invoice has no form, and can't be changed or deleted" and "a bill's page says who added it and who last changed it". Each was seen to fail on the old code.

`npm run check` passes: 7,801 tests in 9m 55s, of which 5,360 backend, 2,071 frontend, 351 end-to-end and 19 speed. Three unit tests took a second or more, none in a file this change touches. This paragraph was written after that check, and nothing else has changed since it. Also seen in Chrome in light at 1280 by 720: an invoice's, a bill's and a quote's title, the Late chip, and a bill number of 50 characters, which ends in "…" and leaves the buttons whole.

## Running Accountable

Accountable runs two ways:

- **The local copy**, from `npm run dev`, runs on your own computer with made-up data and four made-up teammates. Nothing you enter leaves the computer.
- **The shared app** is the team's Accountable, on Render, with its data in Supabase. Everyone signs in with their own email and password. `npm start` runs the same thing on your computer, against the same Supabase data. [The shared app](#the-shared-app) below says how to set it up.

### Install two things, once

1. **Node**, version 24 or later: get the LTS installer from <https://nodejs.org>.
2. **uv**: follow the steps at <https://docs.astral.sh/uv/getting-started/installation/>.

You'll also need Google Chrome, which is the one browser Accountable is tested with.

### Start the local copy

Open a terminal in this folder and run:

```
npm run dev
```

The first time, this downloads what Accountable needs, so it takes a few minutes and needs an internet connection. After that it starts in seconds and works with no connection at all. When it's ready it prints an address:

```
Accountable is running at http://localhost:5173
```

Open that address in Chrome. Keep the terminal window open while you use Accountable.

It opens on a sign-in screen listing four made-up teammates: Alex Rivera, Dana Whitfield, Theo Brandt and robin@accountable.example, who has no display name. Click one to sign in as them. There are no passwords, because everything here is made up and stays on this computer. Each record shows which teammate added it and who last changed it. The browser stays signed in through refreshes and restarts.

If it says a port is in use, Accountable is probably already running in another window.

Products is the price list: what the business sells, each with a unit price in dollars and cents. Archive takes a product off the list without deleting it. Tick Show archived to see archived products, and Restore puts one back. Bills holds the bills the business receives from its suppliers: who each is from, its number, its dates, its amount and tax, and a category. Mark paid, on a bill's row or its page, records that it was paid today, and Mark unpaid puts it back. The filter beside the search box shows the unpaid, the overdue or the paid ones, and each organization's page lists its bills. Below the dashboard's sales figures, the Money section shows what you owe, how much of that is overdue, the bills falling due in the next 30 days, and spending by category for the last 12 months. Quotes holds the prices offered to customers. A quote starts from an open deal: New quote on the deal's page, or in the Quotes section, which asks which deal. Add products, change each line's description, quantity or price, and the preview beside the form shows the quote as the customer will get it, with the tax from Company settings. Save quote keeps it as a draft. Mark as sent fixes it, so after that it can only be copied to a new draft, and Download PDF saves it as a file to send. When the customer says yes, Accept moves the deal to Won at the quote's value. Quotes are never deleted. The search box in the top bar finds organizations, contacts, deals and active products by any part of their name. The round button at the top right, with your initials, opens a menu with your name, the theme, Company settings and Sign out. Company settings holds the business's details for its quotes and invoices: its name, address, email and phone, the sales tax, the payment terms, and the prefixes for quote and invoice numbers. Its Documents panel sets how invoices look: one of three designs, an accent color and a logo, with a sample invoice beside them that follows each choice. The whole team shares one set. The theme can be Light, Dark, or System, which follows your computer's own setting as it changes. This browser remembers your choice.

Invoices is where the business bills for a deal it has won. New invoice, there or on a won deal's page, starts a draft: choose the deal, check who it's billed to, and add lines from the price list, changing any description, quantity or price. The paper beside the form shows it as the customer will see it. Issue invoice gives it the next number and fixes it for good, and Download PDF saves it to send. Record payment takes what the customer pays, in one payment or several, until it shows as Paid. An invoice made by mistake can be voided while it has no payments. The dashboard's Money section shows what customers owe as well, beside what you owe: how late it is and what has been paid each month.

Cash flow, at the top of the Money section, shows the money that came in and went out in each of the last 12 months, the balance, and what's expected in the next three from open invoices and unpaid bills. Its balance starts from the opening balance in Company settings. Tick Show likely deals and drafts to add money that's likely but not yet owed, and click this month or a later one to see what's behind its figures.

### Stop it

Click on the terminal window and press Ctrl+C.

### Start again from the sample data, or start with your own

Accountable comes with made-up sample data so you can look around.

- `npm run seed` replaces everything with fresh sample data, and puts back the made-up company's settings.
- `npm run empty` removes every record, so you can type in your own. It leaves the company settings as they are.

Both tell you what will be lost and only go ahead if you type `yes`. Both are safe with the app running: refresh the browser to see the result. Both keep the four teammates, so there's still someone to sign in as. They only ever touch the local copy, never the team's data in Supabase.

### Back up your data

The local copy keeps everything in one file, `data/accountable.db`. Copy that file somewhere safe to back it up. There's no undo, and nothing is backed up for you, so if the file is lost or this folder is deleted, your records go with it.

Records added before sign-in existed show their dates with no name.

### The shared app

The shared app needs a free Supabase project, for the data and for signing in, and a free Render web service, to put it on the web. Set up Supabase first. The steps below use Supabase's dashboard at <https://supabase.com/dashboard>.

#### Set up Supabase, once

1. **Make a project.** Choose the region nearest your team, and keep the database password somewhere safe. Render will need to sit in a nearby region, so note it.
2. **Turn on signing keys.** In Project Settings, open JWT Keys. If the current key is ECC (P-256) or RSA, it's already done. If it says the project uses the legacy JWT secret, click Migrate JWT secret, then Rotate keys. Accountable only accepts tokens signed with these keys, never the legacy secret.
3. **Turn off sign-ups.** In Authentication, under Sign In / Providers, turn off Allow new users to sign up. People get in only when you add them.
4. **Copy three settings into `.env`** in this folder, one per line:

   ```
   DATABASE_URL=postgresql://...
   SUPABASE_URL=https://<project ref>.supabase.co
   SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

   `DATABASE_URL` comes from the Connect button at the top of the project: choose **Session pooler** and put your database password in place of `[YOUR-PASSWORD]`. If the password has characters like `@`, `:` or `/`, they need percent-encoding, so a password of letters and numbers is easier. Use the session pooler, on port 5432, not the direct connection: on the free plan the direct one only works over IPv6, and Render can't reach it. `SUPABASE_URL` and the publishable key are in Project Settings, under Data API and API Keys. The publishable key is safe in a web page. The secret key isn't, and Accountable never needs it.

`.env` stays on your computer: git ignores it, and only `npm start` reads it. `npm run dev`, `npm test`, `npm run seed` and `npm run empty` leave those settings out, so they can't touch the team's data.

#### Add a teammate

1. In Authentication, under Users, click Add user, then Create new user. Enter their email and a password, and leave Auto Confirm User ticked. Give them the password yourself.
2. Supabase's form has no name field, so set their display name in the SQL Editor:

   ```sql
   update auth.users
   set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('display_name', 'Alex Rivera')
   where email = 'alex@example.com';
   ```

   It shows in Supabase's Display name column straight away, and in Accountable once their sign-in next renews, within the hour, or when they sign in again. Without one, Accountable shows their email.

To remove someone, delete them under Users. Their records keep their name.

#### Run the shared app on this computer

```
npm start
```

This reads the three settings from `.env`, stops if any is missing and names it, builds the frontend, and runs the shared app at `http://localhost:8000` against Supabase. It needs an internet connection. Anything you do there is done to the team's real data. Ctrl+C stops it.

The first start against an empty Supabase project builds the tables and fills them with the sample data, all or nothing. Every start checks that row-level security is on for every table, and stops if it isn't, because Supabase's public Data API could otherwise read them.

#### Clear the sample data

When the team is ready to type in its own records, run this in Supabase's SQL Editor. It removes every organization, contact, deal, activity, stage change, product, bill, quote, invoice and payment, and starts the counts that number quotes and invoices again at 1. The bills, the quotes and the invoices go in the same statement as the organizations and the deals, because each bill points at its supplier, and each quote and each invoice at its deal, and Postgres won't empty one without the other. It also resets the company settings, so the made-up company is gone: no company name, address, email or phone, Sales tax at 0%, payment terms of 30 days, QT- and INV- as the prefixes, no opening balance, the Classic design in Midnight with no logo, and nobody shown as having changed them. It leaves the people and the tables in place. It's one transaction, so if any part fails, nothing changes.

```sql
begin;
truncate table invoice_payments, invoice_lines, invoices, quote_lines, quotes, bills, activities, stage_changes,
  deals, contacts, organizations, products, number_counters;
update company_settings set
  company_name = default, address = default, email = default, phone = default,
  tax_label = default, tax_rate = default, payment_terms_days = default,
  quote_prefix = default, invoice_prefix = default,
  opening_balance_cents = default, opening_balance_on = default,
  design = default, accent_color = default, logo = default, logo_type = default, logo_fingerprint = default,
  updated_by = default, updated_at = now() at time zone 'utc';
commit;
```

Because it resets the company settings, it's for the start, before the team enters its own company details. Afterwards the Company settings page asks for the company name. New records carry on from the next id, so an old address never opens a different record. There's no undo.

#### Put it on Render

`render.yaml` describes the whole service, so Render needs only a few clicks. It deploys the `main` branch, so do this once this change is merged.

1. **Check two lines in `render.yaml` first.** `region` must be the Render region nearest your Supabase project: `oregon`, `ohio`, `virginia`, `frankfurt` or `singapore`. Render can't move a service once it exists. `TZ` must be the team's time zone, such as `America/New_York`, because it decides what the app counts as today. They're set to Europe/London and `virginia`, for a Supabase project in us-east.
2. In Render's dashboard, click New, then Blueprint, and connect this GitHub repository.
3. Render reads `render.yaml` and asks for `DATABASE_URL`, `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Paste the same values as in `.env`. Render keeps them, and they never go in the file.
4. Apply it. The first build takes a few minutes. The app is then at `https://accountable.onrender.com`, or a similar address if that name is taken, shown at the top of the service's page.

After that, Render deploys `main` by itself each time CI passes on it, and never a commit whose CI failed. If a start fails, for example because row-level security is off on a table, Render keeps the last good version running.

On the free plan, the app sleeps after 15 minutes without visits, and the next visit takes about a minute to wake it. Supabase pauses a free project after a week without use, and restoring it in Supabase's dashboard brings it back with its data.

### Not yet proven

Accountable was built on a Mac. It's built to work the same on Windows and Linux. All its checks and tests have also passed on Ubuntu Linux, and CI runs all but the end-to-end and speed tests there on every push, but nobody has used it there yet. All of them pass on Windows too, the end-to-end and speed tests included, since [Prepare: the checks on Windows](#prepare-the-checks-on-windows). Safari and Firefox may work, but only Chrome is checked.

## Running the tests

`npm run check` runs the code checks and then `npm test`. `npm test` runs the type checks and every test: backend, frontend and end-to-end. It takes about four minutes on a 10-core Mac, and about six on the 22-core Windows computer it was checked on, and ends with a short summary. It keeps going if one part fails, names what failed at the end, and exits with an error. A leftover `.only` in a test also counts as a failure, because it would quietly skip other tests. It uses its own temporary databases, so it never touches your data.

The end-to-end tests run side by side, using a number of workers chosen from your computer's cores and memory, so a smaller computer runs fewer at once and takes longer. On Windows the number also fits the memory that's free when they start, and the line above the tests says when that's fewer. To set the number yourself, for example while the computer is busy, run `ACCOUNTABLE_TEST_WORKERS=2 npm test`. The speed tests always run last and alone, so their timings are fair.

You can run the tests in several worktrees at once, with nothing to set. Each run uses ports no other run is using. No more than two go at once: the rest wait for a turn, in the order they started waiting, printing a line that says so and how many runs are ahead. The two going share the workers, and each run's speed tests wait until the others have finished their checks and end-to-end tests. On Windows, one run's end-to-end tests go at a time, and the other prints a line while it waits for them. So runs together take longer than one alone, but each gets a fair result.

To run some of the end-to-end tests on their own, such as one file, use `npm run e2e -- e2e/settings.spec.ts`. Playwright's own options work after the file, such as `-g "a save"` to pick tests by name.

Each run leaves a report of the end-to-end tests, with a screenshot of each failure. `npx playwright show-report playwright-report/main` opens it, and `playwright-report/speed` has the speed tests'. CI on GitHub doesn't run the end-to-end tests, so run `npm run check` yourself before merging.
