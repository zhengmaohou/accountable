The MVP is built and its automated tests pass. `docs/spec.md` and the area files in `docs/specs/` describe the whole product as it stands today, and `docs/TECH_STACK.md` has the stack. The MVP's intent and the build plan that was followed are in `docs/changes/mvp/`. Stage 6 is complete.

## Sign-in, search and a user menu: being built

The `multi-user` branch follows `docs/changes/multi-user/plan.md`, in three phases. The spec already describes the finished change.

- **Phase 1, sign-in and the database:** done, and `npm run check` passes with 2,271 tests. Everyone signs in, each record says who added it, and the same code runs on SQLite and Postgres. The owner went through the plan's by-hand check with `npm start` against Supabase on December 23, 2026, and it all worked.
- **Phase 2, search:** done, and `npm run check` passes with 2,348 tests. The box in the top bar finds organizations, contacts and deals by name from every screen. At the Q1 limits its results arrive about 50ms after a pause in typing, against a limit of 200ms. It has only run on SQLite so far. Searching against Supabase is part of the by-hand check after phase 3.
- **Phase 3, the user menu:** built and reviewed, and `npm run check` passes with 2,388 tests. The menu under your initials holds your name and email, the theme and Sign out, and replaces the moon button. System follows the device. Still to do, with the owner: the plan's by-hand check with `npm start`, now with searching and signing out, then the deploy to Render and the same check there.

The build changed or added to the spec in these places:

- **`shell.md`, N7:** what the menu shows while `GET /me` can't be read.
- **`sign-in.md`:** the backend replies 503, not 401, when Supabase's keys can't be fetched. A body that isn't JSON is refused with a 415 or 422 before the sign-in is checked. It also says what other tabs show after a sign-out, what too many attempts shows, and how long a lost connection can take to recover.
- **`data.md`:** the date in "Added by" shows in each person's own time zone.
- **`search.md` and `design.md`:** how the list closes and opens again, where accented letters sort, and what a failed search says.
- **`running.md`:** `npm start` takes the settings only from `.env`, and hides any value that turns up in its output.

On Windows, an end-to-end test that restarts the app failed now and then, because `taskkill` gives an error when a process ends by itself just before it gets there. The tests now go by whether the app has stopped.

A Pipeline test also failed now and then, because it could reload the page before the last move was saved. The five tests with that gap now wait for the server to have the move.

One in `e2e/mode.spec.ts`, "switching keeps what's on screen", failed now and then on a busy computer, because it could scroll before the rows had loaded, when the page was too short to move. It now waits for the rows. Delaying them by a second made the old version fail the same way.

The `reviewer` agent went over the whole branch and found one important problem and five smaller ones. Fixed, each with a test:

- **Search:** the list could open after you'd left the box, if the results came late.
- **Signing out:** with no connection and a sign-in that had run out, the saved sign-in stayed for about 20 seconds, so closing the tab could undo the sign-out. A deal move still being saved could also put old deals back in the page.
- **Settings:** the build now refuses a key that isn't the publishable one.
- **Postgres:** the test that writes each query out for Postgres now covers every route.

The `ui-check` agent then went over every page, in light and dark mode, and found one minor problem, which was there before this branch: long email addresses in the Contacts table were cut off with no way to read the rest. Cut-off text in every table now shows in full in a tooltip (`records.md`, T11).

A second, independent review, in `docs/INDEPENDENT_REVIEW.md`, had one important finding, that signing out uses an admin-only call. It was tested and rejected, and the reasons are in that file.

Supabase's own check of the live database, on December 23, 2026, found row-level security off on all seven of Accountable's tables. Its public roles had no access to them, so nothing was exposed. `0004_row_level_security.py` turns it on as a second barrier (`security.md`). It ran on the live database with `npm start` on December 24, 2026, and row-level security is now on for all seven tables.

The sixth finding from the review was `.vscode/settings.json`, one person's editor settings, which had been committed on this branch. Fixed: it's out of git, and `.gitignore` no longer makes an exception for it.

## Spec split by area

