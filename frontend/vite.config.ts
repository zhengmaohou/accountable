import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const webPort = Number(process.env.ACCOUNTABLE_WEB_PORT ?? 5173);
const apiPort = Number(process.env.ACCOUNTABLE_API_PORT ?? 8765);
// The tests set their own cache so they can't disturb a running copy.
const cacheDir = process.env.ACCOUNTABLE_VITE_CACHE ?? "node_modules/.vite";

function couldNameAnotherComputer(address: string) {
  try {
    return /\\|\/\//.test(decodeURIComponent(address.split("?")[0]));
  } catch {
    return true; // It can't be decoded, so the app never sent it.
  }
}

/**
 * On Windows, //name/file is a file on the computer called name, and Vite connects to that
 * computer to look for it. Any web page can ask for such an address, so it's refused first.
 */
function refuseOtherComputers(): Plugin {
  return {
    name: "refuse-other-computers",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (!couldNameAnotherComputer(request.url ?? "")) return next();
        response.statusCode = 403;
        response.end();
      });
    },
  };
}

/**
 * What the built app is given. Everything here is readable by anyone who can load the page, so
 * each setting is named, never matched by a prefix. The dev server gets neither, because it has
 * no use for them. DEV is set here as well because Vite would otherwise go by NODE_ENV, and a
 * build with that set to development would let people sign in as a made-up teammate.
 */
function builtIn() {
  return {
    "import.meta.env.DEV": "false",
    "import.meta.env.SUPABASE_URL": JSON.stringify(process.env.SUPABASE_URL),
    "import.meta.env.SUPABASE_PUBLISHABLE_KEY": JSON.stringify(process.env.SUPABASE_PUBLISHABLE_KEY),
  };
}

export default defineConfig(({ command }) => ({
  define: command === "build" ? builtIn() : {},
  plugins: [refuseOtherComputers(), react(), tailwindcss()],
  cacheDir,
  server: {
    host: "127.0.0.1",
    port: webPort,
    strictPort: true,
    // This is the address the browser uses, so it guards the customer data. By
    // default, pages on other local ports can call /api through it, and it serves
    // the whole repo, database included.
    cors: false,
    fs: { allow: [".", "../shared", "../node_modules", cacheDir] },
    proxy: { "/api": `http://127.0.0.1:${apiPort}` },
  },
  // Listed up front, or Vite finds them during a first visit and reloads the page.
  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "react-router",
      "react-router/dom",
      "@supabase/supabase-js",
      "@tanstack/react-query",
      "@tanstack/react-table",
      "recharts",
      "@dnd-kit/core",
      "radix-ui",
      "cmdk",
      "react-hook-form",
      "@hookform/resolvers/zod",
      "zod",
      "date-fns",
      "sonner",
      "lucide-react",
    ],
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}", "../scripts/*.test.mjs"],
    setupFiles: ["src/test-setup.ts"],
    restoreMocks: true,
    // A leftover .only would skip the rest of its file and still pass.
    allowOnly: false,
    // On when npm test asks for it, so a run while working stays quick.
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.test.{ts,tsx}", "src/test-setup.ts", "src/test-utils.tsx"],
      reporter: ["text-summary"],
      thresholds: { lines: 80, statements: 80, functions: 80, branches: 80 },
    },
  },
}));
