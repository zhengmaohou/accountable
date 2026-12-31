// The ui-check subagent's PreToolUse hook: keeps it to the browser tools its file lists, and
// keeps every file a Playwright tool saves in .playwright-mcp/, which git ignores.
// See .claude/agents/ui-check.md.

import { readFileSync } from "node:fs";
import path from "node:path";

import { playwrightFolderGuardReply, toolsListedIn, uiCheckToolReply } from "./agent-hooks.mjs";

const call = JSON.parse(readFileSync(0, "utf8"));
const listed = toolsListedIn(readFileSync(path.join(import.meta.dirname, "../.claude/agents/ui-check.md"), "utf8"));
const reply = uiCheckToolReply(call, listed) ?? playwrightFolderGuardReply(call);
if (reply) console.log(JSON.stringify(reply));
