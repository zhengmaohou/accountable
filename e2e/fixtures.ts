import { expect, test as base } from "@playwright/test";

import { stack } from "./helpers";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

type Fixtures = {
  /** Names a console error this test expects. Anything else fails it. */
  expectConsoleError: (pattern: RegExp) => void;
  appChecks: void;
};

type WatchState = { allowed: RegExp[]; problems: string[] };

export const test = base.extend<Fixtures & { watchState: WatchState }>({
  baseURL: `http://127.0.0.1:${stack.webPort}`,

  watchState: async ({ page }, use) => {
    const state: WatchState = { allowed: [], problems: [] };
    const isAllowed = (text: string) => state.allowed.some((pattern) => pattern.test(text));

    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const where = message.location().url;
      const text = `${message.text()} ${where}`;
      if (!isAllowed(text)) state.problems.push(`Console error: ${text}`);
    });
    page.on("pageerror", (error) => {
      if (!isAllowed(error.message)) state.problems.push(`Page error: ${error.message}`);
    });
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (!["http:", "https:", "ws:", "wss:"].includes(url.protocol)) return;
      if (!LOCAL_HOSTS.has(url.hostname)) state.problems.push(`Left the computer: ${request.url()}`);
    });

    await use(state);
  },

  expectConsoleError: async ({ watchState }, use) => {
    await use((pattern) => watchState.allowed.push(pattern));
  },

  appChecks: [
    async ({ watchState }, use) => {
      await use();

      expect(watchState.problems, "Console errors or outside requests").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
