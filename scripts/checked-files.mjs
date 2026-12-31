// Remembers which files a check last passed on, so the Stop hook doesn't check the same
// files again. npm run check and npm run check:quick note it when they pass.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { ROOT, runSync } from "./setup.mjs";

// Beside the packages, which git ignores, and each worktree has its own.
const NOTE = path.join(ROOT, "node_modules", ".accountable-checked");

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
