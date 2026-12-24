import { createServer } from "node:http";

import { afterEach, describe, expect, it } from "vitest";

import {
  LOCKFILE_MARGIN_MS,
  afterFailedInstall,
  answers,
  commandFor,
  localEnv,
  needsInstall,
  nodeProblem,
  portIsFree,
  statusOf,
  uvProblem,
} from "./setup.mjs";

describe("nodeProblem", () => {
  it("accepts Node 24 and later", () => {
    expect(nodeProblem("24.0.0")).toBeNull();
    expect(nodeProblem("26.13.0")).toBeNull();
    expect(nodeProblem("v26.13.0")).toBeNull();
  });

  it("explains an older Node and where to get a new one", () => {
    const message = nodeProblem("22.11.0");
    expect(message).toContain("Node 24 or later");
    expect(message).toContain("22.11.0");
    expect(message).toContain("https://nodejs.org");
  });
});

describe("uvProblem", () => {
  it("is happy when uv is there", () => {
    expect(uvProblem(true)).toBeNull();
  });

  it("says uv is missing and how to get it", () => {
    const message = uvProblem(false);
    expect(message).toContain("needs uv");
    expect(message).toContain("https://docs.astral.sh/uv");
  });
});

describe("needsInstall", () => {
  const base = { hasNodeModules: true, lockTime: 100_000, installedTime: 100_000 };

  it("installs when node_modules is missing", () => {
    expect(needsInstall({ ...base, hasNodeModules: false })).toBe(true);
  });

  it("installs when the hidden lockfile is missing", () => {
    expect(needsInstall({ ...base, installedTime: null })).toBe(true);
  });

  it("installs when the lockfile is more than the margin newer", () => {
    expect(needsInstall({ ...base, installedTime: base.lockTime - LOCKFILE_MARGIN_MS - 1 })).toBe(true);
  });

  it("skips on a tie", () => {
    expect(needsInstall(base)).toBe(false);
  });

  it("skips on a gap within the margin, as npm's own writes leave", () => {
    expect(needsInstall({ ...base, installedTime: base.lockTime - 0.5 })).toBe(false);
    expect(needsInstall({ ...base, installedTime: base.lockTime - LOCKFILE_MARGIN_MS })).toBe(false);
  });

  it("skips when the hidden lockfile is the newer one", () => {
    expect(needsInstall({ ...base, installedTime: base.lockTime + 5000 })).toBe(false);
  });
});

describe("afterFailedInstall", () => {
  it("warns and carries on with node_modules present", () => {
    const next = afterFailedInstall(true);
    expect(next.stop).toBe(false);
    expect(next.message).toContain("carrying on");
  });

  it("stops when there's nothing installed", () => {
    expect(afterFailedInstall(false).stop).toBe(true);
  });
});

describe("commandFor", () => {
  it("runs npm through cmd.exe on Windows", () => {
    expect(commandFor("npm", ["install"], "win32")).toEqual(["cmd.exe", ["/d", "/s", "/c", "npm", "install"]]);
  });

  it("runs commands directly elsewhere", () => {
    expect(commandFor("npm", ["install"], "darwin")).toEqual(["npm", ["install"]]);
    expect(commandFor("uv", ["sync"], "win32")).toEqual(["uv", ["sync"]]);
  });
});

describe("localEnv", () => {
  it("turns local mode on and leaves the team's settings out", () => {
    const env = localEnv({
      PATH: "/bin",
      DATABASE_URL: "postgresql://invented.example/team",
      SUPABASE_URL: "https://invented.example",
      SUPABASE_PUBLISHABLE_KEY: "invented",
    });
    expect(env).toEqual({ PATH: "/bin", ACCOUNTABLE_LOCAL: "1" });
  });
});

describe("checking on a server", () => {
  let server;

  function serveStatus(status) {
    server = createServer((request, response) => response.writeHead(status).end());
    return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
  }

  function close() {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  }

  afterEach(close);

  it.each([
    [200, true],
    [401, true],
    [404, false],
    [500, false],
  ])("a reply of %i counts as an answer: %s", async (status, counts) => {
    const port = await serveStatus(status);
    expect(await answers(`http://127.0.0.1:${port}/`)).toBe(counts);
  });

  it("finds nothing there, and the port free, once a server has gone", async () => {
    const port = await serveStatus(200);
    expect(await portIsFree(port, "127.0.0.1")).toBe(false);
    await close();
    expect(await statusOf(`http://127.0.0.1:${port}/`)).toBeNull();
    expect(await portIsFree(port, "127.0.0.1")).toBe(true);
  });
});
