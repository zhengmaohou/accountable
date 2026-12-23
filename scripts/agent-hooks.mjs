// What the coding agent's hooks in .claude/settings.json and .claude/agents/ decide, kept
// apart from reading the agent's message and answering it, so that it can be tested.

import path from "node:path";
import { stripVTControlCharacters } from "node:util";

import { ALLOWED_COMMANDS, isReadOnlyCommand } from "./read-only-command.mjs";

// Claude Code saves a hook message over 10,000 characters to a file and shows the
// agent only its start, so the check output sent back stays well under that.
const MOST_OUTPUT_SENT = 8000;
// The end of the output is the summary, which names everything that failed.
const KEPT_FROM_THE_END = 2000;

const FILE_REASON = ".env holds this computer's own keys, so only the user changes it. Ask them to make the change.";
const COMMAND_REASON =
  "This command names .env, which holds this computer's own keys, so only the user changes it. A command can " +
  "change a file in too many ways to tell a read from a write, so any command that names .env is stopped. " +
  "If you need something from it or in it, ask the user.";
const READ_ONLY_REASON =
  `The reviewer only runs commands that read: ${ALLOWED_COMMANDS}. Join them with |, &&, || or ;. ` +
  "Writing to a file, variables, $(...) and unquoted { } ( ) # are stopped too, so put search patterns in single " +
  "quotes. To read or find a file, use Read, Grep or Glob.";
const SCREENSHOT_FOLDER = ".playwright-mcp";
const SCREENSHOT_REASON =
  `ui-check only saves files in ${SCREENSHOT_FOLDER}/, which git ignores. Give a filename that starts with it, ` +
  `such as ${SCREENSHOT_FOLDER}/dashboard-light.png.`;

// .env as a name of its own, not part of a longer one such as .env.example or .venv.
const NAMES_ENV = /(?<![\w.-])\.env(?![\w.-])/i;

/** True for a file called .env in any folder. macOS and Windows ignore case, so .ENV is the same file. */
export function isEnvFile(filePath) {
  return filePath.split(/[\\/]/).pop().toLowerCase() === ".env";
}

function envGuardReason(toolName, toolInput) {
  if (toolName === "Bash" || toolName === "PowerShell") {
    return NAMES_ENV.test(toolInput.command ?? "") ? COMMAND_REASON : null;
  }
  const filePath = toolInput.file_path ?? toolInput.notebook_path;
  return typeof filePath === "string" && isEnvFile(filePath) ? FILE_REASON : null;
}

function denyToolCall(reason) {
  return {
    hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason },
  };
}

/** The .env guard's answer to a tool call: null lets it go ahead. */
export function envGuardReply({ tool_name: toolName, tool_input: toolInput = {} }) {
  const reason = envGuardReason(toolName, toolInput);
  return reason ? denyToolCall(reason) : null;
}

/** The answer to a shell command from the reviewer subagent: null lets it go ahead. */
export function readOnlyReply({ tool_input: toolInput = {} }) {
  return isReadOnlyCommand(toolInput.command ?? "") ? null : denyToolCall(READ_ONLY_REASON);
}

function isInside(folder, file) {
  const relative = path.relative(folder, file);
  return relative !== "" && relative.split(path.sep)[0] !== ".." && !path.isAbsolute(relative);
}

/** The answer to a browser tool call from the ui-check subagent: null lets it go ahead. */
export function screenshotFolderReply({ tool_input: { filename } = {} }, root) {
  if (filename === undefined) return null;
  const allowed =
    typeof filename === "string" && isInside(path.join(root, SCREENSHOT_FOLDER), path.resolve(root, filename));
  return allowed ? null : denyToolCall(SCREENSHOT_REASON);
}

function lastLineBreak(text) {
  const at = text.lastIndexOf("\n");
  return at === -1 ? text.length : at;
}

/** Cuts whole lines from the middle of text longer than most, keeping its start and its end. */
export function shorten(text, most = MOST_OUTPUT_SENT) {
  if (text.length <= most) return text;
  const note = "\n[Some output was cut here. Run npm run check:quick to see all of it.]\n";
  const start = text.slice(0, most - KEPT_FROM_THE_END - note.length);
  const end = text.slice(-KEPT_FROM_THE_END);
  return start.slice(0, lastLineBreak(start)) + note + end.slice(end.indexOf("\n") + 1);
}

function checkFailedReason(output) {
  return [
    "npm run check:quick failed. Fix what it found, then run it again to confirm.",
    "Fix the code, not the rules. If a rule doesn't suit this project, ask the user.",
    "This hook won't stop you a second time, so if something can't be fixed now, say what and why.",
    "",
    shorten(stripVTControlCharacters(output).trim()),
  ].join("\n");
}

/**
 * The Stop hook's answer when the agent finishes a turn: null lets it stop. runCheck
 * returns { passed, output }. The hook blocks once at most, so it can't loop: when the
 * agent is already carrying on because of it, it lets the agent stop without checking.
 */
export function stopHookReply({ stop_hook_active: carryingOnBecauseOfThisHook }, runCheck) {
  if (carryingOnBecauseOfThisHook) return null;
  const { passed, output } = runCheck();
  return passed ? null : { decision: "block", reason: checkFailedReason(output) };
}
