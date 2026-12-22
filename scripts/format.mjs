// npm run format: setup, then Prettier and Ruff rewrite whatever isn't formatted.

import path from "node:path";

import { ROOT, runSync, setup } from "./setup.mjs";

setup();
const prettier = path.join(ROOT, "node_modules", "prettier", "bin", "prettier.cjs");
const results = [
  runSync(process.execPath, [prettier, "--write", "--log-level", "warn", "."]),
  runSync("uv", ["run", "--no-sync", "ruff", "format"]),
];
process.exit(results.every((result) => result.status === 0) ? 0 : 1);
