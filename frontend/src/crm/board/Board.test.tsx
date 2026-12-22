import { act, fireEvent, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { renderApp } from "../../test-utils";
import { STAGES, type Move } from "../deals";
import type { Deal, Stage } from "../queries";
import { Board } from "./Board";

const COLUMN_WIDTH = 100;
const CARD_HEIGHT = 80;
const GAP = 8;

function deal(id: number, stage: Stage, position: number): Deal {
  return {
    id,
    name: `Deal ${id}`,
    organization_id: null,
    organization_name: null,
    main_contact_id: null,
    main_contact_name: null,
    stage,
    value: 1000,
    probability: 40,
    expected_revenue: 400,
    close_date: "2026-12-01",
    position,
  };
}

const DEALS = [deal(1, "proposal", 0), deal(2, "proposal", 1), deal(3, "proposal", 2), deal(4, "new", 0)];

function placeInColumn(card: HTMLElement): number {
  return [...card.parentElement!.querySelectorAll("[data-deal-id]")].indexOf(card);
}

function columnLeft(element: HTMLElement): number {
  const section = element.closest<HTMLElement>("section[data-testid]")!;
  return STAGES.indexOf(section.dataset.testid!.replace("column-", "") as Stage) * COLUMN_WIDTH;
}

/** jsdom has no layout, so this gives the board six columns of evenly spaced cards. */
function layOutBoard() {
  const topOf = (element: HTMLElement) =>
    element.dataset.dealId ? placeInColumn(element) * (CARD_HEIGHT + GAP) + GAP : 0;
  vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
    return topOf(this);
  });
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(CARD_HEIGHT);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const element = this as HTMLElement;
    const width = COLUMN_WIDTH - GAP;
    const lifted = element.closest<HTMLElement>('[style*="position: fixed"]');
    if (lifted) {
      return new DOMRect(parseFloat(lifted.style.left), parseFloat(lifted.style.top), width, CARD_HEIGHT);
    }
    if (!element.closest("section[data-testid]")) return new DOMRect();
    const height = element.dataset.dealId ? CARD_HEIGHT : 600;
    return new DOMRect(columnLeft(element), topOf(element), width, height);
  });
}

function showBoard() {
  const onMove = vi.fn<(move: Move) => void>();
  renderApp(<Board deals={DEALS} today="2026-11-01" onMove={onMove} onAdd={() => undefined} />);
  return onMove;
}

function card(id: number) {
  return screen.getByRole("link", { name: new RegExp(`Deal ${id}`) });
}

/** dnd-kit measures and starts listening in timers, a tick after each event. */
function settleDndKit() {
  return act(() => new Promise((resolve) => setTimeout(resolve, 20)));
}

async function press(target: Element, ...codes: string[]) {
  for (const code of codes) {
    fireEvent.keyDown(target, { code });
    await settleDndKit();
  }
}

beforeEach(layOutBoard);

it("moves a card down its column with the keyboard", async () => {
  const onMove = showBoard();
  await press(card(1), "Space", "ArrowDown", "Space");
  expect(onMove.mock.calls).toEqual([[{ dealId: 1, stage: "proposal", beforeDealId: 3 }]]);
});

it("moves a card up its column with the keyboard", async () => {
  const onMove = showBoard();
  await press(card(3), "Space", "ArrowUp", "Space");
  expect(onMove.mock.calls).toEqual([[{ dealId: 3, stage: "proposal", beforeDealId: 2 }]]);
});

it("moves a card to the next column with the keyboard", async () => {
  const onMove = showBoard();
  await press(card(1), "Space", "ArrowRight", "Space");
  expect(onMove.mock.calls).toEqual([[{ dealId: 1, stage: "negotiation", beforeDealId: null }]]);
});

it("picks up whichever card is used, one after another", async () => {
  const onMove = showBoard();
  await press(card(1), "Space", "Escape");
  await press(card(4), "Space", "ArrowRight", "Space");
  expect(onMove.mock.calls).toEqual([[{ dealId: 4, stage: "qualified", beforeDealId: null }]]);
});

it("doesn't move a card that is put back where it was", async () => {
  const onMove = showBoard();
  await press(card(2), "Space", "ArrowDown", "ArrowUp", "Space");
  expect(onMove).not.toHaveBeenCalled();
});

it("leaves Enter free to open the deal", async () => {
  showBoard();
  await press(card(1), "Enter");
  expect(screen.getByRole("status").textContent).toBe("");
});

it("moves a card to another column with the pointer", async () => {
  const onMove = showBoard();
  fireEvent.pointerDown(card(4), { isPrimary: true, button: 0, clientX: 10, clientY: 10 });
  for (const clientX of [20, 60, 110]) {
    fireEvent.pointerMove(document, { clientX, clientY: 10 });
    await settleDndKit();
  }
  fireEvent.pointerUp(document);
  expect(onMove.mock.calls).toEqual([[{ dealId: 4, stage: "qualified", beforeDealId: null }]]);
});