`docs/spec.md` is now a short summary of the whole product, with the terms every area uses and an index. The detail moved, with its wording and requirement codes unchanged, into 12 files in `docs/specs/`: eight for product areas, such as `deals.md`, and four for what every area shares, such as `design.md`. `AGENTS.md`, `docs/REVIEW.md` and the two subagents now point to the area files. No code changed. Older sections below that name `docs/spec.md` mean the spec as a whole.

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

`typescript-eslint` can't read TypeScript 7, so the root has TypeScript 6.0 for ESLint alone, and the type check still uses TypeScript 7. `docs/spec.md` has the details.

Running the checks on Windows for the first time found these four things, now fixed:

- **Line endings:** git checked every text file out with CRLF, which Prettier fails. `.gitattributes` now keeps them at LF on every computer.
- **Paths in two tests:** `frontend/src/layout.test.ts` and `scripts/test-plan.test.mjs` expected `/` between folders.
- **Another tool's files:** Prettier and ESLint now leave out `.github/modernize/`, which a VS Code extension writes and git ignores.
- **False alarms from gitleaks:** it took two lines of SQLAlchemy's code in `.venv/` for keys. `.gitleaks.toml` now leaves that folder out, and git ignores it.

Six end-to-end tests failed there too. These needed changes only to the tests, and `npm run check` now passes on Windows:

- **Stopping a copy of the app:** the tests' stop signal ended only `scripts/dev.mjs` on Windows, and its two servers carried on. The tests now stop all of its processes. A test can't send a real Ctrl+C on Windows, so that one is skipped there and has to be checked by hand, which nobody has done yet.
- **Seeding and emptying a copy:** the tests now start npm the way the scripts do, because Windows can't run it directly.
- **Files outside the frontend:** the security tests now use the addresses Vite uses for files on Windows, such as `/@fs/C:/...`.

Those tests led to a security problem in the app, on Windows only, now fixed. An address such as `//docs/spec.md?import&raw` made Vite try to open a file-sharing connection (port 445) to a computer called `docs`. Any web page could have asked for one while Accountable was running, and Windows may offer the user's sign-in details when it connects. Only the connection attempt was seen. Eleven ways of writing such an address did it, all with a backslash or two slashes in a row, and `frontend/vite.config.ts` now refuses those before Vite looks for the file. `e2e/security.spec.ts` checks them on every computer.

## Hooks

Three hooks run the checks without anyone having to remember them:

- **Before each commit:** lefthook formats the staged files and adds the changes to the commit, then runs ESLint, ruff check, tsc, ty and gitleaks. It leaves out the tests and takes a few seconds. `npm install` sets it up.
- **When the coding agent finishes a turn:** a hook runs `npm run check:quick` and sends any failure back to the agent, once a turn, so it can't loop.
- **Edits to `.env`:** a hook stops the agent's file tools on any file called `.env`, and any shell command that names it.

Testing them showed that gitleaks only said how many secrets it found, not where, in the hook and in `npm run check` alike. Both now name the file and line, with the secret hidden. `npm run check:quick -- --failures-only` is new: it shows only what failed, and the agent's hook sends that.

The first commit on Windows failed at the secrets check with a shell error, though there was no secret. lefthook cuts a command off at its first double quote there, so the check in `lefthook.yml` now uses single quotes.

## Subagents

The coding agent has two subagents, in `.claude/agents/`. Both run on Sonnet, report what they find and change no code:

- **reviewer:** reviews a branch or a commit with `docs/REVIEW.md` and reports its findings by severity. A subagent's tool list can't limit its shell to some commands, so the reviewer has a hook of its own, `scripts/agent-read-only.mjs`, which stops any command that doesn't only read.
- **ui-check:** opens each page of the running app with the Playwright MCP server, takes screenshots into `.playwright-mcp/` and checks them against the brand skill and the spec. Its browser tools can save files anywhere in the project, so it has a hook of its own too, `scripts/agent-screenshot-folder.mjs`, which stops any file going outside that folder. The app has to be running first.

Claude Code loads a new `.claude/agents/` folder when it starts, so restart it before using them for the first time.

## CI

