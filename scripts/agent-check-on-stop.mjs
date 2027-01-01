// The coding agent's Stop hook: runs npm run check:quick when the agent finishes a turn,
// and sends any failure back to it to fix, once. It leaves the run out when a check has
// already passed on the files as they stand, or one this session started is still going
// on them: the agent hears how that one ends, and this hook looks again when the turn that
// follows is over. See .claude/settings.json.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";

import { stopHookReply } from "./agent-hooks.mjs";
import { filesAsTheyStand, isBeingChecked, lastPass } from "./checked-files.mjs";
import { ROOT, runSync } from "./setup.mjs";

// The whole output of the last run that failed, because the agent is sent only part of a long one.
const FAILED_OUTPUT = "node_modules/.accountable-stop-check.log";

function runQuickCheck() {
  const check = runSync("npm", ["run", "--silent", "check:quick", "--", "--failures-only"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 2 ** 20,
  });
  const output = [check.stdout, check.stderr, check.error?.message].filter(Boolean).join("\n");
  const passed = check.status === 0;
  if (!passed) writeFileSync(path.join(ROOT, FAILED_OUTPUT), stripVTControlCharacters(output));
  return { passed, output, savedAt: FAILED_OUTPUT };
}

const input = JSON.parse(readFileSync(0, "utf8"));

function alreadyChecked() {
  const now = filesAsTheyStand();
  return now !== null && (now === lastPass() || isBeingChecked(now, { session: input.session_id }));
}

const reply = stopHookReply(input, runQuickCheck, alreadyChecked);
if (reply) console.log(JSON.stringify(reply));
