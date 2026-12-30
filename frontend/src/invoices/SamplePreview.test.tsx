import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { queryDefaults } from "../lib/queryDefaults";
import { mockApi } from "../test-utils";
import { SamplePreview } from "./SamplePreview";
import { pages, sent } from "./test-utils";
import { PAUSE_MS } from "./usePreview";

const SAMPLE = { pages: pages("INV-0000") };
const LOGO = "data:image/png;base64,iVBORw0KGgo=";

/** Drawn inside what it needs, so drawing it again with other choices keeps them. */
function draw(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: queryDefaults });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return render(ui, { wrapper });
}

function show(routes: Record<string, unknown> = {}) {
  const calls = mockApi({ "POST /invoices/sample-preview": SAMPLE, ...routes });
  const view = draw(<SamplePreview design="modern" accentColor="#3B4CCA" logo={null} />);
  return { calls, ...view };
}

function asked(calls: { method: string; path: string; body: unknown }[]) {
  return sent(calls, "POST", "/invoices/sample-preview");
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the sample invoice on the Company settings page", () => {
  it("is drawn by the same layout as a real invoice, in the look as chosen", async () => {
    const { calls } = show();
    const paper = await screen.findByLabelText("Sample invoice, page 1 of 1");
    expect(paper.textContent).toBe("INV-0000");
    expect(asked(calls)).toEqual([{ design: "modern", accent_color: "#3B4CCA", logo: false }]);
  });

  it("is asked for again as each choice changes, once the choosing pauses", async () => {
    const { calls, rerender } = show();
    await screen.findByLabelText("Sample invoice, page 1 of 1");
    vi.useFakeTimers();

    rerender(<SamplePreview design="minimal" accentColor="#3B4CCA" logo={null} />);
    rerender(<SamplePreview design="minimal" accentColor="#073B4C" logo={null} />);
    await act(() => vi.advanceTimersByTimeAsync(PAUSE_MS - 10));
    expect(asked(calls)).toHaveLength(1);
    await act(() => vi.advanceTimersByTimeAsync(20));
    expect(asked(calls)[1]).toEqual({ design: "minimal", accent_color: "#073B4C", logo: false });
    expect(screen.getByLabelText("Sample invoice, page 1 of 1")).toBeTruthy(); // The last pages stay meanwhile.
  });

  it("asks for a logo's box when there's a logo, and shows the logo it's handed in it", async () => {
    const withBox = {
      pages: [
        {
          ...SAMPLE.pages[0],
          items: [...SAMPLE.pages[0].items, { kind: "logo", x: 54, y: 54, width: 180, height: 44, align: "left" }],
        },
      ],
    };
    const calls = mockApi({ "POST /invoices/sample-preview": withBox });
    draw(<SamplePreview design="classic" accentColor="#3B4CCA" logo={LOGO} />);
    await waitFor(() => expect(document.querySelector("image")?.getAttribute("href")).toBe(LOGO));
    expect(asked(calls)).toEqual([{ design: "classic", accent_color: "#3B4CCA", logo: true }]);
  });

  it("doesn't ask again when only the logo's picture changes, since the layout is the same", async () => {
    const { calls, rerender } = show();
    await screen.findByLabelText("Sample invoice, page 1 of 1");
    rerender(<SamplePreview design="modern" accentColor="#3B4CCA" logo={LOGO} />);
    await waitFor(() => expect(asked(calls)).toHaveLength(2)); // Once, for having a logo at all.
    rerender(<SamplePreview design="modern" accentColor="#3B4CCA" logo={`${LOGO}AAAA`} />);
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS + 60));
    expect(asked(calls)).toHaveLength(2);
  });

  it("says so if it can't be read, and can try again", async () => {
    let broken = true;
    show({
      "POST /invoices/sample-preview": () =>
        broken ? { status: 500, body: { detail: "Something went wrong." } } : { body: SAMPLE },
    });
    expect(await screen.findByText("Couldn't load the preview.")).toBeTruthy();
    broken = false;
    screen.getByRole("button", { name: "Try again" }).click();
    expect(await screen.findByLabelText("Sample invoice, page 1 of 1")).toBeTruthy();
  });
});
