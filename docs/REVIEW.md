# Review policy

Every change is reviewed against this policy before it merges. The reviewer reports its findings and doesn't change any code.

## Passes

Make a separate pass over every change for each of these:

- **Bugs:** the code does what it's meant to, including when something goes wrong.
- **Security:** no secrets or personal data are exposed, and nobody can do what they shouldn't.
- **Matches the spec and plan.md:** the change does what the spec and the change's own `docs/changes/<branch name>/plan.md` say, with nothing missing and nothing extra. That includes the tests: read them, and check that the ones in the plan's Proof section are there and would fail if what they cover broke. The spec is `docs/spec.md` and the area files in `docs/specs/`. Use the index in `docs/spec.md` to find every area file the change touches, including ones the change didn't edit.
- **Described by the spec:** flag any code that neither `docs/spec.md` nor an area file describes, and any area file, or summary, term or index entry in `docs/spec.md`, that the change has left out of date.
- **Follows STANDARDS.md:** the change follows the coding standards in `docs/STANDARDS.md`.

## Important

An Important finding must be fixed before the change merges. A finding is Important if the change breaks behavior that should work, leaks data or breaks a rule in AGENTS.md.

## Nits

A nit is a small point, such as style or naming, that doesn't block the merge. Report at most five per review.
