import type { CSSProperties } from "react";

import type { PaperFont, PaperItem, PaperPage } from "./queries";

// The fonts the layout names, as the app's own copies of the same typefaces the PDF carries.
const FACES: Record<PaperFont, { family: string; weight: number }> = {
  sans: { family: "var(--font-sans)", weight: 400 },
  "sans-semibold": { family: "var(--font-sans)", weight: 600 },
  serif: { family: "var(--font-serif)", weight: 400 },
  mono: { family: "var(--font-mono)", weight: 400 },
  "mono-medium": { family: "var(--font-mono)", weight: 500 },
};

// Where a logo of any shape sits in its box: at the side the layout says, halfway up, never stretched (B20).
const SIDES = { left: "xMinYMid meet", center: "xMidYMid meet", right: "xMaxYMid meet" };

/** How far under its outline's center a mark's word sits, as a share of its size, as the PDF sets it. */
const MARK_BASELINE = 0.35;

/** Set as the PDF sets it, with no kerning and no joined letters, so every line is as wide in both (IN20). */
function face(font: PaperFont): CSSProperties {
  const { family, weight } = FACES[font];
  return { fontFamily: family, fontWeight: weight, fontKerning: "none", fontVariantLigatures: "none" };
}

function Item({ item, logo }: { item: PaperItem; logo: string | null }) {
  switch (item.kind) {
    case "fill":
      return <rect x={item.x} y={item.y} width={item.width} height={item.height} rx={item.radius} fill={item.color} />;
    case "text":
      return (
        <text
          x={item.x}
          y={item.y}
          fontSize={item.size}
          fill={item.color}
          textAnchor={item.anchor}
          style={face(item.font)}
        >
          {item.text}
        </text>
      );
    case "rule":
      return <line x1={item.x1} y1={item.y1} x2={item.x2} y2={item.y2} stroke={item.color} strokeWidth={item.width} />;
    case "logo":
      return logo ? (
        <image
          href={logo}
          x={item.x}
          y={item.y}
          width={item.width}
          height={item.height}
          preserveAspectRatio={SIDES[item.align]}
        />
      ) : null;
    case "mark":
      return (
        <g transform={`rotate(${item.degrees} ${item.x} ${item.y})`}>
          <rect
            x={item.x - item.width / 2}
            y={item.y - item.height / 2}
            width={item.width}
            height={item.height}
            rx={item.radius}
            fill="none"
            stroke={item.color}
            strokeWidth={item.stroke}
          />
          <text
            // Half a letter's spacing to the right, because the last letter's spacing isn't part of the word.
            x={item.x + item.spacing / 2}
            y={item.y + item.size * MARK_BASELINE}
            fontSize={item.size}
            fill={item.color}
            textAnchor="middle"
            letterSpacing={item.spacing}
            style={face(item.font)}
          >
            {item.text}
          </text>
        </g>
      );
  }
}

type Props = {
  pages: PaperPage[];
  /** The company's logo, as an address a page can show, for the box the layout gives it. */
  logo: string | null;
  /** What the paper is, for screen readers, such as "Invoice INV-0042". */
  label: string;
};

/**
 * An invoice's paper, drawn from the pages the backend lays out (IN20). It decides nothing itself:
 * each page is a drawing the size of the page in points, scaled to its place, with every item put
 * where the layout says. The text is real text, so it can be selected and read aloud, and is set as
 * text, never as markup. The paper's colors come with the layout, so it's white with dark ink in both
 * modes, as the customer gets it, and only its shadow follows the theme.
 */
export function Paper({ pages, logo, label }: Props) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {pages.map((page, index) => (
        <svg
          key={index}
          viewBox={`0 0 ${page.width} ${page.height}`}
          aria-label={`${label}, page ${index + 1} of ${pages.length}`}
          className="block w-full shadow-(--shadow-tooltip)"
        >
          {page.items.map((item, at) => (
            <Item key={at} item={item} logo={logo} />
          ))}
        </svg>
      ))}
    </div>
  );
}

/** What a preview's place says when it can't be read, with a way to try again (IN20, N6). */
export function CouldntLoad({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="panel flex items-center justify-between gap-3 py-2 pr-2 pl-4">
      <p>Couldn't load the preview.</p>
      <button type="button" className="btn btn-secondary" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}
