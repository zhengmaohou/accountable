import http from "node:http";
import net, { type AddressInfo } from "node:net";
import { networkInterfaces } from "node:os";
import path from "node:path";

import { expect, test } from "./fixtures";
import { ROOT, addLinkedDeal, signInHeader, stack } from "./helpers";

// The made-up teammates have no passwords, so these are what keep the local copy's data on
// this computer. They go through the Vite address on purpose: it's the one the browser uses,
// and the backend's own checks can't see what Vite adds in front of it.

type Reply = { status: number; headers: http.IncomingHttpHeaders; body: Buffer };

/**
 * Sends the path exactly as written, where a browser or a URL parser would tidy it up first.
 * It's signed in, so a refusal is never just for lack of a sign-in.
 */
function send(port: number, target: string, extra: http.OutgoingHttpHeaders = {}, method = "GET") {
  return new Promise<Reply>((resolve, reject) => {
    const headers = { ...signInHeader(), ...extra };
    const request = http.request({ host: "127.0.0.1", port, path: target, method, headers }, (reply) => {
      const chunks: Buffer[] = [];
      reply.on("data", (chunk) => chunks.push(chunk));
      reply.on("end", () =>
        resolve({ status: reply.statusCode!, headers: reply.headers, body: Buffer.concat(chunks) }),
      );
    });
    request.on("error", reject);
    request.end();
  });
}

/** Vite's address for a file anywhere on this computer: /@fs/Users/... or /@fs/C:/... */
function fsAddress(file: string) {
  return `/@fs/${file.replaceAll(path.sep, "/").replace(/^\//, "")}`;
}

const OTHER_ORIGINS = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://app.localhost:3000",
  "http://[::1]:3000",
  "https://evil.example",
  "null",
];
const API_READS = ["/api/me", "/api/meta", "/api/organizations", "/api/contacts", "/api/deals", "/api/dashboard"];

test("without a sign-in, nothing can be read or added", async ({ request }) => {
  const before = await (await request.get("/api/organizations")).json();
  for (const port of [stack.webPort, stack.apiPort]) {
    const address = `http://127.0.0.1:${port}`;
    for (const headers of [undefined, signInHeader("nobody")]) {
      for (const route of API_READS) {
        const reply = await fetch(`${address}${route}`, { headers });
        expect(reply.status, `${port} ${route}`).toBe(401);
        expect(await reply.json()).toEqual({ detail: "Sign in to use Accountable." });
      }
      const added = await fetch(`${address}/api/organizations`, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify({ name: "Added by nobody" }),
      });
      expect(added.status, `${port} add`).toBe(401);
    }
  }
  expect(await (await request.get("/api/organizations")).json()).toEqual(before);
});

for (const origin of OTHER_ORIGINS) {
  test(`a page from ${origin} isn't allowed to read replies`, async () => {
    for (const port of [stack.webPort, stack.apiPort]) {
      for (const route of API_READS) {
        const reply = await send(port, route, { origin });
        expect(reply.status, `${port} ${route}`).toBe(200);
        expect(reply.headers["access-control-allow-origin"], `${port} ${route}`).toBeUndefined();
      }
    }
    const page = await send(stack.webPort, "/src/main.tsx", { origin });
    expect(page.headers["access-control-allow-origin"]).toBeUndefined();
  });

  test(`a page from ${origin} isn't allowed to write`, async () => {
    for (const port of [stack.webPort, stack.apiPort]) {
      for (const method of ["POST", "PATCH", "DELETE"]) {
        const reply = await send(
          port,
          "/api/contacts/1",
          {
            origin,
            "access-control-request-method": method,
            "access-control-request-headers": "authorization,content-type",
          },
          "OPTIONS",
        );
        expect(reply.headers["access-control-allow-origin"], `${port} ${method}`).toBeUndefined();
        expect(reply.headers["access-control-allow-methods"], `${port} ${method}`).toBeUndefined();
      }
    }
  });
}

/**
 * Another app on this computer. It's a real server, because Chrome keeps a page a test makes up
 * away from local addresses by itself, which would hide what the app allows.
 */
