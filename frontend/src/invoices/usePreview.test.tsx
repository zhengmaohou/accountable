import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { queryDefaults } from "../lib/queryDefaults";
import { PAUSE_MS, usePreview } from "./usePreview";

type Asked = { text: string };

/** A backend whose replies arrive when the test lets them, to put them in any order. */
function slowBackend() {
  const waiting = new Map<string, (pages: string) => void>();
  const failing = new Set<string>();
  const ask = vi.fn(
    ({ text }: Asked) =>
      new Promise<string>((resolve, reject) => {
        if (failing.has(text)) reject(new Error("Something went wrong."));
        else waiting.set(text, resolve);
      }),
  );
  /** Lets one reply arrive, and gives it the moment it takes to reach the page. */
  async function reply(text: string) {
    await act(async () => {
      waiting.get(text)?.(`pages for ${text}`);
      await vi.advanceTimersByTimeAsync(0);
    });
  }
  return { ask, failing, reply };
}

function show(backend: ReturnType<typeof slowBackend>, first: Asked | null) {
  const client = new QueryClient({ defaultOptions: queryDefaults });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(({ asked }: { asked: Asked | null }) => usePreview("test", asked, backend.ask), {
    wrapper,
    initialProps: { asked: first },
  });
}

async function wait(ms: number) {
  await act(() => vi.advanceTimersByTimeAsync(ms));
}

beforeEach(() => {
  // A clock only the test moves, so a slow computer can't run the pause down by itself.
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a preview", () => {
  it("is asked for at once when it first shows", async () => {
    const backend = slowBackend();
    const view = show(backend, { text: "a" });
    await wait(0);
    expect(backend.ask).toHaveBeenCalledExactlyOnceWith({ text: "a" });
    await backend.reply("a");
    expect(view.result.current.paper).toBe("pages for a");
  });

  it("is asked for again only once the changes pause for 150ms, and then once, for the latest", async () => {
    const backend = slowBackend();
    const view = show(backend, { text: "a" });
    await backend.reply("a");

    view.rerender({ asked: { text: "ab" } });
    await wait(PAUSE_MS - 50);
    view.rerender({ asked: { text: "abc" } });
    await wait(PAUSE_MS - 50);
    expect(backend.ask).toHaveBeenCalledOnce();

    await wait(50);
    expect(backend.ask.mock.calls.map(([asked]) => asked.text)).toEqual(["a", "abc"]);
  });

  it("keeps the last pages on screen until the next arrive", async () => {
    const backend = slowBackend();
    const view = show(backend, { text: "a" });
    await backend.reply("a");

    view.rerender({ asked: { text: "ab" } });
    await wait(PAUSE_MS);
    expect(view.result.current.paper).toBe("pages for a");
    await backend.reply("ab");
    expect(view.result.current.paper).toBe("pages for ab");
  });

  it("never lets a reply to an older request replace a newer one", async () => {
    const backend = slowBackend();
    const view = show(backend, { text: "a" });
    view.rerender({ asked: { text: "ab" } });
    await wait(PAUSE_MS);

    await backend.reply("ab");
    await backend.reply("a");
    expect(view.result.current.paper).toBe("pages for ab");
  });

  it("asks nothing while what's typed breaks a rule, and keeps the last pages it could draw", async () => {
    const backend = slowBackend();
    const view = show(backend, { text: "a" });
    await backend.reply("a");

    view.rerender({ asked: null });
    await wait(PAUSE_MS * 2);
    expect(backend.ask).toHaveBeenCalledOnce();
    expect(view.result.current.paper).toBe("pages for a");
    expect(view.result.current.failed).toBeNull();
  });

  it("asks nothing at all until there's something to ask about", async () => {
    const backend = slowBackend();
    const view = show(backend, null);
    await wait(PAUSE_MS * 2);
    expect(backend.ask).not.toHaveBeenCalled();
    expect(view.result.current.paper).toBeUndefined();

    view.rerender({ asked: { text: "a" } });
    await wait(PAUSE_MS);
    expect(backend.ask).toHaveBeenCalledOnce();
  });

  it("says when it can't be read, and can be tried again", async () => {
    const backend = slowBackend();
    backend.failing.add("a");
    const view = show(backend, { text: "a" });
    await wait(0);
    expect(view.result.current.failed).toBeInstanceOf(Error);
    expect(view.result.current.paper).toBeUndefined();

    backend.failing.clear();
    act(() => view.result.current.retry());
    await wait(0);
    await backend.reply("a");
    expect(view.result.current.paper).toBe("pages for a");
    expect(view.result.current.failed).toBeNull();
  });

  it("doesn't ask again for what it already has, such as after going back to an earlier text", async () => {
    const backend = slowBackend();
    const view = show(backend, { text: "a" });
    await backend.reply("a");
    view.rerender({ asked: { text: "ab" } });
    await wait(PAUSE_MS);
    await backend.reply("ab");

    view.rerender({ asked: { text: "a" } });
    await wait(PAUSE_MS);
    expect(view.result.current.paper).toBe("pages for a");
  });
});
