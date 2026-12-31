# Independent review

Compared `cash-flow` against `main` using `docs/REVIEW.md`. Style was skipped.

## Important

- **Missing held-reply coverage for settings save races** — `e2e/settings.spec.ts` holds the settings PATCH reply while a new opening balance is typed, then forces the post-save read to fail. It does not hold the reply while the user types a value back to what was sent, or while a teammate's settings save lands first. The teammate test in this file saves and reloads sequentially, and the unit-test backend answers immediately. The review policy requires end-to-end tests with a held reply for these in-flight cases, so the behavior of the new opening-balance fields in those races is not verified.

## Nits

None.