async function serveAnotherApp() {
  const server = http.createServer((_request, reply) => {
    reply.setHeader("content-type", "text/html");
    reply.end("<h1>Another app</h1>");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    stop: () => new Promise((resolve) => server.close(resolve).closeAllConnections()),
  };
}

test("in a real browser, a page from another local address can't reach anything", async ({
  page,
  request,
  baseURL,
  expectConsoleError,
}) => {
  expectConsoleError(/CORS policy|Failed to load resource/);
  const { contact } = await addLinkedDeal(request, "Guarded");
  const before = (await (await request.get("/api/organizations")).json()).length;

  const anotherApp = await serveAnotherApp();
  await page.goto(anotherApp.address);

  const outcomes = await page.evaluate(
    async ({ base, contactId, repoFileAddress, signedIn }) => {
      const attempt = async (url: string, init?: RequestInit) => {
        try {
          return (await fetch(url, init)).status;
        } catch {
          return "blocked";
        }
      };
      const planted = JSON.stringify({ name: "Planted" });
      return {
        read: await attempt(`${base}/api/contacts`, { headers: signedIn }),
        remove: await attempt(`${base}/api/contacts/${contactId}`, { method: "DELETE", headers: signedIn }),
        add: await attempt(`${base}/api/organizations`, {
          method: "POST",
          headers: { "content-type": "application/json", ...signedIn },
          body: planted,
        }),
        file: await attempt(`${base}${repoFileAddress}`),
        // The kinds a page can send with no permission asked first. The browser leaves the
        // sign-in out of these, and the page can't read the reply, so what matters is that
        // nothing was saved.
        blindText: await attempt(`${base}/api/organizations`, {
          method: "POST",
          mode: "no-cors",
          headers: { "content-type": "text/plain", ...signedIn },
          body: planted,
        }),
        blindForm: await attempt(`${base}/api/organizations`, {
          method: "POST",
          mode: "no-cors",
          body: new URLSearchParams({ name: "Planted" }),
        }),
      };
    },
    {
      base: baseURL!,
      contactId: contact.id,
      repoFileAddress: fsAddress(path.join(ROOT, "package.json")),
      signedIn: signInHeader(),
    },
  );

  await anotherApp.stop();

  expect(outcomes).toEqual({
    read: "blocked",
    remove: "blocked",
    add: "blocked",
    file: "blocked",
    // These arrived, and the browser hides the reply's status.
    blindText: 0,
    blindForm: 0,
  });
  expect((await request.get(`/api/contacts/${contact.id}`)).status()).toBe(200);
  expect((await (await request.get("/api/organizations")).json()).length).toBe(before);
});

test("even signed in, only JSON can be saved", async ({ request }) => {
  const before = await (await request.get("/api/organizations")).json();
  for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data"]) {
    const reply = await request.post("/api/organizations", {
      headers: { "content-type": type },
      data: JSON.stringify({ name: "Planted" }),
    });
    expect(reply.status(), type).toBe(415);
  }
  expect(await (await request.get("/api/organizations")).json()).toEqual(before);
});

test("a wrong host is refused, whichever server it reaches", async () => {
  const host = "evil.example";
  expect((await send(stack.webPort, "/", { host })).status).toBe(403);
  expect((await send(stack.webPort, "/api/contacts", { host })).status).toBe(403);
  expect((await send(stack.apiPort, "/api/contacts", { host })).status).toBe(400);
});

test("the local addresses are what's accepted", async () => {
  for (const host of [`localhost:${stack.webPort}`, `127.0.0.1:${stack.webPort}`]) {
    expect((await send(stack.webPort, "/api/meta", { host })).status).toBe(200);
  }
});

// A word from each file, so a reply can be checked for what's in it. A status alone
// wouldn't do: anything unknown gets the app's own page back, with a 200.
const OUTSIDE_FRONTEND = [
  ["package.json", '"workspaces"'],
  ["pyproject.toml", "uv_build"],
  ["uv.lock", "requires-python"],
  ["backend/accountable/db.py", "SQLITE_DBCONFIG_ENABLE_FKEY"],
  ["AGENTS.md", "Pytest and Playwright refuse"],
  ["docs/spec.md", "Spec: Accountable"],
  ["e2e/security.spec.ts", "A word from each file"],
] as const;

