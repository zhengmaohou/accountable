import js from "@eslint/js";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores([
    "**/dist/",
    "**/coverage/",
    "community_contributions/",
    "course/",
    "docs/",
    ".claude/",
    ".github/modernize/",
    ".venv/",
    "test-results/",
  ]),
  {
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: { complexity: ["error", 15] },
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ["frontend/src/**/*.{ts,tsx}"],
    extends: [reactHooks.configs.flat.recommended, jsxA11y.flatConfigs.recommended],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["scripts/**", "e2e/**", "*.{ts,mjs}", "frontend/*.ts"],
    languageOptions: { globals: globals.node },
  },
]);
