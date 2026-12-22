// Runs every layer npm test and npm run check are made of, in three stages.
//
// 1. The quick layers, side by side.
// 2. The end-to-end tests, on as many workers as this machine can run well.
// 3. The speed tests, alone, because their timings need a quiet machine.
//
// The database path is chosen here, once, because Playwright reads its config again
// in every worker: a path made there would differ between the servers and the resets.

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { availableParallelism, tmpdir, totalmem } from "node:os";
import path from "node:path";

import { ROOT, start } from "./setup.mjs";
import { chooseWorkers } from "./test-plan.mjs";
import { readPlaywright, readPytest, readVitest, summarize } from "./test-report.mjs";

const node = process.execPath;
const nodeModule = (...parts) => path.join(ROOT, "node_modules", ...parts);

// Captured output loses its color unless the runner is told it's still wanted.
const color = process.stdout.isTTY && !process.env.NO_COLOR ? { FORCE_COLOR: "1" } : {};

export const staticChecks = [
  { name: "Prettier", command: node, args: [nodeModule("prettier", "bin", "prettier.cjs"), "--check", "."] },
  { name: "ESLint", command: node, args: [nodeModule("eslint", "bin", "eslint.js"), "--max-warnings", "0", "."] },
  { name: "Ruff format", command: "uv", args: ["run", "--no-sync", "ruff", "format", "--check"] },
  { name: "Ruff check", command: "uv", args: ["run", "--no-sync", "ruff", "check"] },
  { name: "ty", command: "uv", args: ["run", "--no-sync", "ty", "check"] },
  {
    name: "Gitleaks",
    command: "gitleaks",
    args: ["dir", ".", "--redact", "--no-banner", "--verbose"],
    installHelp: "Install gitleaks from https://github.com/gitleaks/gitleaks#installing, then open a new terminal.",
  },
];

function unitLayers(report) {
  const text = (file) => readFileSync(report(file), "utf8");
  return [
    {
      name: "Type check",
      command: node,
      // The root has an older TypeScript, which typescript-eslint still needs.
      args: [path.join(ROOT, "frontend", "node_modules", "typescript", "bin", "tsc"), "--noEmit", "-p", "frontend"],
    },
    {
      name: "Backend",
      command: "uv",
      args: ["run", "--no-sync", "pytest", "-q", "--cov", `--junit-xml=${report("backend.xml")}`],
      env: { COVERAGE_FILE: report("backend.coverage") },
      read: () => readPytest(text("backend.xml")),
    },
    {
      name: "Frontend",
      command: node,
      args: [
        nodeModule("vitest", "vitest.mjs"),
        "run",
        "--root",
        "frontend",
        "--coverage",
        `--coverage.reportsDirectory=${report("frontend-coverage")}`,
        "--reporter=default",
        "--reporter=json",
        `--outputFile.json=${report("frontend.json")}`,
      ],
      read: () => readVitest(text("frontend.json"), ROOT),
    },
  ];
}

function browserLayer(report, name, project, count) {
  const file = report(`${project}.json`);
  return {
    name,
    command: node,
    args: [nodeModule("@playwright", "test", "cli.js"), "test", `--project=${project}`],
    live: true,
    env: {
      ACCOUNTABLE_TEST_WORKERS: String(count),
      ACCOUNTABLE_E2E_REPORT: file,
      // One folder each, because a report replaces whatever is in its folder.
      PLAYWRIGHT_HTML_OUTPUT_DIR: path.join(ROOT, "playwright-report", project),
    },
    read: () => readPlaywright(readFileSync(file, "utf8")),
  };
}

function runCommand(layer, env) {
  return new Promise((resolve) => {
    const child = start(layer.command, layer.args, {
      env: { ...env, ...(layer.live ? {} : color), ...layer.env },
      stdio: layer.live ? "inherit" : ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    child.once("error", (error) => {
      const help = error.code === "ENOENT" ? layer.installHelp : undefined;
      resolve({ code: 1, output: `${output}${help ?? error.message}\n` });
    });
    child.once("close", (code) => resolve({ code, output }));
  });
}

function readResults(layer) {
  try {
    return layer.read?.() ?? null;
  } catch {
    // Nothing written, or something unreadable. Summarize treats both as a failure.
    return null;
  }
}

async function runLayer(layer, env) {
  const began = performance.now();
  const { code, output } = await runCommand(layer, env);
  if (!layer.live) console.log(`\n${layer.name}\n${output.trimEnd()}`);
  return {
    name: layer.name,
    code,
    ms: performance.now() - began,
    runsTests: Boolean(layer.read),
    results: readResults(layer),
  };
}

function workersForThisMachine() {
  try {
    return chooseWorkers({
      cores: availableParallelism(),
      memoryGb: totalmem() / 2 ** 30,
      requested: process.env.ACCOUNTABLE_TEST_WORKERS,
    });
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

async function runBrowserLayers(report, env, workers) {
  console.log(`\nEnd-to-end tests, on ${workers} ${workers === 1 ? "worker" : "workers"}\n`);
  const endToEnd = await runLayer(browserLayer(report, "End-to-end", "main", workers), env);

  console.log("\nSpeed tests, on their own\n");
  const speed = await runLayer(browserLayer(report, "Speed", "speed", 1), env);
  return [endToEnd, speed];
}

/** Runs every layer, even after a failure, then prints the summary. Resolves to whether all passed. */
export async function runLayers({ checks = [], endToEnd = true }) {
  const startedAt = performance.now();
  const workers = workersForThisMachine();
  const folder = mkdtempSync(path.join(tmpdir(), "accountable-test-"));
  const report = (name) => path.join(folder, name);
  const env = {
    ...process.env,
    ACCOUNTABLE_DB: report("test.db"),
    // Kept between runs to save filling it each time, and apart from the cache npm run dev uses.
    ACCOUNTABLE_VITE_CACHE: path.join(ROOT, "node_modules", ".vite-test"),
  };

  const finished = await Promise.all([...checks, ...unitLayers(report)].map((layer) => runLayer(layer, env)));
  if (endToEnd) finished.push(...(await runBrowserLayers(report, env, workers)));

  rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });

  const summary = summarize(finished, performance.now() - startedAt);
  console.log(summary.text);
  return summary.passed;
}
