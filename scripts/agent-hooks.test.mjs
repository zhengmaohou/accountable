import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

import {
  envGuardReply,
  isEnvFile,
  isInPlaywrightFolder,
  playwrightFolderGuardReply,
  readOnlyGuardReply,
  readsOnly,
  runsBarePython,
  shorten,
  stopHookReply,
  toolsListedIn,
  uiCheckToolReply,
  uvGuardReply,
} from "./agent-hooks.mjs";

const HERE = import.meta.dirname;

// Starting a Node process can take several seconds while two test runs' checks start at the
// same moment, which the turns allow: 5 to 8 seconds were seen on Windows, past the usual 5.
const STARTS_PROCESSES = { timeout: 30_000 };

function hook(script, input) {
  const run = spawnSync(process.execPath, [path.join(HERE, script)], {
    input: JSON.stringify(input),
    encoding: "utf8",
  });
  return { code: run.status, reply: run.stdout.trim() ? JSON.parse(run.stdout) : null };
}

const denied = (reply) => reply?.hookSpecificOutput.permissionDecision === "deny";

describe("isEnvFile", () => {
  it.each([".env", "frontend/.env", "/Users/someone/projects/accountable/.env", "C:\\work\\accountable\\.env", ".ENV"])(
    "knows %s is a .env file",
    (file) => expect(isEnvFile(file)).toBe(true),
  );

  it.each([".env.example", ".envrc", "frontend/src/env.ts", ".venv/bin/python", "my.env"])("knows %s isn't", (file) =>
    expect(isEnvFile(file)).toBe(false),
  );
});

describe("envGuardReply", () => {
  it.each(["Edit", "MultiEdit", "Write"])("stops %s from changing .env", (tool) => {
    expect(denied(envGuardReply({ tool_name: tool, tool_input: { file_path: "/repo/.env" } }))).toBe(true);
  });

  it("lets other files be edited", () => {
    expect(envGuardReply({ tool_name: "Write", tool_input: { file_path: "/repo/.env.example" } })).toBeNull();
    expect(envGuardReply({ tool_name: "Edit", tool_input: { file_path: "/repo/frontend/src/App.tsx" } })).toBeNull();
  });

  it.each([
    "echo KEY=1 >> .env",
    "cp .env.example .env",
    `sed -i '' 's/a/b/' "$CLAUDE_PROJECT_DIR/.env"`,
    "rm -f backend/../.ENV",
  ])("stops the command %s", (command) => {
    expect(denied(envGuardReply({ tool_name: "Bash", tool_input: { command } }))).toBe(true);
  });

  it("stops a PowerShell command too", () => {
    expect(
      denied(envGuardReply({ tool_name: "PowerShell", tool_input: { command: "Set-Content .env 'KEY=1'" } })),
    ).toBe(true);
  });

  it.each(["cat .env.example", "ls .venv/bin", "npm run check:quick", "git status"])(
    "lets the command %s run",
    (command) => expect(envGuardReply({ tool_name: "Bash", tool_input: { command } })).toBeNull(),
  );

  it("answers Claude Code through the hook script", STARTS_PROCESSES, () => {
    const blocked = hook("agent-guard-env.mjs", { tool_name: "Write", tool_input: { file_path: "/repo/.env" } });
    expect(blocked.code).toBe(0);
    expect(blocked.reply.hookSpecificOutput).toMatchObject({ hookEventName: "PreToolUse", permissionDecision: "deny" });

    expect(hook("agent-guard-env.mjs", { tool_name: "Write", tool_input: { file_path: "/repo/notes.txt" } })).toEqual({
      code: 0,
      reply: null,
    });
  });
});

describe("runsBarePython", () => {
  it.each([
    "cd /repo/backend/accountable && python3 - <<'EOF'\nprint(1)\nEOF",
    "python3 - <<'EOF' 2>/dev/null || true\nprint(1)\nEOF",
    "pip install requests",
    "python -m pytest",
    "FOO=1 python3 x.py",
    "ls; python3.12 --version",
    "(python3 x.py)",
    "git status | python3 -c 'import sys'",
  ])("stops %j", (command) => expect(runsBarePython(command)).toBe(true));

  it.each([
    "uv run python - <<'EOF'\nprint(1)\nEOF",
    "uv run --no-sync python -I script.py",
    "uv run --project ../.. python - <<'EOF'\nimport json\nEOF",
    "uv add requests",
    "grep -rn python docs",
    'echo "run python3 here"',
    "grep -E 'a|python' docs",
    'git log --grep "fix it; python3 now"',
    "cat > notes.md <<'EOF'\npython3 x.py\npip install y\nEOF",
    ".venv/bin/python --version",
    "ls .venv/lib/python3.12",
    "npm run check",
  ])("lets %j run", (command) => expect(runsBarePython(command)).toBe(false));
});

