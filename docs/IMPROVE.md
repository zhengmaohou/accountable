# Improve the harness

Run this at Deploy, after the review fixes and before the merge. It changes only the harness: the docs that guide agents, the hooks, the agents, the checks and the test helpers, never the app. If review findings are still open, say so first and leave them to the review fixes.

1. Look at what went wrong on this change: the review's findings, what the person corrected and what the checks caught. Look in:
   - the review's report and the review sections of docs/STATUS.md
   - the person's own messages in the coding agent's session logs, for anything they had to correct or say more than once. Claude Code keeps one `.jsonl` file per session in `~/.claude/projects/`, in the folder named after this project's path
   - the hook results and failed checks in those logs, and anything the agent says it got wrong. Read its replies too, because it may mention a failure there and nowhere else
   - the subagents' logs, in a folder named after each session, which hold the full review reports and the commands their hooks stopped
2. Before you call a mistake new, search every session's logs for its error message, not only this change's. Compare the errors rather than the names of the tests, because one cause can fail a different test each time.
3. For a mistake that has happened twice, in this change or across changes, add the correction to AGENTS.md or docs/REVIEW.md, or suggest a change to docs/STANDARDS.md for the person to make. If a tool can catch it, add it to the checks instead. Check both lists below for earlier times.
4. Add each mistake that has happened only once to Seen once, with the change it came from and the fix you'd make if it comes back. Take out any that became a rule.
5. Remove anything out of date, in the harness docs and in docs/STATUS.md, such as a finding still marked open after it was fixed. Check each claim that something hasn't happened yet against the code, git or the live system, reading only.
6. Say in docs/STATUS.md what this run changed.
7. Improve this file, so that the next round makes a better change. Keep this as the last step.

## Unexplained failures

Tests that failed and then passed, with no cause found. Add the date and the error each time one comes back, and take it out once it's fixed.

- **The test database's reset dies without a message:** `python -m accountable.cli`, run by `e2e/helpers.ts` with `seed` or `empty`, fails before the test opens a page, so it can fail any end-to-end test. Seen on Windows only: twice on December 22, 2026, then on December 23 and 24.
  - Ruled out: a Python exception, such as a locked database, because that would print a traceback. Running the command on its own 502, 90 and 156 times never failed, so it seems to need the load of the full run.
  - Best lead: Windows logged python.exe crashing in ntdll.dll (0xc0000005) at 6:49 PM on December 22, during the first failed run. It logged nothing for the one on December 24.
  - Next time: the error now gives the exit code, and Python's own account of a crash. Start from those.

## Seen once

- **dark-mode, lost work:** while proving a test fails, `git checkout --` restored a file from the last commit and wiped the new code in it. The owner commits at the end, so the tree holds work git doesn't have. Fix if it comes back: undo a deliberate break by reverting your own edit or from a copy, never through git.
- **dark-mode, wrong baseline:** the plan said to compare light mode with `main`, but the local `main` has no app. The build used the commit the branch started from. Fix if it comes back: plans name the branch's starting commit, from `git merge-base`, as the baseline.
- **dark-mode, test data clash:** two end-to-end tests on the same worker added a deal with the same name, and one found the other's. Fix if it comes back: each test names its records after itself.
- **multi-user, reload before the save:** Pipeline tests waited with `waitForLoadState("networkidle")`, which returns at once if the page has already been idle, so a reload could beat the last save. Five tests now use `waitForSavedOrder`. Fix if it comes back: an ESLint rule that stops `networkidle` in `e2e/`.
- **multi-user, real data in a test:** an agent pointed a test script at `data/accountable.db` to try out its guard. Claude Code's permission check stopped it. Fix if it comes back: a rule in AGENTS.md that guards are tried on a made-up project in a temporary folder.
- **multi-user, a live change not mentioned first:** an agent ran `npm start` when asked, and only said afterwards that it had probably run a waiting migration on the live database. Fix if it comes back: `npm start` names the waiting migrations and asks before it runs them.
- **multi-user, unclear replies:** the owner had to ask "done or not?", and took an agent's "stage 3" for the plan's phase 3, so a by-hand check was nearly skipped. Fix if it comes back: a rule in AGENTS.md to open with whether the work is finished, and to use only the plan's names for its steps.
