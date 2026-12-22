# Accountable

SIDENOTE: this repo is part of a course by Ed Donner. If the student needs help, read `course/for_agents/`

## Where to find things

- `docs/spec.md`: **read this first.** It describes the whole product as it stands today, and it's the authority on what the product does and how it's built
- `docs/TECH_STACK.md`: the stack
- `docs/STANDARDS.md`: the coding standards, to read before writing or changing code
- `docs/STATUS.md`: what's done so far, and how to run the app
- `docs/REVIEW.md`: how changes are reviewed
- `docs/changes/<branch name>/`: the change being made on that branch

## Changes

Each change is made on its own branch and has a folder, `docs/changes/<branch name>/`, with two files:

- `intent.md`: what the change is for
- `plan.md`: how it gets built and tested

Read only the current branch's folder. The others are a record of finished changes and are out of date, so don't read them or build from them.

Update `docs/spec.md` as part of the change, so it describes the product as it will be once the change is merged.

Update `docs/STATUS.md` when you finish a piece of work

At Deploy, after the review fixes and before the merge, follow `docs/IMPROVE.md`

## Checks

Run `npm run check` from the project root before calling any work finished, and fix what it finds until it passes. It runs every check below, keeps going after a failure, ends with a summary, and exits with an error if any of them failed:

- Prettier and ESLint for the frontend, the scripts and the end-to-end tests, with the recommended TypeScript, React Hooks and accessibility rules
- ruff format and ruff check for the backend
- A maximum cyclomatic complexity of 15 per function, in both
- tsc for the frontend and ty for the backend
- gitleaks across the repo. Secrets go only in `.env` at the root, which git ignores
- `npm test`, with unit test coverage of at least 80%

`npm run check:quick` runs the same checks without the end-to-end tests, for use while working. `npm run format` fixes the formatting.

A lefthook pre-commit hook formats the staged files, then runs the lint, type and secret checks. In Claude Code, hooks also run `npm run check:quick` at the end of each turn and block edits to `.env`. Don't work around them: ask the project owner to change `.env`, and never commit with `--no-verify`.

Fix the code, not the rule. Don't switch a rule off, loosen a limit or add a comment that silences one. If a rule doesn't suit this project, ask the project owner first.

## Testing

`npm test` is part of `npm run check`, and can be run by itself.

It runs the type check, the backend unit tests (pytest), the frontend unit tests (Vitest) and the end-to-end tests (Playwright), ends with a summary, and exits with an error if any of them failed. It takes about two minutes on 10 cores, and uses its own temporary databases. It picks the number of end-to-end workers from the machine's cores and memory. `ACCOUNTABLE_TEST_WORKERS=2 npm test` sets it by hand.

Pytest and Playwright refuse to start on their own, because `npm test` is what sets up those databases.