describe("uvGuardReply", () => {
  it("stops a bare python, and says to use uv", () => {
    const reply = uvGuardReply({ tool_name: "Bash", tool_input: { command: "python3 -c 'print(1)'" } });

    expect(denied(reply)).toBe(true);
    expect(reply.hookSpecificOutput.permissionDecisionReason).toContain("uv run");
  });

  it("leaves the file tools alone", () => {
    expect(uvGuardReply({ tool_name: "Write", tool_input: { file_path: "a.py", content: "python3 x" } })).toBeNull();
  });

  it("answers Claude Code through the hook script", STARTS_PROCESSES, () => {
    const blocked = hook("agent-guard-uv.mjs", { tool_name: "Bash", tool_input: { command: "pip install requests" } });
    expect(blocked.code).toBe(0);
    expect(blocked.reply.hookSpecificOutput).toMatchObject({ hookEventName: "PreToolUse", permissionDecision: "deny" });

    expect(hook("agent-guard-uv.mjs", { tool_name: "Bash", tool_input: { command: "uv run pytest" } })).toEqual({
      code: 0,
      reply: null,
    });
  });
});

describe("readsOnly", () => {
  it.each([
    "git diff --stat --merge-base main",
    "git log --oneline main..HEAD",
    "git show HEAD~1 -- frontend/src/App.tsx",
    'git log --format="%h %an %s" -5',
    "git --no-pager diff --stat",
    "git -C frontend status --short",
    "git branch --show-current",
    "git grep -n useToday -- frontend/src",
    "git ls-files --others --exclude-standard",
    'grep -rn "Won|Lost" docs | head -20',
    "grep -n 'a > b' scripts/checks.mjs",
    "cd /repo && git diff --stat 2>/dev/null | wc -l",
    "git diff main 2>&1 | tail -40",
    "rg -n TODO backend; ls -la docs",
    "git log --format=%an | sort | head",
    "cat docs/REVIEW.md",
    "sed -n 40,100p backend/accountable/api.py",
    "sed -n '1,$p' docs/spec.md",
    "sed -n 12p docs/STATUS.md; grep -n products docs/spec.md",
    "git diff --merge-base main -- docs/STATUS.md | sed -n 1,80p",
  ])("lets %s run", (command) => expect(readsOnly(command)).toBe(true));

  it.each([
    "git checkout main",
    "git commit -m 'Review fixes'",
    "git stash",
    "git branch old-work",
    "git branch -D old-work",
    "git -c core.pager=less log",
    "git diff --output=changes.diff",
    'git diff "--output=changes.diff"',
    "git diff > changes.diff",
    "git log >> notes.txt",
    "cat docs/spec.md | tee copy.md",
    "rm -rf node_modules",
    "npm test",
    "sed -i '' 's/a/b/' docs/spec.md",
    "sed -n -i 1p docs/spec.md",
    "sed -n 1,5p -i docs/spec.md",
    "sed -n '1,5w copy.md' docs/spec.md",
    "sed -n 1e docs/spec.md",
    "sed -n 's/a/b/p' docs/spec.md",
    "sed -n",
    "git diff $(git merge-base main HEAD)",
    'echo "$(rm notes.txt)"',
    "git log `whoami`",
    'grep "`rm notes.txt`" docs',
    "(cd docs && rm spec.md)",
    "git status && touch notes.txt",
    "rg --pre ./convert.sh pattern",
    "sort -o sorted.txt names.txt",
    "PAGER=less git log",
    'grep "unclosed',
  ])("stops %s", (command) => expect(readsOnly(command)).toBe(false));
});