`.github/workflows/ci.yml` runs on every push, to any branch, on GitHub's Ubuntu runner. It installs gitleaks and scans every commit first, so a leaked secret fails the run straight away. Then it installs Node 26 and the latest uv, and runs `npm run check:quick`. It uses no secrets.

CI ran the full `npm run check` at first. It now leaves out the end-to-end and speed tests, and no longer uploads a Playwright report. A push can pass CI with an end-to-end test failing, so run `npm run check` before pushing.

Running the full check on Linux for the first time found two things, both now fixed:

- **`npm run dev` could finish before the backend had stopped.** concurrently starts each server through a shell, and on Linux that shell stays in between. A stop ends the shell at once, so the script exited while the backend still held its port, for up to about 100ms. Starting again straight away said the port was in use, and one end-to-end test failed that way. Each server now starts with `exec`, so the shell becomes the server. The Mac wasn't affected.
- **There was no Playwright report to keep.** Playwright only wrote the results the summary reads, into the temporary folder, and the screenshots of any failures went with that folder at the end of each run. An HTML report with those screenshots is now kept in `playwright-report/main` and `playwright-report/speed`.

## Improving the harness

`docs/IMPROVE.md` is a short routine for Deploy, after the review fixes and before the merge. It looks back at what went wrong on the change, turns a mistake that has happened twice into a rule or a check, removes what's out of date, and ends by improving itself. `AGENTS.md` points to it.

It was first run on `dark-mode`, before that branch's review fixes, using the review's four findings, the session logs and the hook results. Two mistakes had happened more than once, and `AGENTS.md` now has a rule for each:

- **Commits:** the project owner had to say "Leave the commits to me" in three sessions, and the dark-mode plan still said to commit after each phase. The owner makes the commits, and plans don't schedule them.
- **The spec fell behind the code:** every review so far found something the spec didn't describe, and on `dark-mode` a change was noted in STATUS.md but not in the spec. Work that adds or changes behavior, a file or a test now updates the spec in the same change.

`docs/IMPROVE.md` now says where to look for what went wrong and keeps a list of mistakes seen once, so the next run can tell when one comes back. This section and the third review's open items above were brought up to date.

The second run was on `multi-user`, after its review fixes. Going back through every session showed that some mistakes had been met as new each time, because they were only mentioned in a reply. What it changed:

- **Tests that fail, then pass:** `AGENTS.md` now says to find the cause, or write the failure down in `docs/IMPROVE.md`, which has a new list for them. The command that resets the test database has died without a message four times since `dark-mode`, and nobody had noted it. Its error now says how it ended, which led to the likely cause: Windows' system-information service, which the command no longer asks. `docs/IMPROVE.md` has the details.
- **STATUS.md out of date:** it still called three things open that were settled. `AGENTS.md` now says to correct what a piece of work settles.
- **Commands the hooks stop:** agents kept writing docs that mention `.env` with shell commands, which the hook stops, and the reviewer kept trying commands its hook doesn't allow. `AGENTS.md` and the reviewer's instructions now say what to use instead.
- **Tests left out of reviews:** both reviews of this branch left some or all of the tests unread. `docs/REVIEW.md` now asks for them.

Four mistakes seen once went on the list in `docs/IMPROVE.md`.

## Dark mode

Built on the `dark-mode` branch, following `docs/changes/dark-mode/plan.md`. A round button in the top bar, just before the date, switches between light and dark mode on every screen. It shows a moon in light mode and a sun in dark mode. Light mode is the default. The choice is saved in this browser under `accountable-mode`, and a short script at the top of `frontend/index.html` applies it before anything draws, so a reload in dark mode doesn't flash light first. The `multi-user` branch has since replaced the button with the user menu, and added System.

