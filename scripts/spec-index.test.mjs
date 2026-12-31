import path from "node:path";

import { describe, expect, it } from "vitest";

import { indexProblems, readSpec } from "./spec-index.mjs";

const row = (file, ranges) => `| [${file}](specs/${file}) | What it covers | ${ranges} |`;
const requirements = (...ids) => ids.map((id) => `- **${id}.** Something the app does.`).join("\n");

describe("the index of area files in docs/spec.md", () => {
  it("says what each area file holds, as the spec stands", () => {
    const { spec, files } = readSpec(path.join(import.meta.dirname, ".."));
    expect(Object.keys(files).length).toBeGreaterThan(10);
    expect(indexProblems(spec, files)).toEqual([]);
  });

  it("is right when each range is the file's own", () => {
    const spec = [row("running.md", "M1 to M2, C1 to C3"), "| [testing.md](specs/testing.md) | How it's tested |"].join(
      "\n",
    );
    const files = { "running.md": requirements("M1", "M2", "C1", "C2", "C3"), "testing.md": "No requirements here." };
    expect(indexProblems(spec, files)).toEqual([]);
  });

  it("is wrong once a file has a requirement past its range", () => {
    const files = { "running.md": requirements("M1", "M2", "M3") };
    expect(indexProblems(row("running.md", "M1 to M2"), files)).toEqual([
      "docs/spec.md's index says running.md holds M1 to M2, and it holds M1 to M3.",
    ]);
  });

  it("is wrong about a kind of requirement it leaves out, or names with none in the file", () => {
    const files = { "running.md": requirements("M1", "C1") };
    expect(indexProblems(row("running.md", "M1 to M1, W1 to W2"), files)).toEqual([
      "docs/spec.md's index says running.md holds W1 to W2, and it holds no W.",
      "docs/spec.md's index says running.md holds no C, and it holds C1 to C1.",
    ]);
  });

  it("has to list every area file, and only files that are there", () => {
    const files = { "running.md": requirements("M1"), "quotes.md": requirements("QT1") };
    const spec = [row("running.md", "M1 to M1"), row("gone.md", "G1 to G2")].join("\n");
    expect(indexProblems(spec, files)).toEqual([
      "docs/spec.md's index lists gone.md, which isn't in docs/specs/.",
      "quotes.md isn't in docs/spec.md's index.",
    ]);
  });

  it("finds an id used for two requirements, as two branches can each take the next one", () => {
    const files = { "running.md": requirements("M1", "M2", "M2"), "deploy.md": requirements("W1", "Q1") };
    const spec = [row("running.md", "M1 to M2"), row("deploy.md", "W1 to W1, Q1 to Q1"), requirements("Q1")].join("\n");
    expect(indexProblems(spec, files)).toEqual([
      "M2 is the id of 2 requirements, in running.md.",
      "Q1 is the id of 2 requirements, in deploy.md and spec.md.",
    ]);
  });
});
