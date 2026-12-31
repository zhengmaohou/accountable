import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import cases from "../../../shared/paper-cases.json";
import { Paper } from "./Paper";
import type { PaperItem, PaperPage } from "./queries";

// The same pages the backend's PDF drawer draws in its own test, so the two are held to one shape.
const PAGES = cases.pages as PaperPage[];
const LOGO = "data:image/png;base64,iVBORw0KGgo=";

function draw(pages: PaperPage[] = PAGES, logo: string | null = LOGO) {
  const { container } = render(<Paper pages={pages} logo={logo} label="Invoice INV-0042" />);
  return [...container.querySelectorAll("svg")];
}

function attributes(element: Element, names: string[]) {
  return names.map((name) => element.getAttribute(name));
}

function kind<Kind extends PaperItem["kind"]>(wanted: Kind) {
  return PAGES[0].items.filter((item): item is Extract<PaperItem, { kind: Kind }> => item.kind === wanted);
}

describe("the paper", () => {
  it("is a page the size the layout gives, scaled to fit its place with its shape kept", () => {
    const [page] = draw();
    expect(page.getAttribute("viewBox")).toBe("0 0 612 792");
    expect(page.getAttribute("aria-label")).toBe("Invoice INV-0042, page 1 of 1");
    expect(page.getAttribute("role")).toBeNull(); // Its text is read as text, not hidden behind one name.
  });

  it("draws each fill where the layout put it, in its color, with its corners", () => {
    const fills = [...draw()[0].querySelectorAll(":scope > rect")];
    expect(fills.map((fill) => attributes(fill, ["x", "y", "width", "height", "rx", "fill"]))).toEqual(
      kind("fill").map((item) => [item.x, item.y, item.width, item.height, item.radius, item.color].map(String)),
    );
    expect(fills[0].getAttribute("fill")).toBe("#FFFFFF");
  });

  it("draws each piece of text at its place, in its font, size and color", () => {
    const texts = [...draw()[0].querySelectorAll(":scope > text")] as SVGTextElement[];
    expect(texts.map((text) => text.textContent)).toEqual(kind("text").map((item) => item.text));
    expect(texts.map((text) => attributes(text, ["x", "y", "font-size", "fill"]))).toEqual(
      kind("text").map((item) => [item.x, item.y, item.size, item.color].map(String)),
    );
    expect(texts.map((text) => [text.style.fontFamily, text.style.fontWeight])).toEqual([
      ["var(--font-sans)", "600"],
      ["var(--font-serif)", "400"],
      ["var(--font-mono)", "500"],
    ]);
  });

  it("keeps text set from the right at its right edge", () => {
    const texts = [...draw()[0].querySelectorAll(":scope > text")];
    expect(texts.map((text) => text.getAttribute("text-anchor"))).toEqual(["start", "end", "end"]);
    expect(texts[1].getAttribute("x")).toBe("558");
  });

  it("sets text as the PDF does, with no kerning and no joined letters, so lines are as wide in both", () => {
    for (const text of draw()[0].querySelectorAll("text")) {
      expect((text as SVGTextElement).style.fontKerning).toBe("none");
      expect((text as SVGTextElement).style.fontVariantLigatures).toBe("none");
    }
  });

  it("shows markup exactly as typed, as text and never as markup", () => {
    const [text] = draw()[0].querySelectorAll(":scope > text");
    expect(text.textContent).toBe("<b>Plainsong</b> & Systems");
    expect(text.querySelector("b")).toBeNull();
    expect(text.innerHTML).toBe("&lt;b&gt;Plainsong&lt;/b&gt; &amp; Systems");
  });

  it("draws each rule from end to end, as thick as the layout says", () => {
    const rules = [...draw()[0].querySelectorAll(":scope > line")];
    expect(rules.map((rule) => attributes(rule, ["x1", "y1", "x2", "y2", "stroke-width", "stroke"]))).toEqual(
      kind("rule").map((item) => [item.x1, item.y1, item.x2, item.y2, item.width, item.color].map(String)),
    );
  });

  it("fits the logo inside its box, at the side the layout says, never stretched", () => {
    const [box] = kind("logo");
    const [logo] = draw()[0].querySelectorAll("image");
    expect(attributes(logo, ["x", "y", "width", "height", "href"])).toEqual([
      ...[box.x, box.y, box.width, box.height].map(String),
      LOGO,
    ]);
    expect(logo.getAttribute("preserveAspectRatio")).toBe("xMinYMid meet");
  });

  it.each([
    ["center", "xMidYMid meet"],
    ["right", "xMaxYMid meet"],
  ])("puts a logo at the %s of its box", (align, fit) => {
    const page = { ...PAGES[0], items: [{ ...kind("logo")[0], align }] } as PaperPage;
    expect(draw([page])[0].querySelector("image")?.getAttribute("preserveAspectRatio")).toBe(fit);
  });

  it("leaves the logo's box empty when there's no logo to show", () => {
    expect(draw(PAGES, null)[0].querySelector("image")).toBeNull();
  });

  it("draws the mark as a rounded outline with its word centered, turned about its center", () => {
    const [mark] = kind("mark");
    const [group] = draw()[0].querySelectorAll(":scope > g");
    expect(group.getAttribute("transform")).toBe(`rotate(${mark.degrees} ${mark.x} ${mark.y})`);

    const outline = group.querySelector("rect")!;
    expect(attributes(outline, ["x", "y", "width", "height", "rx", "stroke", "stroke-width", "fill"])).toEqual([
      ...[mark.x - mark.width / 2, mark.y - mark.height / 2, mark.width, mark.height, mark.radius].map(String),
      mark.color,
      String(mark.stroke),
      "none",
    ]);

    const word = group.querySelector("text")!;
    expect(word.textContent).toBe("OVERDUE");
    expect(attributes(word, ["text-anchor", "fill", "font-size", "letter-spacing"])).toEqual([
      "middle",
      mark.color,
      String(mark.size),
      String(mark.spacing),
    ]);
    // Half a letter's spacing to the right, because the last letter's spacing isn't part of the word.
    expect(Number(word.getAttribute("x"))).toBeCloseTo(mark.x + mark.spacing / 2);
    expect(Number(word.getAttribute("y"))).toBeCloseTo(mark.y + mark.size * 0.35);
    expect((word as SVGTextElement).style.fontWeight).toBe("600");
  });

  it("draws every item once, in the layout's order, and nothing of its own", () => {
    const drawn = [...draw()[0].children].map((element) => element.tagName);
    const tags = { fill: "rect", text: "text", rule: "line", logo: "image", mark: "g" };
    expect(drawn).toEqual(PAGES[0].items.map((item) => tags[item.kind]));
  });

  it("shows a long invoice's pages one under another, each numbered for screen readers", () => {
    const pages = draw([PAGES[0], { ...PAGES[0], items: PAGES[0].items.slice(0, 1) }, PAGES[0]]);
    expect(pages.map((page) => page.getAttribute("aria-label"))).toEqual([
      "Invoice INV-0042, page 1 of 3",
      "Invoice INV-0042, page 2 of 3",
      "Invoice INV-0042, page 3 of 3",
    ]);
    expect(pages[1].children.length).toBe(1);
    expect(pages[0].parentElement?.className).toContain("flex-col");
  });
});
