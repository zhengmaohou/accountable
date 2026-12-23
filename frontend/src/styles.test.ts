import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { STAGE_COLORS } from "./crm/charts/stageColors";

const STYLES = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "styles.css"), "utf8");

function tokensIn(start: string) {
  const from = STYLES.indexOf(start);
  if (from < 0) throw new Error(`styles.css has no ${start}`);
  const block = STYLES.slice(from, STYLES.indexOf("}", from));
  return Object.fromEntries(
    [...block.matchAll(/--color-([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value]),
  );
}

const light: Record<string, string> = { white: "#ffffff", ...tokensIn("@theme {") };
const MODES = { light, dark: { ...light, ...tokensIn('[data-theme="dark"] {') } };

function luminance(color: string) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error(`"${color}" isn't a plain color`);
  const [red, green, blue] = [1, 3, 5]
    .map((at) => parseInt(color.slice(at, at + 2), 16) / 255)
    .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(text: string, background: string) {
  const [darker, lighter] = [luminance(text), luminance(background)].sort((a, b) => a - b);
  return (lighter + 0.05) / (darker + 0.05);
}

const TEXT_AND_BACKGROUND = [
  ...["ink", "muted"].flatMap((text) => ["panel", "page", "raised", "late-tint"].map((behind) => [text, behind])),
  ...["sea-green-text", "marigold-text"].flatMap((text) => ["panel", "page"].map((behind) => [text, behind])),
  ...["sea-green", "marigold", "coral"].map((fill) => ["on-fill", fill]),
  ["on-won", "ink"],
  ["white", "chip-info"],
  ["white", "chip-alert"],
  ["alert-text", "panel"], // Errors beside a field, which are always in a dialog.
];

describe.each(Object.entries(MODES))("text in %s mode", (_mode, colors) => {
  it.each(TEXT_AND_BACKGROUND)("%s on %s can be read easily", (text, behind) => {
    expect(contrast(colors[text], colors[behind])).toBeGreaterThanOrEqual(4.5);
  });

  // The spec allows white on Cerulean and Raspberry to fall short on larger fills.
  it.each(["new", "qualified", "proposal", "won"] as const)("%s can be read on its stage color", (stage) => {
    const token = (value: string) => colors[/^var\(--color-([\w-]+)\)$/.exec(value)![1]];
    const { fill, ink } = STAGE_COLORS[stage];
    expect(contrast(token(ink), token(fill))).toBeGreaterThanOrEqual(4.5);
  });
});

it("keeps the exact Cerulean and Raspberry in both modes", () => {
  for (const colors of Object.values(MODES)) {
    expect([colors.cerulean, colors.raspberry]).toEqual(["#118ab2", "#ef476f"]);
  }
});
