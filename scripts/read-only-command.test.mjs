import { describe, expect, it } from "vitest";

import { isReadOnlyCommand } from "./read-only-command.mjs";

describe("isReadOnlyCommand", () => {
  it.each([
    "git diff main...HEAD",
    "git diff --stat main...HEAD -- frontend/src 'docs/*.md'",
    "git log --oneline -20 | head -5",
    `git log --format="%h %s" --grep "harness improved"`,
    "git show HEAD:docs/spec.md | grep -n -i 'stage' | wc -l",
    "git show 'HEAD@{1}'",
    "git --no-pager -C frontend status --short",
    "git grep -n useToday -- frontend/src",
    "git merge-base main HEAD; git rev-parse --abbrev-ref HEAD",
    "git branch --show-current",
    "cd backend && grep -rn 'def ' accountable 2>/dev/null",
    `grep -rnE "foo$|a > b; rm" frontend/src || echo none`,
    "grep -rn foo\\|bar docs 2>&1 | tail -3",
    "git diff main\ngit log -1",
  ])("lets %s run", (command) => expect(isReadOnlyCommand(command)).toBe(true));

  it.each([
    "",
    "rm -rf data",
    "npm test",
    "git",
    "git commit -m x",
    "git checkout -- .",
    "git branch new",
    "git branch -D main",
    "git branch --show-current -D main",
    "/bin/rm x",
    "PAGER=evil git log",
  ])("stops %s, which isn't on the list", (command) => expect(isReadOnlyCommand(command)).toBe(false));

  it.each([
    "git log && rm x",
    "git log; rm x",
    "git log | tee x",
    "git log || rm x",
    "git log\nrm x",
    "git log & rm x",
    "git log # '\nrm x #'",
  ])("stops %s, which hides a second command", (command) => expect(isReadOnlyCommand(command)).toBe(false));

  it.each(["git diff > x", "git diff >> x", "cat <<< x > y", "git diff 2>x", "git diff 2>/dev/nullx", "git diff &> x"])(
    "stops %s, which writes to a file",
    (command) => expect(isReadOnlyCommand(command)).toBe(false),
  );

  it.each([
    "git log $(rm x)",
    'git log "$(rm x)"',
    "git log `rm x`",
    'git log "`rm x`"',
    "cat <(rm x)",
    "(rm x)",
    "git diff $FLAGS",
    "git diff --out$@put=x",
    "git diff $'--output=x'",
    "git diff -{-output=x,b}",
    "git log 'unfinished",
  ])("stops %s, where the shell could run something else", (command) => expect(isReadOnlyCommand(command)).toBe(false));

  it.each([
    "git diff --output=x",
    "git diff --outpu x",
    `git diff --ou"tput"=x`,
    "git diff --out\\put=x",
    "git -c alias.log='!rm x' log",
    "git --exec-path=x log",
    "git grep -O'rm x' foo",
    "git grep -nOrm foo",
    "git grep --open-files-in-pager=rm foo",
  ])("stops %s, a reading git command that writes or runs something", (command) =>
    expect(isReadOnlyCommand(command)).toBe(false),
  );
});
