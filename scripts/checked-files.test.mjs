import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { fingerprint, lastPass, notePass } from "./checked-files.mjs";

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
