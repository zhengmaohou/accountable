// npm run check: setup, then the formatting, lint, type and secret checks along with everything
// npm test runs. npm run check:quick leaves out the tests that need a browser.

import { runLayers, staticChecks } from "./run-layers.mjs";
import { setup } from "./setup.mjs";

setup();
const endToEnd = !process.argv.includes("--quick");
process.exit((await runLayers({ checks: staticChecks, endToEnd })) ? 0 : 1);