describe("readOnlyGuardReply", () => {
  it("stops a command that writes, and says what the reviewer can run instead", () => {
    const reply = readOnlyGuardReply({ tool_name: "Bash", tool_input: { command: "git checkout main" } });

    expect(denied(reply)).toBe(true);
    expect(reply.hookSpecificOutput.permissionDecisionReason).toContain("only commands that read");
  });

  it("lets a command that reads go ahead", () => {
    expect(readOnlyGuardReply({ tool_name: "Bash", tool_input: { command: "git diff main" } })).toBeNull();
  });

  it("answers Claude Code through the hook script", STARTS_PROCESSES, () => {
    const blocked = hook("agent-guard-read-only.mjs", { tool_name: "Bash", tool_input: { command: "git stash" } });
    expect(blocked.code).toBe(0);
    expect(blocked.reply.hookSpecificOutput).toMatchObject({ hookEventName: "PreToolUse", permissionDecision: "deny" });

    expect(hook("agent-guard-read-only.mjs", { tool_name: "Bash", tool_input: { command: "git log -3" } })).toEqual({
      code: 0,
      reply: null,
    });
  });
});

describe("playwrightFolderGuardReply", () => {
  const screenshot = (filename) => ({
    tool_name: "mcp__playwright__browser_take_screenshot",
    tool_input: { filename, scale: "css" },
  });

  it.each([
    ".playwright-mcp/dashboard-light-1440.png",
    "./.playwright-mcp/pipeline-dark-1440.png",
    ".playwright-mcp\\deals.png",
  ])("lets a file be saved at %s", (filename) => {
    expect(isInPlaywrightFolder(filename)).toBe(true);
    expect(playwrightFolderGuardReply(screenshot(filename))).toBeNull();
  });

  it.each([
    "dashboard.png",
    "docs/dashboard.png",
    ".playwright-mcp/../dashboard.png",
    "/tmp/dashboard.png",
    ".playwright-mcp-old/dashboard.png",
  ])("stops a file being saved at %s", (filename) => {
    expect(denied(playwrightFolderGuardReply(screenshot(filename)))).toBe(true);
  });

  it("lets a tool that saves no file go ahead", () => {
    const navigate = { tool_name: "mcp__playwright__browser_navigate", tool_input: { url: "http://localhost:5173" } };
    expect(playwrightFolderGuardReply(navigate)).toBeNull();
    expect(playwrightFolderGuardReply({ tool_name: "mcp__playwright__browser_take_screenshot" })).toBeNull();
  });

  it("answers Claude Code through the hook script", STARTS_PROCESSES, () => {
    const blocked = hook("agent-guard-playwright-folder.mjs", screenshot("dashboard.png"));
    expect(blocked.code).toBe(0);
    expect(blocked.reply.hookSpecificOutput).toMatchObject({ hookEventName: "PreToolUse", permissionDecision: "deny" });

    expect(hook("agent-guard-playwright-folder.mjs", screenshot(".playwright-mcp/dashboard.png"))).toEqual({
      code: 0,
      reply: null,
    });

    // The script reads the tools from ui-check's own file, which leaves this one out.
    const scripted = {
      tool_name: "mcp__playwright__browser_run_code_unsafe",
      tool_input: { code: "page => page.title()" },
    };
    expect(denied(hook("agent-guard-playwright-folder.mjs", scripted).reply)).toBe(true);
  });
});

describe("toolsListedIn", () => {
  it("reads the tools a subagent's file lists", () => {
    const file =
      "---\nname: ui-check\ntools: Read, Grep, mcp__playwright__browser_click, mcp__playwright__browser_close\nmodel: sonnet\n---\n\nYou check.";
    expect(toolsListedIn(file)).toEqual([
      "Read",
      "Grep",
      "mcp__playwright__browser_click",
      "mcp__playwright__browser_close",
    ]);
  });

  it("finds the looking tools in ui-check's own file, and none that types or runs code", () => {
    const listed = toolsListedIn(readFileSync(path.join(HERE, "../.claude/agents/ui-check.md"), "utf8"));
    expect(listed).toContain("mcp__playwright__browser_take_screenshot");
    expect(listed).toContain("mcp__playwright__browser_close");
    expect(listed.filter((tool) => /run_code|type|fill_form|select_option|drag|upload/.test(tool))).toEqual([]);
  });
});

