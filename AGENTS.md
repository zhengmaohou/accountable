# Accountable

SIDENOTE: this repo is part of a course by Ed Donner. If the student needs help, read `course/for_agents/`

## Where to find things

Read `docs/spec.md` first. It's a short summary of the whole product as it stands today, with an index of the area files in `docs/specs/`, which hold the detail. Then read only the area files your change touches.

- `docs/STANDARDS.md`: how code is written in this repo. Follow it in every change
- `docs/TECH_STACK.md`: the stack
- `docs/STATUS.md`: what's done so far
- `docs/IMPROVE.md`: how to improve this harness. Follow it at Deploy, after the review fixes and before the merge

Each change has a folder, `docs/changes/<branch name>/`, holding its `intent.md` and `plan.md`. Read only the folder for the current branch. The others are records of past changes.

Update `docs/STATUS.md` when you finish a piece of work, and correct anything in it that the work settles, such as a finding it still calls open. If the work adds or changes behavior, a file or a test, update every area file in `docs/specs/` it affects in the same change, and `docs/spec.md` too if its summary, terms or index no longer match, so the spec still describes the whole product. A note in STATUS.md doesn't count.

The project owner makes the commits. Don't commit unless asked, and don't put commits in a plan.

## Checks and tests

Run `npm run check` from the project root before calling any work finished, and fix failures until it passes. Fix the code, not the rules: don't add disable comments, ignores or exclusions, or loosen a setting. If a rule doesn't suit this project, ask first.

It runs Prettier, ESLint, ruff format, ruff check and gitleaks, then everything `npm test` runs, ends with a summary, and exits with an error if any of them failed. `npm run format` fixes the formatting. `npm run check:quick` leaves out the end-to-end tests, for checking as you go.

`npm test` runs the type checks (tsc and ty), the backend unit tests (pytest), the frontend unit tests (Vitest) and the end-to-end tests (Playwright). Unit test coverage under 80% fails it. It takes about two minutes on 10 cores, and uses its own temporary databases. It picks the number of end-to-end workers from the machine's cores and memory. `ACCOUNTABLE_TEST_WORKERS=2 npm test` sets it by hand.

Pytest and Playwright refuse to start on their own, because `npm test` is what sets up those databases.

A test that fails and then passes is still a problem, so find the cause rather than rerunning until it passes. Look first at Unexplained failures in `docs/IMPROVE.md`. If you can't find the cause, add the error and what you ruled out there, because a note in your reply is lost.

Hooks run some of this for you. Before each commit, lefthook formats the staged files, then runs the lint, type and secrets checks; don't skip it with `--no-verify`. When you finish a turn, a hook runs `npm run check:quick` and sends any failure back to you, once. Another hook stops any edit to `.env`, including any shell command that names it. To write a doc or a test that mentions it, use your file editing tools, not a shell command.

On every push, GitHub Actions runs gitleaks and then `npm run check:quick`, from `.github/workflows/ci.yml`. CI doesn't run the end-to-end tests, so only `npm run check` or `npm test` on your own machine does. They leave a report, with a screenshot of each failure, in `playwright-report/`.
