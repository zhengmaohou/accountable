import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const webPort = Number(process.env.ACCOUNTABLE_WEB_PORT ?? 5173);
const apiPort = Number(process.env.ACCOUNTABLE_API_PORT ?? 8765);
// The tests set their own cache so they can't disturb a running copy.
const cacheDir = process.env.ACCOUNTABLE_VITE_CACHE ?? "node_modules/.vite";
// The tests turn it off, so a file saved during a run can't reload a page mid-test.
const watchFiles = process.env.ACCOUNTABLE_VITE_WATCH !== "off";

/** Whether a path starts with two slashes, of either kind, as written or once its % codes are read. */
function startsWithTwoSlashes(url: string) {
  const written = url.split("?")[0];
  let read = written;
  try {
    read = decodeURIComponent(written);
  } catch {
    // Not valid % codes, so nothing reads them as slashes either.
  }
  return [written, read].some((path) => /^[\\/]{2}/.test(path));
}

// On Windows, a path that starts with two slashes names a folder on another computer, and
// Vite goes looking for that computer on the network. Nothing the app asks for starts that way.
const refuseNetworkPaths: Plugin = {
  name: "refuse-network-paths",
  configureServer(server) {
    server.middlewares.use((request, reply, next) => {
      if (!startsWithTwoSlashes(request.url ?? "")) return next();
      reply.statusCode = 400;
      reply.end();
    });
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), refuseNetworkPaths],
  cacheDir,
  server: {
    host: "127.0.0.1",
    port: webPort,
    strictPort: true,
    // This is the address the browser uses, so it guards the customer data. By
    // default, pages on other local ports can call /api through it, and it serves
    // the whole repo, database included.
    cors: false,
    fs: { allow: [".", "../node_modules", cacheDir] },
    proxy: { "/api": `http://127.0.0.1:${apiPort}` },
    // null watches nothing: pages get the code as it was when first asked for.
    ...(watchFiles ? {} : { watch: null }),
  },
  // Listed up front, or Vite finds them during a first visit and reloads the page.
  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "react-router",
      "react-router/dom",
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
      "@supabase/supabase-js",
    ],
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}", "../scripts/*.test.mjs"],
    setupFiles: ["src/test-setup.ts"],
    // The backend's tests run beside these, so taking every core would make each test several times slower.
    maxWorkers: "50%",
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
});
