import { useQuery } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import { queryDefaults } from "../App";
import { api } from "../lib/api";
import { ConnectionMessage } from "./ConnectionMessage";

function Reader() {
  const read = useQuery({ queryKey: ["read"], queryFn: () => api<string>("/read") });
  return <p>{read.data ?? "Nothing yet"}</p>;
}

function reply(status: number, body: unknown, contentType = "application/json") {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": contentType } });
}

afterEach(async () => {
  vi.stubGlobal("fetch", async () => reply(200, {}));
  await api("/meta");
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("when the connection is lost", () => {
  it.each([
    ["Accountable itself, with npm run dev", true, "Can't reach Accountable. Check that it's still running."],
    [
      "the internet connection, in the built app",
      false,
      "Can't reach Accountable. Check your internet connection. If nobody's used it for a while, it can take a minute to start.",
    ],
  ])("says to check %s", async (_, local, message) => {
    // The wording is settled as the app loads, and the built app has a sign-in service of its own.
    vi.resetModules();
    vi.stubEnv("DEV", local);
    vi.doMock("../lib/signIn", () => ({ accessToken: async () => "a-token", refused: vi.fn() }));
    const fresh = await import("./ConnectionMessage");
    const client = await import("../lib/api");
    vi.doUnmock("../lib/signIn");
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });

    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: queryDefaults })}>
        <fresh.ConnectionMessage />
      </QueryClientProvider>,
    );
    expect(screen.queryByRole("alert")).toBeNull();
    await act(() => client.api("/meta").catch(() => undefined));

    expect(screen.getByRole("alert").textContent).toBe(message);
  });
});

describe("when the connection comes back", () => {
  it("reads again what failed, even if another read is what showed it was back", async () => {
    let reads = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      if (url !== "/api/read") return reply(200, {});
      reads += 1;
      return reads === 1
        ? new Response("", { status: 500, headers: { "content-type": "text/plain" } })
        : reply(200, "Read again");
    });

    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: queryDefaults })}>
        <ConnectionMessage />
        <Reader />
      </QueryClientProvider>,
    );
    await screen.findByRole("alert");

    await act(() => api("/something-else"));

    expect(await screen.findByText("Read again")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
