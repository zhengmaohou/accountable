import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const PROJECT = "https://project.supabase.example";
const SAVED = "accountable-sign-in";
const SIGNED_OUT = { status: "signedOut", notice: null };
const SIGNED_IN = { status: "signedIn", notice: null };
const TOLD_TO_SIGN_IN_AGAIN = { status: "signedOut", notice: "You've been signed out. Sign in again." };

/** A tab of its own: a fresh copy of the module, sharing this browser's storage. */
async function openTab() {
  vi.resetModules();
  const tab = await import("./signIn");
  const { result } = renderHook(() => tab.useSignIn());
  return { ...tab, shown: result };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("signing in with an email and password", () => {
  type Reply = { status: number; body: unknown };
  type Sent = { url: string; body: Record<string, unknown> };

  let sent: Sent[];
  /** What the stand-in for Supabase replies. An error means it can't be reached. */
  let answer: (request: Sent) => Reply | Error | Promise<Reply>;

  function session(name: string, expiresInSeconds = 3600) {
    return {
      access_token: `${name}-token`,
      refresh_token: `${name}-refresh`,
      token_type: "bearer",
      expires_in: expiresInSeconds,
      expires_at: Math.floor(Date.now() / 1000) + expiresInSeconds,
      user: { id: name, email: `${name}@accountable.example` },
    };
  }

  function save(saved: ReturnType<typeof session>) {
    localStorage.setItem(SAVED, JSON.stringify(saved));
  }

  const WRONG_PASSWORD: Reply = {
    status: 400,
    body: { error_code: "invalid_credentials", msg: "Invalid login credentials" },
  };
  const unreachable = () => new TypeError("Failed to fetch");
  const neverAnswers = () => new Promise<Reply>(() => undefined);

  beforeEach(() => {
    vi.stubEnv("DEV", false);
    vi.stubEnv("SUPABASE_URL", PROJECT);
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    // Supabase's library warns that two tabs in one page are two clients, which they are.
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    sent = [];
    answer = () => ({ status: 200, body: session("dana") });
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const request = { url: String(url), body: init.body ? JSON.parse(String(init.body)) : {} };
      sent.push(request);
      const reply = await answer(request);
      if (reply instanceof Error) throw reply;
      return new Response(reply.status === 204 ? null : JSON.stringify(reply.body), {
        status: reply.status,
        headers: { "content-type": "application/json" },
      });
    });
  });

  it("starts signed out, with nothing to say and nothing sent", async () => {
    const tab = await openTab();
    expect(tab.shown.current.status).toBe("checking");
    await waitFor(() => expect(tab.shown.current).toEqual(SIGNED_OUT));
    await expect(tab.accessToken()).resolves.toBeNull();
    expect(sent).toEqual([]);
  });

  it("signs in and gives the token to send", async () => {
    const tab = await openTab();
    await act(async () => expect(await tab.signIn("dana@accountable.example", "a password")).toBe("ok"));

    expect(tab.shown.current).toEqual(SIGNED_IN);
    await expect(tab.accessToken()).resolves.toBe("dana-token");
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe(`${PROJECT}/auth/v1/token?grant_type=password`);
    expect(sent[0].body).toMatchObject({ email: "dana@accountable.example", password: "a password" });
  });

  it("says when the email and password don't match", async () => {
    const tab = await openTab();
    answer = () => WRONG_PASSWORD;
    await act(async () => expect(await tab.signIn("dana@accountable.example", "wrong")).toBe("wrong"));
    expect(tab.shown.current).toEqual(SIGNED_OUT);
  });

  it.each([
    ["there's no connection", unreachable],
    ["Supabase is down", () => ({ status: 503, body: { msg: "Unavailable" } })],
    ["Supabase has had too many attempts", () => ({ status: 429, body: { error_code: "over_request_rate_limit" } })],
  ])("doesn't blame the password when %s", async (_, reply) => {
    const tab = await openTab();
    answer = reply;
    await act(async () => expect(await tab.signIn("dana@accountable.example", "a password")).toBe("unreachable"));
    expect(tab.shown.current).toEqual(SIGNED_OUT);
  });

  it("keeps the sign-in through a refresh", async () => {
    save(session("dana"));
    const tab = await openTab();
    await waitFor(() => expect(tab.shown.current).toEqual(SIGNED_IN));
    await expect(tab.accessToken()).resolves.toBe("dana-token");
  });

  it("swaps a token that's run out for a new one, and shows no sign-in screen while it does", async () => {
    save(session("old", -60));
    let reply: (reply: Reply) => void = () => undefined;
    answer = () => new Promise<Reply>((resolve) => (reply = resolve));
    const tab = await openTab();
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(tab.shown.current.status).toBe("checking");

    reply({ status: 200, body: session("dana") });
    await waitFor(() => expect(tab.shown.current).toEqual(SIGNED_IN));
    await expect(tab.accessToken()).resolves.toBe("dana-token");
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toEqual({ refresh_token: "old-refresh" });
  });

  it("asks to sign in again when Supabase no longer accepts the sign-in", async () => {
    save(session("dana", -60));
    answer = () => ({ status: 400, body: { error_code: "refresh_token_not_found", msg: "Not found" } });
    const tab = await openTab();
    await waitFor(() => expect(tab.shown.current).toEqual(TOLD_TO_SIGN_IN_AGAIN));
    await expect(tab.accessToken()).resolves.toBeNull();
  });

  it.each([
    ["can't be reached", unreachable],
    ["never answers", neverAnswers],
  ])("stays signed in when Supabase %s, and says the token can't be had", async (_, reply) => {
    vi.useFakeTimers();
    save(session("dana", -60));
    answer = reply;
    const tab = await openTab();
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(tab.shown.current).toEqual(SIGNED_IN);

    const failure = expect(tab.accessToken()).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(5_000);
    await failure;
    expect(localStorage.getItem(SAVED)).not.toBeNull();
  });

  it("signs out this device only", async () => {
    save(session("dana"));
    const tab = await openTab();
    await waitFor(() => expect(tab.shown.current).toEqual(SIGNED_IN));
    answer = () => ({ status: 204, body: null });

    await act(() => tab.signOut());

    expect(tab.shown.current).toEqual(SIGNED_OUT);
    await expect(tab.accessToken()).resolves.toBeNull();
    expect(localStorage.getItem(SAVED)).toBeNull();
    expect(sent.map(({ url }) => url)).toEqual([`${PROJECT}/auth/v1/logout?scope=local`]);
  });

  it("signs out at once, whether or not Supabase answers", async () => {
    save(session("dana"));
    const tab = await openTab();
    await waitFor(() => expect(tab.shown.current).toEqual(SIGNED_IN));
    answer = neverAnswers;

    act(() => void tab.signOut());

    expect(tab.shown.current).toEqual(SIGNED_OUT);
    expect(localStorage.getItem(SAVED)).toBeNull();
  });

  it("forgets the sign-in at once, even with no connection and a token that's run out", async () => {
    vi.useFakeTimers();
    save(session("dana", -60));
    answer = unreachable;
    const tab = await openTab();
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(tab.shown.current).toEqual(SIGNED_IN);

    act(() => void tab.signOut());

    expect(localStorage.getItem(SAVED)).toBeNull();
  });

  it("stays signed out when a renewal that was already on its way succeeds", async () => {
    save(session("dana", -60));
    let renew: (reply: Reply) => void = () => undefined;
    answer = ({ url }) =>
      url.includes("/token") ? new Promise((resolve) => (renew = resolve)) : { status: 204, body: null };
    const tab = await openTab();
    await waitFor(() => expect(sent).toHaveLength(1));

    act(() => void tab.signOut());
    await act(async () => renew({ status: 200, body: session("dana") }));

    await expect(tab.accessToken()).resolves.toBeNull();
    expect(tab.shown.current).toEqual(SIGNED_OUT);
    expect(localStorage.getItem(SAVED)).toBeNull();
  });

  it("signs in and out in every tab", async () => {
    const other = await openTab();
    const tab = await openTab();
    await act(async () => void (await tab.signIn("dana@accountable.example", "a password")));
    await waitFor(() => expect(other.shown.current).toEqual(SIGNED_IN));
    await expect(other.accessToken()).resolves.toBe("dana-token");

    await act(() => tab.signOut());
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: SAVED }))); // The browser tells other tabs.
    expect(other.shown.current.status).toBe("signedOut");
    await expect(other.accessToken()).resolves.toBeNull();
  });

  describe("when the backend refuses a token", () => {
    it("ends the sign-in and asks to sign in again", async () => {
      save(session("dana"));
      const tab = await openTab();
      await waitFor(() => expect(tab.shown.current).toEqual(SIGNED_IN));

      await act(() => tab.refused("dana-token"));

      expect(tab.shown.current).toEqual(TOLD_TO_SIGN_IN_AGAIN);
      expect(localStorage.getItem(SAVED)).toBeNull();
    });

    it("does nothing if the token is from before the latest sign-in", async () => {
      save(session("theo"));
      const tab = await openTab();
      await waitFor(() => expect(tab.shown.current).toEqual(SIGNED_IN));

      await act(() => tab.refused("dana-token"));

      expect(tab.shown.current).toEqual(SIGNED_IN);
      await expect(tab.accessToken()).resolves.toBe("theo-token");
    });

    it("says nothing to someone who's already signed out", async () => {
      const tab = await openTab();
      await waitFor(() => expect(tab.shown.current).toEqual(SIGNED_OUT));
      await act(() => tab.refused(null));
      expect(tab.shown.current).toEqual(SIGNED_OUT);
    });
  });
});

