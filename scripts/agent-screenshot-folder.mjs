// The ui-check subagent's PreToolUse hook: stops its browser tools saving a file anywhere
// but .playwright-mcp/. See .claude/agents/ui-check.md.

import { readFileSync } from "node:fs";

import { screenshotFolderReply } from "./agent-hooks.mjs";
import { ROOT } from "./setup.mjs";

const reply = screenshotFolderReply(JSON.parse(readFileSync(0, "utf8")), ROOT);
if (reply) console.log(JSON.stringify(reply));
