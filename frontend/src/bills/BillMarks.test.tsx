import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CategoryMark, StatusChip, headerMark, rowMark } from "./BillMarks";
import type { Bill } from "./queries";

const UNPAID: Bill = {
  id: 5,
  organization_id: 7,
  organization_name: "Lumen Stack",
  number: "LS-20418",
  bill_date: "2026-10-01",
  due_date: "2026-10-31",
  amount_cents: 125000,
  tax_cents: 11094,
  total_cents: 136094,
  category: "software",
  notes: null,
  paid_on: null,
};
const PAID: Bill = { ...UNPAID, paid_on: "2026-10-20" };

function icon(mark: { icon: React.ReactNode }) {
  const { container } = render(<>{mark.icon}</>);
  const drawn = container.querySelector("svg")!;
  return { name: drawn.getAttribute("class"), hidden: drawn.getAttribute("aria-hidden") };
}

describe("a bill's status chip", () => {
  it.each([
    ["unpaid", "Unpaid", "bg-chip-info"],
    ["overdue", "Overdue", "bg-chip-alert"],
    ["paid", "Paid", "bg-sea-green"],
  ] as const)("says a bill that's %s is %s, in the tone agreed for it", (status, words, tone) => {
    render(<StatusChip status={status} />);
    const chip = screen.getByText(words);
    expect(chip.className).toContain(tone);
    expect(chip.className).toContain("rounded-full");
  });
});

describe("a category", () => {
  it("shows as a dot in its color before its name, and never as a chip", () => {
    render(<CategoryMark category="travel" />);
    const name = screen.getByText("Travel");
    const dot = name.querySelector("span")!;
    expect(dot.style.background).toBe("var(--color-raspberry)");
    expect(dot.getAttribute("aria-hidden")).toBe("true");
    expect(dot.className).toContain("size-2");
    expect(name.className).not.toMatch(/\bbg-/);
  });

  it("has a color of its own for each of the six", () => {
    const colors = (["software", "contractors", "travel", "office", "marketing", "other"] as const).map((category) => {
      const { container, unmount } = render(<CategoryMark category={category} />);
      const color = container.querySelector<HTMLElement>("[aria-hidden]")!.style.background;
      unmount();
      return color;
    });
    expect(new Set(colors).size).toBe(6);
  });
});

describe("the mark on a bill's row", () => {
  it("is Mark paid for an unpaid bill, named with its number and supplier, with a circled tick", () => {
    const mark = vi.fn();
    const extra = rowMark(UNPAID, mark);
    expect(extra.name).toBe("Mark LS-20418 from Lumen Stack paid");
    expect(icon(extra)).toEqual({ name: expect.stringContaining("lucide-circle-check"), hidden: "true" });
    extra.onClick();
    expect(mark).toHaveBeenCalledWith(5, true);
  });

  it("is Mark unpaid for a paid bill, with an undo arrow", () => {
    const mark = vi.fn();
    const extra = rowMark(PAID, mark);
    expect(extra.name).toBe("Mark LS-20418 from Lumen Stack unpaid");
    expect(icon(extra)).toEqual({ name: expect.stringContaining("lucide-undo-2"), hidden: "true" });
    extra.onClick();
    expect(mark).toHaveBeenCalledWith(5, false);
  });
});

describe("the mark on a bill's page", () => {
  it("is Mark paid for an unpaid bill and Mark unpaid for a paid one, with the same icons", () => {
    const mark = vi.fn();
    const paying = headerMark(UNPAID, mark, false);
    const undoing = headerMark(PAID, mark, false);
    expect([paying.label, undoing.label]).toEqual(["Mark paid", "Mark unpaid"]);
    expect(icon(paying).name).toContain("lucide-circle-check");
    expect(icon(undoing).name).toContain("lucide-undo-2");

    paying.onClick();
    undoing.onClick();
    expect(mark.mock.calls).toEqual([
      [5, true],
      [5, false],
    ]);
  });

  it("is held back while a mark is on its way", () => {
    expect(headerMark(UNPAID, vi.fn(), true).pending).toBe(true);
    expect(headerMark(UNPAID, vi.fn(), false).pending).toBe(false);
  });
});
