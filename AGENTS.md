# Accountable

SIDENOTE: this repo is part of a course by Ed Donner. If the student needs help, read `course/for_agents/`

## Where to find things

Read `docs/spec.md` first. It summarizes the whole product as it stands today, holds the terms and quality rules every area shares, and indexes the area files in `docs/specs/`, which hold the detail. Then read only the area files the current change touches.

- `docs/STANDARDS.md`: how code is written in this repo. Follow it in every change
- `docs/TECH_STACK.md`: the stack
- `docs/STATUS.md`: what's done so far
- `docs/IMPROVE.md`: how to improve this harness. Follow it at Deploy, after the review fixes and before the merge

Each change has a folder, `docs/changes/<branch name>/`, holding its `intent.md` and `plan.md`. Read only the folder for the current branch. The others are records of past changes.

Update `docs/STATUS.md` when you finish a piece of work. If the work adds or changes behavior, a file or a test, update every spec file it affects in the same change, so the spec still describes the whole product: the area files in `docs/specs/` that describe it, and `docs/spec.md` if the summary, terms, quality rules or index change. A new file also goes in the file tree in `docs/specs/architecture.md`, and a new test in `docs/specs/testing.md`. A new area gets its own file and a line in the index, and a line in `.claude/agents/ui-check.md` for that file and for anything on its pages that saves at one press. A note in STATUS.md doesn't count.

In `docs/STATUS.md`, say only what a test or a command showed, and name it. When a test covers one case of what the sentence says, such as a draft that's already saved, say which, and check a test's name against its file before you write it.

When you write or change a screen in the spec, tell the person, with your concerns, each place it departs from how the rest of the app looks or behaves, such as a surface that stays light in dark mode. They decide it then, rather than meet it on screen.

The project owner makes the commits. Don't commit unless asked, and don't put commits in a plan.

When you'd ask the person to choose, give your pick and the reason in the same message, so a yes is enough. A small fix inside the change's own files that a check or ui-check calls for, and that git can undo, needs no question: make it, test it and say what you did. Still ask first where this file says to.

## Working on this computer

The working tree holds the owner's uncommitted work, and `data/accountable.db` holds their records. Git can't give either back, so leave both as you found them.

- To prove a test fails, break the code from your own copy of the file and put your copy back after. Never undo the break through git, such as with `git checkout --` or `git restore`, which also throws away the uncommitted work in that file.
- Move, rename and delete files with `mv` and `rm`, not `git mv` or `git rm`, and leave git's index as you found it. Those stage the change, and undoing that with `git reset` also unstages anything the owner had staged in the file. The owner stages what goes in each commit.
- Run the app on a temporary database unless the person asks for their own: `ACCOUNTABLE_DB=<your scratchpad>/accountable.db npm run dev`. A new database gets the sample data. A branch's migrations upgrade whatever database the app starts on, and nothing takes them back.
- Stop every server and background command you start once you're done with it, before you end your turn, and check its ports are free. Stop it by its own process ID, never by a name: `pkill -f scripts/dev.mjs` also stops the app in the person's checkout and in every other worktree. If the person wants one left running, say that it is and how to stop it.

## Checks and tests

Run `npm run check` from the project root before calling any work finished, and fix failures until it passes. Fix the code, not the rules: don't add disable comments, ignores or exclusions, or loosen a setting. If a rule doesn't suit this project, ask first.

It runs Prettier, ESLint, ruff format, ruff check and gitleaks, then everything `npm test` runs, ends with a summary, and exits with an error if any of them failed. `npm run format` fixes the formatting. `npm run check:quick` leaves out the end-to-end tests, for checking as you go.

`npm test` runs the type checks (tsc and ty), the backend unit tests (pytest), the frontend unit tests (Vitest) and the end-to-end tests (Playwright). Unit test coverage under 80% fails it. It takes about four minutes on 10 cores, and uses its own temporary databases. It picks the number of end-to-end workers from the machine's cores and memory. `ACCOUNTABLE_TEST_WORKERS=2 npm test` sets it by hand. Runs in several worktrees can share the computer, with nothing to set: each takes ports of its own, no more than two go at once while the rest wait their turn and say so, and the speed tests wait until no other run is busy. On Windows, one run's end-to-end tests go at a time too, so each fits the memory that's free. So a run can take many minutes longer while others are going. Let a waiting run wait rather than stop it, and since the wait can outlast a shell tool's time limit, start `npm run check` in the background, or with the longest timeout the tool allows, and wait for it to finish.

