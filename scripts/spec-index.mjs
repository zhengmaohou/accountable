// Finds where the index of area files in docs/spec.md has fallen behind the files in
// docs/specs/: a file it doesn't list, a range of requirement ids that isn't the file's own
// any more, or an id that two requirements share. scripts/spec-index.test.mjs runs it on the
// spec as it stands, so the checks fail until the index is put right.

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

// A row of the index: | [quotes.md](specs/quotes.md) | What it covers | QT1 to QT33 |
const ROW = /^\| \[([\w-]+\.md)\]\(specs\/[\w-]+\.md\) \|(.*)$/;
const RANGE = /\b([A-Z]+)(\d+) to \1(\d+)\b/g;
// A requirement where it's set down: - **QT15.** Save quote saves the form...
const REQUIREMENT = /^- \*\*([A-Z]+)(\d+)\.\*\*/gm;

/** The spec's own text, and every area file's by its name, such as quotes.md. */
export function readSpec(root) {
  const folder = path.join(root, "docs", "specs");
  const names = readdirSync(folder).filter((name) => name.endsWith(".md"));
  return {
    spec: readFileSync(path.join(root, "docs", "spec.md"), "utf8"),
    files: Object.fromEntries(names.map((name) => [name, readFileSync(path.join(folder, name), "utf8")])),
  };
}

function requirementsIn(text) {
  return [...text.matchAll(REQUIREMENT)].map(([, letters, number]) => ({ letters, number: Number(number) }));
}

/** Each kind of requirement in the text, by its letters, with its lowest and highest number. */
function rangesIn(text) {
  const ranges = {};
  for (const { letters, number } of requirementsIn(text)) {
    const [from, to] = ranges[letters] ?? [number, number];
    ranges[letters] = [Math.min(from, number), Math.max(to, number)];
  }
  return ranges;
}

/** What the index says each file holds. A file in the table with no requirements column has none said. */
function indexed(spec) {
  const said = new Map();
  for (const line of spec.split("\n")) {
    const row = ROW.exec(line);
    if (!row) continue;
    const [, requirements] = row[2]
      .split("|")
      .map((cell) => cell.trim())
      .filter(Boolean);
    const ranges = [...(requirements ?? "").matchAll(RANGE)].map(([, letters, from, to]) => [
      letters,
      [Number(from), Number(to)],
    ]);
    said.set(row[1], requirements === undefined ? null : Object.fromEntries(ranges));
  }
  return said;
}

function spoken(letters, range) {
  return range ? `${letters}${range[0]} to ${letters}${range[1]}` : `no ${letters}`;
}

function wrongRanges(name, said, held) {
  const wrong = [];
  for (const letters of new Set([...Object.keys(said), ...Object.keys(held)])) {
    const says = spoken(letters, said[letters]);
    const holds = spoken(letters, held[letters]);
    if (says !== holds) wrong.push(`docs/spec.md's index says ${name} holds ${says}, and it holds ${holds}.`);
  }
  return wrong;
}

function sharedIds(spec, files) {
  const places = new Map();
  for (const [name, text] of [...Object.entries(files), ["spec.md", spec]]) {
    for (const { letters, number } of requirementsIn(text)) {
      const id = `${letters}${number}`;
      places.set(id, [...(places.get(id) ?? []), name]);
    }
  }
  return [...places]
    .filter(([, names]) => names.length > 1)
    .map(([id, names]) => `${id} is the id of ${names.length} requirements, in ${[...new Set(names)].join(" and ")}.`);
}

/** What the index gets wrong, a sentence each, and none when it's right. files is each area file's text by its name. */
export function indexProblems(spec, files) {
  const said = indexed(spec);
  const problems = [];
  for (const name of said.keys()) {
    if (!(name in files)) problems.push(`docs/spec.md's index lists ${name}, which isn't in docs/specs/.`);
  }
  for (const [name, text] of Object.entries(files)) {
    if (!said.has(name)) problems.push(`${name} isn't in docs/spec.md's index.`);
    else if (said.get(name)) problems.push(...wrongRanges(name, said.get(name), rangesIn(text)));
  }
  return [...problems, ...sharedIds(spec, files)];
}
