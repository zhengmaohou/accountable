// Runs before the coding agent edits a file or runs a command, and refuses if it touches .env.

import { readHookInput, touchesEnv } from "./agent-hooks.mjs";

const BLOCK = 2;

if (touchesEnv(readHookInput())) {
  console.error(
    "Blocked: .env holds secrets, so only the project owner changes it. Ask them to make the change. Shell commands that name the file are blocked too, even ones that only mention it.",
  );
  process.exitCode = BLOCK;
}
