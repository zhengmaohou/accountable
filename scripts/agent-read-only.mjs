// The reviewer subagent's PreToolUse hook: stops any command that doesn't only read.
// See .claude/agents/reviewer.md.

import { readFileSync } from "node:fs";

import { readOnlyReply } from "./agent-hooks.mjs";

const reply = readOnlyReply(JSON.parse(readFileSync(0, "utf8")));
if (reply) console.log(JSON.stringify(reply));