- **Colors:** every color is now a token in `frontend/src/styles.css`, with the dark values in one block under `[data-mode="dark"]`. `frontend/src/colors.test.ts` fails if any other file names a color value, or if the dark block sets a token `@theme` doesn't have. Text that sat on Sea Green, Marigold or Coral by inheriting ink now names Midnight, so it stays readable when ink turns Sea Mist.
- **Messages:** they now use the brand's colors in both modes, on the raised surface with no outline. This is the one planned change to light mode besides the button. They also get the brand's focus ring, which Sonner's own styles had hidden.
- **Shadows:** a token like `--shadow-dialog` is used as `shadow-(--shadow-dialog)`, because Tailwind copies a plain `shadow-dialog`'s value into the class, and the dark value then couldn't replace it.
- **Spec change:** the contrast sweep found that error messages beside a field, in the small Alert chip's red, were 2.46:1 on a dark dialog. `docs/spec.md` now has a Raspberry text token for them: the same `#D23E62` in light mode, and `#F591A9` in dark mode, at 5.08:1.

Light mode was compared pixel by pixel with the commit before this change, on the dashboard, the three tables, the three kinds of record page, the pipeline and the Add deal dialog, at 1440 by 900 and 1280 by 720. The local `main` branch is the course's own and has no app in it, so the comparison used commit `f48c944` instead. Before the button went in, every screen was identical. At the end, the only difference was the button's 15px moon icon.

Every screen was also walked in both modes at both sizes, on a temporary database. `docs/changes/dark-mode/` holds the dashboard and the pipeline in both modes. Two things are left for the project owner to judge. In dark mode, a dragged card is the same color as the cards beneath it, as the spec says, so it stands out by its shadow alone, which shows less on the dark board. The browser's own date picker and select lists open outside the page, where screenshots can't reach, so only their `color-scheme: dark` is tested.

`npm test` now runs 1,636 tests, including 50 new ones for dark mode.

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
2. **SQLite handling outside `db.py`:** `crm/timeline.py` works around SQLite returning union columns as text, and the plan keeps SQLite-specific code in `db.py`. It was harmless. Fixed on `multi-user`: the query now gives those columns their types, so the workaround is gone.

`npm test` now runs 1,368 tests.

## Running Accountable

There are two ways to run it on your own computer:

- `npm run dev` is for looking around and for working on Accountable. It has its own data and made-up teammates to sign in as, and nothing you enter leaves the computer.
- `npm start` runs the built app on the team's real data, on Supabase. It needs [setting up](#set-up-supabase-once) first.

The team's everyday copy runs [on Render](#put-it-on-render).

### Install two things, once

1. **Node**, version 24 or later: get the LTS installer from <https://nodejs.org>.
2. **uv**: follow the steps at <https://docs.astral.sh/uv/getting-started/installation/>.

You'll also need Google Chrome, which is the one browser Accountable is tested with.

### Start it

Open a terminal in this folder and run:

```
npm run dev
```

The first time, this downloads what Accountable needs, so it takes a few minutes and needs an internet connection. After that it starts in seconds and works with no connection at all. When it's ready it prints an address:

```
Accountable is running at http://localhost:5173
```

Open that address in Chrome and choose a made-up teammate to sign in as. There's no password. Keep the terminal window open while you use Accountable.

If you used Accountable before it had sign-in, copy `data/accountable.db` somewhere safe before the first start, because that start updates the file. Records you already had say "Added by: Not recorded".

If it says a port is in use, Accountable is probably already running in another window.

The button with your initials, at the top right, opens a menu with the theme and Sign out. The theme is Light, Dark or System, which follows your computer's own setting. This browser remembers your choice, even after you sign out.

### Stop it

Click on the terminal window and press Ctrl+C.

### Start again from the sample data, or start with your own

Accountable comes with made-up sample data so you can look around. These two commands only ever change the file on this computer, never the team's data:

- `npm run seed` replaces everything with fresh sample data.
- `npm run empty` removes everything, so you can type in your own records.

Both tell you what will be lost and only go ahead if you type `yes`. Both are safe with the app running: refresh the browser to see the result.

### Back up your data

With `npm run dev`, everything lives in one file, `data/accountable.db`. Copy that file somewhere safe to back it up. There's no undo, and nothing is backed up for you, so if the file is lost or this folder is deleted, your records go with it.

The team's data is only as safe as the Supabase project. Supabase's free plan keeps no backups, and Accountable makes none.

### Set up Supabase, once

Do this in the Supabase project's dashboard before the first `npm start` or deploy:

