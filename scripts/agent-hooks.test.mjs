import { describe, expect, it } from "vitest";

import { checkReport, touchesEnv } from "./agent-hooks.mjs";

const edit = (file) => ({ tool_name: "Edit", tool_input: { file_path: file } });
const shell = (command, tool = "Bash") => ({ tool_name: tool, tool_input: { command } });

describe("touchesEnv", () => {
  it.each([".env", "/home/me/app/.env", "C:\\work\\app\\.env", "C:/work/app/.ENV"])("blocks an edit to %s", (file) => {
    expect(touchesEnv(edit(file))).toBe(true);
    expect(touchesEnv({ tool_name: "Write", tool_input: { file_path: file } })).toBe(true);
    expect(touchesEnv({ tool_name: "NotebookEdit", tool_input: { notebook_path: file } })).toBe(true);
  });

  it.each(["/app/.env.example", "/app/src/env.ts", "/app/.envrc", "/app/my.env", "/app/.env/notes.md"])(
    "allows an edit to %s",
    (file) => {
      expect(touchesEnv(edit(file))).toBe(false);
    },
  );

  it.each([
    "echo KEY=1 >> .env",
    "echo KEY=1 >.env",
    "sed -i s/a/b/ ./.env",
    'cp other "C:\\work\\app\\.env"',
    "rm .env; ls",
    "node -e \"fs.writeFileSync('.env', '')\"",
  ])("blocks the shell command %s", (command) => {
    expect(touchesEnv(shell(command))).toBe(true);
    expect(touchesEnv(shell(command, "PowerShell"))).toBe(true);
  });

  it.each(["npm test", "cp .env.example copy", "node -p process.env.PATH", "$env:DEBUG = 1", "cat .envrc"])(
    "allows the shell command %s",
    (command) => {
      expect(touchesEnv(shell(command))).toBe(false);
    },
  );

  it("allows a file that only mentions it", () => {
    const input = { file_path: "/app/notes.md", new_string: "Put keys in .env" };
    expect(touchesEnv({ tool_name: "Edit", tool_input: input })).toBe(false);
  });
});

describe("checkReport", () => {
  it("sends the closing summary and says where the rest is", () => {
    const report = checkReport(
      "Prettier\nlots of detail\n\nSummary\n  Prettier  FAILED\n\nFailed: Prettier.",
      "check.log",
    );
    expect(report).toContain("Failed: Prettier.");
    expect(report).toContain("check.log");
    expect(report).not.toContain("lots of detail");
  });

  it("sends the end of the output when the check stopped before its summary", () => {
    const report = checkReport(`${"x".repeat(10_000)}\nAccountable needs uv`, "check.log");
    expect(report).toContain("Accountable needs uv");
    expect(report.length).toBeLessThan(5_000);
  });
});
