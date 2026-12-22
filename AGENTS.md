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

## Testing

Run `npm test` from the project root before calling any work finished, and fix failures until it passes.

It runs the type check, the backend unit tests (pytest), the frontend unit tests (Vitest) and the end-to-end tests (Playwright), ends with a summary, and exits with an error if any of them failed. It takes about two minutes on 10 cores, and uses its own temporary databases. It picks the number of end-to-end workers from the machine's cores and memory. `ACCOUNTABLE_TEST_WORKERS=2 npm test` sets it by hand.

Pytest and Playwright refuse to start on their own, because `npm test` is what sets up those databases.
