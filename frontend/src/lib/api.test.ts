import { QueryClient, onlineManager } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { queryDefaults } from "../App";
import { ApiError, CONNECTION_MESSAGE, api, isConnectionLost, onReconnect } from "./api";
import { accessToken, refused, signInAs, signOut } from "./signIn";

vi.mock(import("./signIn"), async (importOriginal) => {
  const signIn = await importOriginal();
  return { ...signIn, accessToken: vi.fn(signIn.accessToken), refused: vi.fn(signIn.refused) };
});

function reply(status: number, body?: unknown, contentType = "application/json") {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": contentType },
  });
}

async function failure(path = "/deals/1"): Promise<ApiError> {
  try {
    await api(path);
  } catch (error) {
    return error as ApiError;
  }
  throw new Error("Expected the request to fail");
}

beforeEach(() => signInAs("dana-brooks"));

afterEach(async () => {
  vi.stubGlobal("fetch", async () => reply(200, {}));
  await api("/meta");
  vi.unstubAllGlobals();
  onlineManager.setOnline(true);
});

describe("api", () => {
  it("returns the reply's JSON", async () => {
    vi.stubGlobal("fetch", async () => reply(200, { name: "Acme" }));
    await expect(api("/organizations/1")).resolves.toEqual({ name: "Acme" });
  });

  it("sends bodies as JSON", async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => reply(200, {}));
    vi.stubGlobal("fetch", fetchMock);
    await api("/organizations", { method: "POST", body: { name: "Acme" } });
    const init = fetchMock.mock.calls[0][1];
    expect(init.headers).toMatchObject({ "Content-Type": "application/json" });
    expect(init.body).toBe('{"name":"Acme"}');
  });

  it("turns a 422 into messages per field", async () => {
    vi.stubGlobal("fetch", async () => reply(422, { detail: "Check the form.", fields: { name: "Enter a name" } }));
    const error = await failure();
    expect(error.kind).toBe("fields");
    expect(error.fields).toEqual({ name: "Enter a name" });
  });

  it("turns a 404 into a missing record", async () => {
    vi.stubGlobal("fetch", async () => reply(404, { detail: "Deal not found" }));
    expect((await failure()).kind).toBe("missing");
  });

  it("turns no reply into the connection-lost state", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    const error = await failure();
    expect(error.kind).toBe("connection");
    expect(error.message).toBe(CONNECTION_MESSAGE);
    expect(isConnectionLost()).toBe(true);
  });

  it.each([
    ["the dev server's empty 500", () => new Response("", { status: 500, headers: { "content-type": "text/plain" } })],
    ["Render's loading page", () => new Response("<!doctype html>", { headers: { "content-type": "text/html" } })],
    ["a reply that doesn't say what it is", () => new Response(null, { status: 401 })],
  ])("treats %s as a lost connection", async (_, answer) => {
    vi.stubGlobal("fetch", async () => answer());
    expect((await failure()).kind).toBe("connection");
    expect(isConnectionLost()).toBe(true);
    expect(refused).not.toHaveBeenCalled();
  });

  it("takes a 204 as an answer, though it has no body", async () => {
    vi.stubGlobal("fetch", async () => new Response(null, { status: 204 }));
    await expect(api("/deals/1", { method: "DELETE" })).resolves.toBeUndefined();
    expect(isConnectionLost()).toBe(false);
  });

  it("treats the backend's own 500 as a server error", async () => {
    vi.stubGlobal("fetch", async () => reply(500, { detail: "Something went wrong." }));
    expect((await failure()).kind).toBe("server");
    expect(isConnectionLost()).toBe(false);
  });

  it("clears the connection-lost state when a reply arrives", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    await failure();
    vi.stubGlobal("fetch", async () => reply(200, {}));
    await api("/meta");
    expect(isConnectionLost()).toBe(false);
  });

  it("says once when the connection comes back, whichever reply shows it", async () => {
    const back = vi.fn();
    const stop = onReconnect(back);
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    await failure();
    expect(back).not.toHaveBeenCalled();

    vi.stubGlobal("fetch", async () => reply(200, {}));
    await api("/deals");
    await api("/contacts");
    expect(back).toHaveBeenCalledOnce();
    stop();
  });
});

describe("the sign-in", () => {
  function stubFetch(status: number) {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => reply(status, {}));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("goes with every request", async () => {
    const fetchMock = stubFetch(200);
    await api("/deals");
    await api("/deals", { method: "POST", body: {} });
    await api("/deals/1", { method: "DELETE" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init.headers).toMatchObject({ Authorization: "Bearer dana-brooks" });
    }
  });

  it("isn't made up when there isn't one", async () => {
    await signOut();
    const fetchMock = stubFetch(401);
    await failure();
    expect(fetchMock.mock.calls[0][1].headers).not.toHaveProperty("Authorization");
  });

  it("ends when the backend refuses it", async () => {
    stubFetch(401);
    await failure();
    await vi.waitFor(() => expect(accessToken()).resolves.toBeNull());
    expect(isConnectionLost()).toBe(false);
  });

  it("goes back with the refusal, so a sign-in made since then isn't ended", async () => {
    vi.stubGlobal("fetch", async () => {
      signInAs("theo-grant");
      return reply(401, {});
    });
    await failure();
    await expect(accessToken()).resolves.toBe("theo-grant");
  });

  it("isn't ended by a 503, when the backend can't check it", async () => {
    stubFetch(503);
    expect((await failure()).kind).toBe("server");
    await expect(accessToken()).resolves.toBe("dana-brooks");
  });

  it("counts as a lost connection when its token can't be renewed", async () => {
    vi.mocked(accessToken).mockRejectedValueOnce(new Error("Failed to fetch"));
    const fetchMock = stubFetch(200);
    expect((await failure()).kind).toBe("connection");
    expect(isConnectionLost()).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("after the browser reports offline", () => {
  it("still runs reads", async () => {
    onlineManager.setOnline(false);
    vi.stubGlobal("fetch", async () => reply(200, { ok: true }));
    const client = new QueryClient({ defaultOptions: queryDefaults });
    const data = await client.fetchQuery({ queryKey: ["test"], queryFn: () => api("/meta") });
    expect(data).toEqual({ ok: true });
  });

  it("still runs saves", async () => {
    onlineManager.setOnline(false);
    vi.stubGlobal("fetch", async () => reply(200, { saved: true }));
    const client = new QueryClient({ defaultOptions: queryDefaults });
    const mutation = client.getMutationCache().build(client, {
      mutationFn: () => api("/deals/1", { method: "PATCH", body: {} }),
    });
    await expect(mutation.execute(undefined)).resolves.toEqual({ saved: true });
  });
});
