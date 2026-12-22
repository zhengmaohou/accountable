// npm test: setup, then the type check and every test.

import { runLayers } from "./run-layers.mjs";
import { setup } from "./setup.mjs";

setup();
process.exit((await runLayers({})) ? 0 : 1);