describe("uiCheckToolReply", () => {
  const LISTED = ["Read", "mcp__playwright__browser_click", "mcp__playwright__browser_evaluate"];
  const browser = (name) => ({ tool_name: `mcp__playwright__browser_${name}`, tool_input: {} });

  it.each(["click", "evaluate"])("lets ui-check use browser_%s, which its file lists", (name) => {
    expect(uiCheckToolReply(browser(name), LISTED)).toBeNull();
  });

  it.each(["run_code_unsafe", "type", "fill_form", "select_option", "drag"])(
    "stops browser_%s, which its file leaves out",
    (name) => {
      expect(denied(uiCheckToolReply(browser(name), LISTED))).toBe(true);
    },
  );

  it("names the tool it stopped, and what does the same by looking", () => {
    const reason = uiCheckToolReply(browser("run_code_unsafe"), LISTED).hookSpecificOutput.permissionDecisionReason;
    expect(reason).toContain("browser_run_code_unsafe");
    expect(reason).toContain("browser_click");
  });
});

describe("stopHookReply", () => {
  it("lets the agent stop when the checks pass", () => {
    expect(stopHookReply({ stop_hook_active: false }, () => ({ passed: true, output: "All passed" }))).toBeNull();
  });

  it("sends a failure back to the agent, without the color codes", () => {
    const reply = stopHookReply({ stop_hook_active: false }, () => ({
      passed: false,
      output: "\u001b[31mESLint\u001b[39m\n  2:9  error  'unused' is assigned a value but never used\n",
    }));

    expect(reply.decision).toBe("block");
    expect(reply.reason).toContain("npm run check:quick failed");
    expect(reply.reason).toContain("ESLint\n  2:9  error  'unused' is assigned a value but never used");
  });

  it("says where the whole output is when it had to cut some of it", () => {
    const output = `FAIL first\n${"a passing test\n".repeat(1000)}AssertionError: expected 1 to be 2\n${"another\n".repeat(1000)}`;
    const { reason } = stopHookReply({ stop_hook_active: false }, () => ({
      passed: false,
      output,
      savedAt: "node_modules/.accountable-stop-check.log",
    }));

    expect(reason).not.toContain("AssertionError");
    expect(reason).toContain("[Some output was cut here. All of it is in node_modules/.accountable-stop-check.log.]");
  });

  it("doesn't run the check again when one has passed on the files as they stand, or is going", () => {
    const runCheck = vi.fn(() => ({ passed: false, output: "Would fail" }));

    expect(stopHookReply({ stop_hook_active: false }, runCheck, () => true)).toBeNull();
    expect(runCheck).not.toHaveBeenCalled();
  });

  it("runs the check when the files have changed since the last pass", () => {
    const runCheck = vi.fn(() => ({ passed: false, output: "ESLint FAILED" }));

    expect(stopHookReply({ stop_hook_active: false }, runCheck, () => false).decision).toBe("block");
    expect(runCheck).toHaveBeenCalledOnce();
  });

  it("blocks only once, so the agent can always stop in the end", () => {
    const runCheck = vi.fn(() => ({ passed: false, output: "Still failing" }));

    expect(stopHookReply({ stop_hook_active: true }, runCheck)).toBeNull();
    expect(runCheck).not.toHaveBeenCalled();
  });

  it("lets the agent stop straight away through the hook script, once it has been sent back", STARTS_PROCESSES, () => {
    expect(hook("agent-check-on-stop.mjs", { hook_event_name: "Stop", stop_hook_active: true })).toEqual({
      code: 0,
      reply: null,
    });
  });
});

describe("shorten", () => {
  it("leaves short output alone", () => {
    expect(shorten("Summary\n  ESLint  FAILED", 100)).toBe("Summary\n  ESLint  FAILED");
  });

  it("cuts whole lines from the middle, keeping the first problems and the summary", () => {
    const lines = Array.from({ length: 2000 }, (_, i) => `line ${i}`);
    const output = ["first problem", ...lines, "Summary: ESLint FAILED"].join("\n");

    const short = shorten(output, 8000);

    expect(short.length).toBeLessThanOrEqual(8000);
    expect(short.startsWith("first problem\n")).toBe(true);
    expect(short.endsWith("\nSummary: ESLint FAILED")).toBe(true);
    expect(short).toContain("Run npm run check:quick to see all of it.");
    expect(short.split("\n").every((line) => /^(line \d+|first problem|Summary.*|\[Some output.*|)$/.test(line))).toBe(
      true,
    );
  });
});
