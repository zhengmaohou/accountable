import { expect, test as base, type BrowserContext } from "@playwright/test";

import { DANA, savedSignIn, signInHeader, stack } from "./helpers";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

type Fixtures = {
  /** The made-up teammate the browser starts signed in as, or null for signed out. */
  signedInAs: string | null;
  /** Names a console error this test expects. Anything else fails it. */
  expectConsoleError: (pattern: RegExp) => void;
  appChecks: void;
};

type WatchState = { allowed: RegExp[]; problems: string[] };

// Each test gets a new context, so keeping the state with it keeps it to one test, whatever tabs it opens.
const watchStates = new WeakMap<BrowserContext, WatchState>();

function watchStateOf(context: BrowserContext): WatchState {
  let watchState = watchStates.get(context);
  if (!watchState) {
    watchState = { allowed: [], problems: [] };
    watchStates.set(context, watchState);
  }
  return watchState;
}

export const test = base.extend<Fixtures>({
  baseURL: `http://127.0.0.1:${stack.webPort}`,

  signedInAs: [DANA, { option: true }],

  storageState: async ({ signedInAs }, use) => {
    await use(signedInAs === null ? undefined : savedSignIn(signedInAs));
  },

  // The header is only on requests a test makes itself. If the page's carried it too,
  // the app could forget to send its own and every test would still pass.
  request: async ({ playwright, baseURL }, use) => {
    const request = await playwright.request.newContext({ baseURL, extraHTTPHeaders: signInHeader() });
    await use(request);
    await request.dispose();
  },

  expectConsoleError: async ({ context }, use) => {
    await use((pattern) => watchStateOf(context).allowed.push(pattern));
  },

  appChecks: [
    async ({ context }, use) => {
      const watchState = watchStateOf(context);
      const isAllowed = (text: string) => watchState.allowed.some((pattern) => pattern.test(text));

      context.on("console", (message) => {
        if (message.type() !== "error") return;
        const where = message.location().url;
        const text = `${message.text()} ${where}`;
        if (!isAllowed(text)) watchState.problems.push(`Console error: ${text}`);
      });
      context.on("weberror", (webError) => {
        const { message } = webError.error();
        if (!isAllowed(message)) watchState.problems.push(`Page error: ${message}`);
      });
      context.on("request", (request) => {
        const url = new URL(request.url());
        if (!["http:", "https:", "ws:", "wss:"].includes(url.protocol)) return;
        if (!LOCAL_HOSTS.has(url.hostname)) watchState.problems.push(`Left the computer: ${request.url()}`);
      });

      await use();

      expect(watchState.problems, "Console errors or outside requests").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
