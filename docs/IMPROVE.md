# Improve the harness

Run this at Deploy, after the review fixes and before the merge. If a finding is still open, say so and carry on. Don't fix it here.

1. Look at what went wrong on this change: the review's findings, what the person corrected and what the checks caught. Record the findings in `docs/STATUS.md`, because that's where the next round looks for repeats.
2. Compare them with the earlier reviews in `docs/STATUS.md`, looking for the same kind of mistake and not only the same bug. For a mistake that has happened twice, add the correction to AGENTS.md or docs/REVIEW.md, or suggest a change to docs/STANDARDS.md for the person to make. If a tool can catch it, add it to the checks instead.
3. Remove anything out of date in `AGENTS.md` and `docs/`, apart from finished change folders. Look for "still open", "not yet" and "waiting", and check each against the code, git or CI before changing it.
4. Improve this file, so that the next round makes a better change. Keep this as the last step.
