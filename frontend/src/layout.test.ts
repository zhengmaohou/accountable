import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const SOURCE = path.dirname(fileURLToPath(import.meta.url));

function filesIn(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const file = path.join(folder, name);
    return statSync(file).isDirectory() ? filesIn(file) : [file];
  });
}

function code(folder: string) {
  return filesIn(path.join(SOURCE, folder)).filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file));
}

/** A file's path from src/, with the same slashes on every system. */
function named(file: string) {
  return path.relative(SOURCE, file).split(path.sep).join("/");
}

// Each business area's folder, found by its queries, so a later area is held to the rules too.
const AREAS = readdirSync(SOURCE).filter((name) => existsSync(path.join(SOURCE, name, "queries.ts")));
// The areas the later ones build on. A later area, such as invoices, may import their
// queries, for their types and reads, and the CRM's deals.ts, such as which stages are
// open, and nothing else of theirs. Later areas never import each other, and the first
// ones never import them.
const FIRST_AREAS = ["crm", "products"];
const BUILT_ON: Record<string, string[]> = {
  crm: ["crm/queries.ts", "crm/deals.ts"],
  products: ["products/queries.ts"],
};

function areaOf(file: string) {
  const first = file.split("/")[0];
  return AREAS.includes(first) ? first : undefined;
}

function isLaterArea(file: string) {
  const area = areaOf(file);
  return area !== undefined && !FIRST_AREAS.includes(area);
}

function laterAreaMayImport(target: string) {
  return Object.values(BUILT_ON).some((files) => files.includes(target));
}

/** The file an import names, as a path from src, such as "crm/queries.ts". */
function resolved(file: string, specifier: string) {
  const target = named(path.resolve(path.dirname(path.join(SOURCE, file)), specifier));
  const found = ["", ".ts", ".tsx"].find((ending) => {
    const candidate = path.join(SOURCE, target + ending);
    return existsSync(candidate) && statSync(candidate).isFile();
  });
  return target + (found ?? "");
}

/** Every file in src that a file imports, as paths from src. */
function imported(file: string) {
  const source = readFileSync(path.join(SOURCE, file), "utf8");
  return [...source.matchAll(/from "(\.[^"]*)"/g)].map(([, specifier]) => resolved(file, specifier));
}

/** The app's own code, as paths from src, leaving out the tests' helpers. */
function appCode() {
  return code(".")
    .map(named)
    .filter((file) => !path.basename(file).startsWith("test-"));
}

