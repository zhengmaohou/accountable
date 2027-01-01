import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { clearChecking, fingerprint, isBeingChecked, lastPass, noteChecking, notePass } from "./checked-files.mjs";

const DAY = new Date(2026, 11, 30, 9, 0);
const RULES = ["AGENTS.md", "Run the checks"];
const SCRIPT = ["scripts/check.mjs", "await runChecks()"];

describe("fingerprint", () => {
  it("is the same for the same files on the same day, in whatever order they're listed", () => {
    const later = new Date(2026, 11, 30, 23, 59);
    expect(fingerprint([RULES, SCRIPT], DAY)).toBe(fingerprint([SCRIPT, RULES], later));
  });

  it.each([
    ["a file's contents change", [["AGENTS.md", "Run the checks twice"], SCRIPT]],
    ["a file is added", [RULES, SCRIPT, ["notes.md", ""]]],
    ["a file is taken away", [RULES]],
    ["a file is listed but gone from the folder", [["AGENTS.md", null], SCRIPT]],
    ["a file is renamed", [["AGENT.md", "Run the checks"], SCRIPT]],
  ])("changes when %s", (_, files) => {
    expect(fingerprint(files, DAY)).not.toBe(fingerprint([RULES, SCRIPT], DAY));
  });

  it("changes with the day, because tests go by today's date", () => {
    expect(fingerprint([RULES, SCRIPT], new Date(2026, 11, 31, 0, 1))).not.toBe(fingerprint([RULES, SCRIPT], DAY));
  });

  it("tells where a file's name ends and its contents begin", () => {
    expect(fingerprint([["a", "bc"]], DAY)).not.toBe(fingerprint([["ab", "c"]], DAY));
  });

  it("takes a file's bytes as well as text", () => {
    expect(fingerprint([["logo.png", Buffer.from([1, 2, 3])]], DAY)).not.toBe(
      fingerprint([["logo.png", Buffer.from([1, 2, 4])]], DAY),
    );
  });
});

describe("the note of the last pass", () => {
  const folder = mkdtempSync(path.join(tmpdir(), "accountable-checked-"));
  const note = path.join(folder, "kept", "checked");

  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it("has nothing before the first pass, then keeps the last one", () => {
    expect(lastPass(note)).toBeNull();

    notePass("first", note);
    notePass("second", note);

    expect(lastPass(note)).toBe("second");
  });
});

describe("the note of the check that's going", () => {
  const folder = mkdtempSync(path.join(tmpdir(), "accountable-checking-"));
  const note = path.join(folder, "kept", "checking");
  const MINE = "this session";
  const NOW = new Date(2026, 11, 31, 14, 0);
  const minutesLater = (minutes) => new Date(NOW.getTime() + minutes * 60_000);

  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it("covers the files the check began on, and no others", () => {
    noteChecking("these files", { note, session: MINE, now: NOW });

    expect(isBeingChecked("these files", { note, session: MINE, now: minutesLater(5) })).toBe(true);
    expect(isBeingChecked("changed since", { note, session: MINE, now: minutesLater(5) })).toBe(false);
  });

  it("covers whatever the files are while the check waits for a turn, because it reads them when it begins", () => {
    noteChecking(null, { note, session: MINE, now: NOW });

    expect(isBeingChecked("any files", { note, session: MINE, now: minutesLater(5) })).toBe(true);
  });

  it("covers nothing before a check starts, or once it has ended", () => {
    expect(isBeingChecked("these files", { note, session: MINE, now: NOW })).toBe(false);

    noteChecking("these files", { note, session: MINE, now: NOW });
    clearChecking({ note });

    expect(isBeingChecked("these files", { note, session: MINE, now: NOW })).toBe(false);
  });

  it("covers nothing once the check's process has gone, such as when it was stopped part way", () => {
    const gone = spawnSync(process.execPath, ["--version"]).pid;
    noteChecking("these files", { note, session: MINE, now: NOW, pid: gone });

    expect(isBeingChecked("these files", { note, session: MINE, now: minutesLater(1) })).toBe(false);
  });

  it.each([
    ["the person started in their own terminal", null],
    ["another session started", "another session"],
  ])("covers nothing for a check %s, because the agent wouldn't hear that it failed", (_, session) => {
    noteChecking("these files", { note, now: NOW, session });

    expect(isBeingChecked("these files", { note, now: NOW, session: MINE })).toBe(false);
    expect(isBeingChecked("these files", { note, now: NOW, session: undefined })).toBe(false);
  });

  it("covers nothing after an hour, when the check has probably hung", () => {
    noteChecking("these files", { note, session: MINE, now: NOW });

    expect(isBeingChecked("these files", { note, session: MINE, now: minutesLater(59) })).toBe(true);
    expect(isBeingChecked("these files", { note, session: MINE, now: minutesLater(61) })).toBe(false);
  });

  it("is left alone by a check that didn't write it", () => {
    noteChecking("these files", { note, session: MINE, now: NOW });
    clearChecking({ note, pid: process.pid + 1 });

    expect(existsSync(note)).toBe(true);
  });
});