1. **Turn off new sign-ups first.** The setting is called "Allow new users to sign up". While it's on, anyone who finds the app's address could make an account and see everything.
2. Turn off the Data API. Accountable doesn't use it.
3. Check that the project signs its tokens with a public-key signing key (ES256 or RS256), not the older shared secret, which Accountable refuses.
4. Add each person as a user, with their email, a password and the email already confirmed. Before you give them the password, set the name everyone sees by running this in the SQL editor with their name and email:

   ```sql
   update auth.users set raw_user_meta_data = raw_user_meta_data || '{"display_name": "Dana Brooks"}'
   where email = 'dana@accountable.example';
   ```

   The editor says "Success. No rows returned" even if the email matched nobody, so check the name with `select email, raw_user_meta_data ->> 'display_name' from auth.users;`. Until someone has a name, their email shows instead. If you set it after they've signed in, it shows the next time they sign in, or within an hour.

5. Put three settings in a file called `.env` in this folder, one to a line, as `NAME=value`. Git ignores the file. Never share it.

   | Setting | Where it comes from |
   |---|---|
   | `DATABASE_URL` | The database's connection string, for the **session pooler**, with the database password filled in. If the password has symbols such as `#` or `@`, percent-encode them: `#` is `%23` and `@` is `%40`. |
   | `SUPABASE_URL` | The project's address |
   | `SUPABASE_PUBLISHABLE_KEY` | The publishable key, which starts `sb_publishable_` |

To remove someone, delete their user in the dashboard. They lose access within an hour, and their name stays on what they added.

Supabase pauses a free project after about a week with little activity. Someone then has to restore it in the dashboard.

### Run the built app on the team's data

```
npm start
```

This builds the app and prints `Accountable is running at http://localhost:8000`. It uses the team's real data, so a change made here is a change for everyone. The very first start builds the tables and fills them with the sample data, which can take a few minutes. It says so while it works.

When the team is ready to use its own records, run this in Supabase's SQL editor. It removes every organization, contact, deal and activity, and can't be undone:

```sql
truncate accountable.organizations, accountable.contacts, accountable.deals,
  accountable.activities, accountable.stage_changes;
```

### Put it on Render

1. Check that `region` in `render.yaml` is still the one nearest the Supabase project. It's `oregon`, because the project is in `us-west-2`. Render can't change it once the service is created.
2. In Render, make a new Blueprint from this repo. Render reads `render.yaml` and asks for the three settings.
3. When it's deployed, open its `onrender.com` address and sign in.

After that, each push to `main` deploys by itself once CI passes on it. If Render doesn't deploy, look at the run in the repo's Actions tab first.

The free plan stops the service when nobody has used it for 15 minutes. The next visit starts it again, which takes about a minute.

### Not yet proven

Accountable has only been tried briefly against Supabase, and has not been deployed to Render. It has only been used day to day on a Mac. It's built to work the same on Windows and Linux. Its checks and tests also pass on Windows 11, apart from the Ctrl+C test, which is skipped there, and on Ubuntu Linux. CI uses Ubuntu too, but no longer runs the end-to-end tests there. Safari and Firefox may work, but only Chrome is checked.

## Running the tests

`npm run check` runs the code checks and then `npm test`. `npm test` runs the type checks and every test: backend, frontend and end-to-end. It takes about two minutes on a 10-core Mac, and ends with a short summary. It keeps going if one part fails, names what failed at the end, and exits with an error. A leftover `.only` in a test also counts as a failure, because it would quietly skip other tests. It uses its own temporary databases, so it never touches your data.

The end-to-end tests run side by side, using a number of workers chosen from your computer's cores and memory, so a smaller computer runs fewer at once and takes longer. To set the number yourself, for example while the computer is busy, run `ACCOUNTABLE_TEST_WORKERS=2 npm test`. The speed tests always run last and alone, so their timings are fair.

Each run leaves a report of the end-to-end tests, with a screenshot of each failure. `npx playwright show-report playwright-report/main` opens it, and `playwright-report/speed` has the speed tests'. CI doesn't run these tests, so the report is only ever on your own computer.