// Ways around Vite's file rules that have worked in the past.
const SUFFIXES = [
  "",
  "?raw",
  "?url",
  "?inline",
  "?import",
  "?import&raw",
  "?raw??",
  "?import&raw??",
  "?.svg?.wasm?init",
  "#",
];

test("files outside the frontend aren't served, however the address is written", async () => {
  for (const [file, word] of OUTSIDE_FRONTEND) {
    const paths = [
      fsAddress(path.join(ROOT, file)),
      `${fsAddress(ROOT)}/frontend/../${file}`,
      `${fsAddress(ROOT)}/node_modules/../${file}`,
      `/${file}`,
      `/../${file}`,
      `/..%2f${file}`,
      `/%2e%2e/${file}`,
      `/node_modules/../../${file}`,
      `//${file}`,
    ];
    for (const target of paths) {
      for (const suffix of SUFFIXES) {
        const reply = await send(stack.webPort, `${target}${suffix}`);
        expect(reply.body.toString().includes(word), `${target}${suffix} gave ${reply.status}`).toBe(false);
      }
    }
  }
});

// On Windows, a path that starts with two slashes is on another computer, and only looking
// for it connects to that computer. 192.0.2.1 is set aside for examples, so it's nobody's.
const OTHER_COMPUTER = [
  "//192.0.2.1",
  "/\\192.0.2.1",
  "/\\\\192.0.2.1",
  "/%5c192.0.2.1",
  "/%2f192.0.2.1",
  "/@fs///192.0.2.1",
  "/@fs/\\\\192.0.2.1",
  "/@fs/%5C%5C192.0.2.1",
  "/@id///192.0.2.1",
  "/@id/\\\\192.0.2.1",
  "/@id/%5c%5c192.0.2.1",
  "//./UNC/192.0.2.1",
];

test("an address that names another computer is refused", async () => {
  for (const start of OTHER_COMPUTER) {
    for (const suffix of ["", "?raw", "?import&raw"]) {
      const target = `${start}/share/file.md${suffix}`;
      expect((await send(stack.webPort, target)).status, target).toBe(403);
    }
  }
});

test("a search for a web address isn't mistaken for another computer", async () => {
  expect((await send(stack.webPort, "/organizations?q=https://example.com")).status).toBe(200);
});

test("a database file is never served, here or in the real data folder", async () => {
  const databases = [
    fsAddress(stack.database),
    fsAddress(path.join(ROOT, "data", "accountable.db")),
    "/data/accountable.db",
    "/../data/accountable.db",
  ];
  for (const target of databases) {
    for (const suffix of SUFFIXES) {
      const reply = await send(stack.webPort, `${target}${suffix}`);
      expect(reply.body.subarray(0, 15).toString(), `${target}${suffix}`).not.toBe("SQLite format 3");
    }
  }
});

test("the app's own files are still served", async () => {
  expect((await send(stack.webPort, "/")).status).toBe(200);
  expect((await send(stack.webPort, "/src/main.tsx")).status).toBe(200);
});

function canConnect(host: string, port: number) {
  return new Promise<boolean>((resolve) => {
    const socket = net.connect({ host, port, timeout: 1000 });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => resolve(false));
  });
}

test("the servers can't be reached from another computer", async () => {
  const addresses = Object.values(networkInterfaces())
    .flat()
    .filter((item) => item && item.family === "IPv4" && !item.internal)
    .map((item) => item!.address);

  expect(await canConnect("127.0.0.1", stack.webPort)).toBe(true);
  expect(await canConnect("127.0.0.1", stack.apiPort)).toBe(true);
  for (const address of addresses) {
    expect(await canConnect(address, stack.webPort), `${address} web`).toBe(false);
    expect(await canConnect(address, stack.apiPort), `${address} api`).toBe(false);
  }
});