describe("the layout rules", () => {
  it("hold invoices to building only on the first areas' queries and the CRM's deals", () => {
    const builtOn = appCode()
      .filter((file) => areaOf(file) === "invoices")
      .flatMap(imported)
      .filter((target) => FIRST_AREAS.includes(areaOf(target) ?? ""));
    expect([...new Set(builtOn)].sort()).toEqual(["crm/queries.ts", "products/queries.ts"]);
  });

  // The first areas, whatever later ones there are, so a later area adds itself to no list here.
  it("find every area", () => {
    expect(AREAS).toEqual(expect.arrayContaining(FIRST_AREAS));
  });

  it("read where each import leads", () => {
    expect(imported("App.tsx")).toEqual(expect.arrayContaining(["crm/pages/Deal.tsx", "components/Shell.tsx"]));
  });

  it.each([
    ["crm/queries.ts", true],
    ["crm/deals.ts", true],
    ["products/queries.ts", true],
    ["crm/pages/Deal.tsx", false],
    ["crm/StageChip.tsx", false],
    ["products/ProductForm.tsx", false],
  ])("let a later area import %s: %s", (target, allowed) => {
    expect(laterAreaMayImport(target)).toBe(allowed);
  });

  it.each(FIRST_AREAS)(
    "let only App.tsx and later areas import %s/, so components/, lib/ and the other first area never do",
    (area) => {
      const importing = appCode()
        .filter((file) => areaOf(file) !== area)
        .flatMap((file) => imported(file).map((target) => ({ file, target })))
        .filter(({ target }) => target.startsWith(`${area}/`));
      expect(importing.map(({ file }) => file)).toContain("App.tsx"); // The check is looking in the right place.
      const wrong = importing.filter(
        ({ file, target }) => file !== "App.tsx" && !(isLaterArea(file) && laterAreaMayImport(target)),
      );
      expect(wrong).toEqual([]);
    },
  );

  it.each(FIRST_AREAS)("never let %s/ import another area, later ones included", (area) => {
    const importing = appCode()
      .filter((file) => areaOf(file) === area)
      .flatMap((file) => imported(file).map((target) => ({ file, target })));
    expect(importing.some(({ target }) => target.startsWith(`${area}/`))).toBe(true); // Looking in the right place.
    expect(importing.filter(({ target }) => ![undefined, area].includes(areaOf(target)))).toEqual([]);
  });

  it("never let a later area import another", () => {
    const later = appCode().filter(isLaterArea);
    // Bills, quotes and invoices are all later areas, so the check is looking in the right place and has three to keep apart.
    expect(later).toEqual(
      expect.arrayContaining([
        "bills/queries.ts",
        "quotes/queries.ts",
        "invoices/queries.ts",
        "invoices/pages/Invoice.tsx",
      ]),
    );
    const wrong = later
      .flatMap((file) => imported(file).map((target) => ({ file, target })))
      .filter(({ file, target }) => isLaterArea(target) && areaOf(target) !== areaOf(file));
    expect(wrong).toEqual([]);
  });

  it("let bills/ import only crm/queries.ts of another area's, the company settings included", () => {
    const shared = (target: string) => target.startsWith("components/") || target.startsWith("lib/");
    const others = appCode()
      .filter((file) => file.startsWith("bills/"))
      .flatMap(imported)
      .filter((target) => !target.startsWith("bills/") && !shared(target));
    expect([...new Set(others)]).toEqual(["crm/queries.ts"]);
  });

  it("hold quotes/ to the three files it builds on", () => {
    const fromOtherAreas = appCode()
      .filter((file) => areaOf(file) === "quotes")
      .flatMap(imported)
      .filter((target) => ![undefined, "quotes"].includes(areaOf(target)));
    // All three, so the check is looking in the right place, and nothing more.
    expect([...new Set(fromOtherAreas)].sort()).toEqual(["crm/deals.ts", "crm/queries.ts", "products/queries.ts"]);
  });

  it("let cash-flow/ import no other area, its reply having all it draws", () => {
    const shared = (target: string) => target.startsWith("components/") || target.startsWith("lib/");
    const targets = appCode()
      .filter((file) => file.startsWith("cash-flow/"))
      .flatMap(imported);
    expect(targets.some(shared)).toBe(true); // The check is looking in the right place.
    expect(targets.filter((target) => !target.startsWith("cash-flow/") && !shared(target))).toEqual([]);
  });

  it("let App.tsx hand the quotes' panels to the CRM's pages, which never import them", () => {
    expect(imported("App.tsx")).toEqual(expect.arrayContaining(["quotes/panels.tsx", "quotes/pages/Quote.tsx"]));
  });
});

describe("the company settings", () => {
  it("are named only by App.tsx among the top-level files, components/ and lib/, which every area shares", () => {
    const shared = code(".")
      .map(named)
      .filter((file) => !file.includes("/") || file.startsWith("components/") || file.startsWith("lib/"))
      .filter((file) => !path.basename(file).startsWith("test-"));
    expect(shared).toContain("components/UserMenu.tsx"); // The check is looking in the right place.
    const namingCompany = shared.filter((file) =>
      /from "[^"]*\/company\//.test(readFileSync(path.join(SOURCE, file), "utf8")),
    );
    expect(namingCompany).toEqual(["App.tsx"]);
  });
});

describe("talking to the backend", () => {
  it("only happens in the fetch client, so every reply gets the same error handling", () => {
    const callers = filesIn(SOURCE)
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.endsWith("test-utils.tsx"))
      .filter((file) => /\bfetch\(/.test(readFileSync(file, "utf8")))
      .map(named);
    expect(callers).toEqual(["lib/api.ts"]);
  });
});

describe("files that read data", () => {
  it("never pass a plain date to new Date, which reads it as UTC", () => {
    const allowed = /new Date\((\)|shown\))/; // shown comes from a date and time box, which has no zone either way.
    for (const file of code(".")) {
      for (const line of readFileSync(file, "utf8").split("\n")) {
        if (line.includes("new Date(")) expect(line, file).toMatch(allowed);
      }
    }
  });
});