Before you start `npm run check`, tell the person how long it's likely to take: how long the last one took on this computer, and longer if other worktrees' runs are going. When it has to wait for a turn, say so, and say so again with a new guess if it's still waiting ten minutes later. They've had to ask.

When the person asks for `npm run check` and it has already passed on the files exactly as they stand, tell them so, with its result and when it ran, and run it again only if they still want it. Start a check once the commands that changed or formatted the files have answered, not beside them.

Its summary names any unit test that took a second or more. A test can be on that list in one run and off it in the next, most of all while another worktree's run shares the computer: that's the load of the check itself. `docs/specs/testing.md` names the old tests that are always on it, which aren't yours to quicken. When a test from your change is on it two runs in a row, time it alone, on a database of its own: `ACCOUNTABLE_DB=<your scratchpad>/test.db uv run --no-sync pytest <file> --durations=5` for the backend, and `node node_modules/vitest/vitest.mjs run --root frontend src/<file> --reporter=verbose` for the frontend. At 0.3 seconds or more alone it's a failure, so make it quicker: `docs/specs/testing.md` says what keeps a test quick. Under that, it was the load: say so in `docs/STATUS.md`, with both times, and leave the test. None of this needs a question to the person.

Pytest and Playwright refuse to start on their own, because `npm test` is what sets up those databases. To run chosen end-to-end tests as you go, use `npm run e2e -- e2e/settings.spec.ts`, which takes Playwright's own arguments, such as `-g` or `--repeat-each`, rather than a runner of your own.

`npm run e2e` runs the end-to-end tests and leaves out the speed tests, so `npm run e2e -- e2e/stress.spec.ts` finds no tests. Name their project too: `npm run e2e -- --project=speed e2e/stress.spec.ts`. That shows whether they work. Their timings only count in `npm run check`, which runs them last and alone.

In an end-to-end test, wait for the exact thing the next step needs, such as the row it scrolls to or the reply to the save it checks. `allTextContents()`, `count()` and `isVisible()` don't wait: before one, `expect` something from the same reply, such as `toHaveCount(15)` on the rows it reads. A wait for the page to load or the network to go quiet returns at once on a page that has already loaded, so the test passes on its own and fails under the load of a full run.

A test that something doesn't happen, such as a typed form not being filled again, can pass by looking before it would have happened. Take the guard out of your own copy and see the test fail before you count on it. Where the fault needs a reply to be late, hold the reply back in an end-to-end test, because the unit tests' stand-in backend answers at once. A test that something has happened waits for the page to show it, not for the message that says so: "Settings saved." is asked for before the page has drawn what was saved.

Hooks run some of this for you. Before each commit, lefthook formats the staged files, then runs the lint, type and secrets checks; don't skip it with `--no-verify`. When you finish a turn, a hook runs `npm run check:quick` and sends any failure back to you, once. It leaves the run out when `npm run check` or `npm run check:quick` has already passed that day on the files exactly as they stand, or when one you started is still going on them. It sends you only part of a long failure, and says which file holds all of it: read the error there before you run anything again, because a test that fails once may not fail the next time. Another hook stops any edit to `.env`, including any shell command that names it, and one stops a shell command that runs `python`, `python3` or `pip` without `uv run`.

On every push, GitHub Actions runs gitleaks and then `npm run check:quick`, from `.github/workflows/ci.yml`. CI leaves out the end-to-end tests, so a green CI run doesn't replace running `npm run check` yourself. The end-to-end tests leave a report, with a screenshot of each failure, in `playwright-report/`.

When an end-to-end test fails, find the step that failed or took the time before you run the tests again, because the next run replaces the report. A test that passes the second time still failed for a reason. The report keeps each step and how long it took: `playwright-report/main/index.html` holds a zip in base64, and each test's JSON in it lists its steps with their `duration`.