describe("signing in as a made-up teammate", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => {
      throw new Error("Nothing should be sent");
    });
  });

  it("offers the teammates, and signs in as the one chosen", async () => {
    const tab = await openTab();
    expect(tab.shown.current).toEqual(SIGNED_OUT);
    expect(tab.teammates.map(({ name }) => name)).toEqual(["Dana Brooks", "Theo Grant", "Mei Sato"]);

    const { id } = tab.teammates[1];
    act(() => tab.signInAs(id));

    expect(tab.shown.current).toEqual(SIGNED_IN);
    await expect(tab.accessToken()).resolves.toBe(id);
    expect(localStorage.getItem("accountable-teammate")).toBe(id);
  });

  it("is signed in from the start after a refresh", async () => {
    localStorage.setItem("accountable-teammate", "dana-brooks");
    expect((await openTab()).shown.current).toEqual(SIGNED_IN);
  });

  it("signs out, and shows it in other tabs", async () => {
    localStorage.setItem("accountable-teammate", "dana-brooks");
    const tab = await openTab();

    await act(() => tab.signOut());
    expect(tab.shown.current).toEqual(SIGNED_OUT);
    await expect(tab.accessToken()).resolves.toBeNull();

    // What the browser tells this tab when another one signs in, and then out.
    localStorage.setItem("accountable-teammate", "theo-grant");
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: "accountable-teammate" })));
    expect(tab.shown.current).toEqual(SIGNED_IN);
    localStorage.clear();
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: null })));
    expect(tab.shown.current.status).toBe("signedOut");
  });

  it("asks to sign in again when the backend refuses", async () => {
    localStorage.setItem("accountable-teammate", "someone-else");
    const tab = await openTab();
    await act(() => tab.refused("someone-else"));
    expect(tab.shown.current).toEqual(TOLD_TO_SIGN_IN_AGAIN);

    act(() => tab.signInAs("dana-brooks"));
    expect(tab.shown.current).toEqual(SIGNED_IN);
  });
});
