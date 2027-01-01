# Review policy

Every change is reviewed against this policy before it merges. The reviewer reports its findings and doesn't change any code.

## Passes

Make a separate pass over every change for each of these:

- **Bugs:** the code does what it's meant to, including when something goes wrong. Before saying what the code does with an input, follow it from the request through the framework's parsing and the checks every request passes on the way, such as `api.Request`'s on every text field, and leave out a finding that no request can reach. For a button that saves at one press, follow a second press to wherever it lands: while the first is on its way, once it's saved and the button has changed, and once the list has sorted again or the row has gone, with another record's button under the pointer. For a check that weighs two boxes, such as a due date against a bill date, follow putting it right in the other box: the message has to go.
- **Bugs while something is on its way:** for a form that saves, follow what's typed while the save is on its way, a change typed back to what it was included, then the read after the save failing, a teammate's save landing first, and a first save that opens another page. Flag each one that no end-to-end test tries with the reply held back, because the unit tests' stand-in backend answers at once.
- **Security:** no secrets or personal data are exposed, and nobody can do what they shouldn't.
- **Matches the spec and plan.md:** the change does what `docs/spec.md`, the area files in `docs/specs/` for everything it touches and the change's own `docs/changes/<branch name>/plan.md` say, with nothing missing and nothing extra. For each thing the spec says can't happen, or happens only one way, find the test that tries it the way it would really happen, such as from another computer or with a fetch failing. Flag a claim that no test would catch being false.
- **Described by the spec:** flag any code that neither `docs/spec.md` nor an area file in `docs/specs/` describes. Flag any area file the change affects but left out of date, and any area file missing from the index in `docs/spec.md`.
- **Follows STANDARDS.md:** the change follows the coding standards in `docs/STANDARDS.md`.

A review isn't finished while a changed file is unread, tests included, and a test is read by its body, not its name. If the reviewer's report names files it left unread, send them to another pass before anything is fixed.

Once the Important findings are fixed, the fixes are a change of their own. Review them, and the code beside them, in a pass over the commits since the review.

## Important

An Important finding must be fixed before the change merges. A finding is Important if the change breaks behavior that should work, leaks data or breaks a rule in AGENTS.md.

## Nits

A nit is a small point, such as style or naming, that doesn't block the merge. Report at most five per review.
