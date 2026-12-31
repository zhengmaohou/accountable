// Remembers which files a check last passed on, and which one is being checked now, so the
// Stop hook doesn't check the same files again or twice at once. npm run check and
// npm run check:quick note both.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { ROOT, runSync } from "./setup.mjs";

// Beside the packages, which git ignores, and each worktree has its own.
const NOTE = path.join(ROOT, "node_modules", ".accountable-checked");
const CHECKING_NOTE = path.join(ROOT, "node_modules", ".accountable-checking");

// Longer than a check takes once it has its turn. One still going after this has probably hung.
const LONGEST_CHECK_MS = 60 * 60_000;

const sha256 = (contents) => createHash("sha256").update(contents).digest("hex");

/**
 * One value for a set of files as they are on one day: each file's name with its contents,
 * or null for one that's listed but gone. The day counts because tests go by today's date.
 */
export function fingerprint(files, day) {
  const named = files.map(([name, contents]) => [name, contents === null ? null : sha256(contents)]);
  named.sort(([one], [other]) => (one < other ? -1 : one > other ? 1 : 0));
  return sha256(JSON.stringify([day.toDateString(), named]));
}

function contentsOf(file) {
  try {
    return readFileSync(file);
  } catch {
    return null;
  }
}

/**
 * The fingerprint of every file git tracks or would, as each is on disk now, committed or not.
 * Null if git can't list them, so nothing is taken as checked.
 */
export function filesAsTheyStand(day = new Date()) {
  const listed = runSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    maxBuffer: 64 * 2 ** 20,
  });
  if (listed.status !== 0) return null;
  const names = [...new Set(listed.stdout.split("\0").filter(Boolean))];
  return fingerprint(
    names.map((name) => [name, contentsOf(path.join(ROOT, name))]),
    day,
  );
}

export function notePass(checked, note = NOTE) {
  mkdirSync(path.dirname(note), { recursive: true });
  writeFileSync(note, checked);
}

/** The fingerprint the last passing check noted, or null if none has. */
export function lastPass(note = NOTE) {
  const noted = contentsOf(note);
  return noted === null ? null : noted.toString();
}

function isRunning(pid) {
  try {
    process.kill(pid, 0); // Signal 0 only asks whether the process is there.
    return true;
  } catch {
    return false;
  }
}

function readChecking(note) {
  try {
    return JSON.parse(readFileSync(note, "utf8"));
  } catch {
    return null;
  }
}

/**
 * Notes that this process is checking these files, or null while it waits for a turn to begin,
 * and which of the coding agent's sessions started it, if one did.
 */
export function noteChecking(
  checked,
  {
    note = CHECKING_NOTE,
    now = new Date(),
    pid = process.pid,
    session = process.env.CLAUDE_CODE_SESSION_ID ?? null,
  } = {},
) {
  mkdirSync(path.dirname(note), { recursive: true });
  writeFileSync(note, JSON.stringify({ checked, pid, session, since: now.getTime() }));
}

/** Takes this process's note away, and leaves one that another check has written since. */
export function clearChecking({ note = CHECKING_NOTE, pid = process.pid } = {}) {
  if (readChecking(note)?.pid === pid) rmSync(note, { force: true });
}

/**
 * Whether a check that this session started, and that's still going, covers these files. One
 * waiting for a turn covers them whatever they are. Nobody tells the agent how a check that
 * the person or another session started has ended, so that one covers nothing.
 */
export function isBeingChecked(files, { session, note = CHECKING_NOTE, now = new Date() }) {
  const going = readChecking(note);
  if (!going || !session || going.session !== session) return false;
  if (now.getTime() - going.since > LONGEST_CHECK_MS || !isRunning(going.pid)) return false;
  return going.checked === null || going.checked === files;
}
