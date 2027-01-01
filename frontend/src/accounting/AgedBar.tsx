import { useState, type MouseEvent } from "react";
import { Bar, BarChart, Rectangle, Tooltip, XAxis, YAxis, type BarShapeProps } from "recharts";

import { ChartTooltip } from "../components/charts/ChartTooltip";
import { LATE_PARTS, type LatePart } from "../components/charts/lateParts";
import { price } from "../lib/money";
import type { AgedOrganization } from "./queries";

const HEIGHT = 10;
const RADIUS = 4;
/** The gap in the panel color between two parts. */
const GAP = 2;
/** The least length of a part with money in it, so it can be seen and pointed at. */
const LEAST = 4;
/** Enough for the domain to settle as small parts are lengthened. */
const ROUNDS = 8;

export type BarScale = {
  width: number;
  /** The money a full-width bar stands for. */
  domain: number;
};

/** An organization's parts in numbers, which are close enough for lengths at any size. */
function amounts(organization: AgedOrganization) {
  return LATE_PARTS.map((part) => Number(organization.parts[part.key]));
}

/** What each part is drawn as: its own amount, or the least length's worth, and its gap, if that's more. */
function drawn(values: number[], { width, domain }: BarScale) {
  let before = false;
  return values.map((value) => {
    if (value <= 0) return 0;
    const least = ((LEAST + (before ? GAP : 0)) * domain) / width;
    before = true;
    return Math.max(value, least);
  });
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/**
 * One scale for every row, so each bar's length is its total against the largest (J12). A part
 * drawn longer than its amount makes its bar longer, so the domain makes room for the longest.
 */
export function barScale(organizations: AgedOrganization[], width: number): BarScale {
  const rows = organizations.map(amounts);
  let domain = Math.max(1, ...rows.map(sum));
  for (let round = 0; round < ROUNDS && width > 0; round++) {
    const needed = Math.max(...rows.map((values) => sum(drawn(values, { width, domain }))));
    if (needed <= domain) break;
    domain = needed;
  }
  return { width, domain };
}

/** One part of a bar, after its gap, rounded at whichever end of the bar it makes. */
function partShape(key: LatePart, present: LatePart[]) {
  const gap = present.indexOf(key) > 0 ? GAP : 0;
  const left = present[0] === key ? RADIUS : 0;
  const right = present.at(-1) === key ? RADIUS : 0;
  return function PartShape({ x, y, width, height }: BarShapeProps) {
    if (!present.includes(key) || Number(width) <= gap) return null;
    return (
      <Rectangle
        x={Number(x) + gap}
        y={Number(y)}
        width={Number(width) - gap}
        height={Number(height)}
        radius={[left, right, right, left]}
        fill={LATE_PARTS.find((part) => part.key === key)!.color}
      />
    );
  };
}

function Tip({ active, organization }: { active?: boolean; organization: AgedOrganization }) {
  if (!active) return null;
  return (
    <ChartTooltip
      value={price(BigInt(organization.total))}
      label={
        <>
          <span className="block font-semibold text-ink">{organization.name}</span>
          <ul className="mt-1 w-52 text-ink">
            {LATE_PARTS.map((part) => (
              <li key={part.key} className="flex items-center gap-2">
                <span aria-hidden="true" className={`size-2.5 flex-none rounded-sm ${part.background}`} />
                <span className="flex-1">{part.name}</span>
                <span className="num">{price(BigInt(organization.parts[part.key]))}</span>
              </li>
            ))}
          </ul>
        </>
      }
    />
  );
}

/**
 * One organization's stacked bar, hidden from screen readers, because its row's cells say the same.
 * Its tooltip escapes the 10px chart, opening upward for a row in the window's lower half, so it
 * stays on screen.
 */
export function AgedBar({ organization, scale }: { organization: AgedOrganization; scale: BarScale }) {
  const [upward, setUpward] = useState(false);
  const values = amounts(organization);
  const lengths = drawn(values, scale);
  const present = LATE_PARTS.filter((_, index) => values[index] > 0).map((part) => part.key);
  const data = [Object.fromEntries(LATE_PARTS.map((part, index) => [part.key, lengths[index]]))];

  function chooseSide(event: MouseEvent<HTMLDivElement>) {
    setUpward(event.currentTarget.getBoundingClientRect().top > window.innerHeight / 2);
  }

  return (
    <div aria-hidden="true" className="h-2.5" onMouseEnter={chooseSide}>
      <BarChart
        layout="vertical"
        width={scale.width}
        height={HEIGHT}
        data={data}
        margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
        accessibilityLayer={false}
      >
        <XAxis type="number" domain={[0, scale.domain]} hide />
        <YAxis type="category" hide />
        <Tooltip
          content={<Tip organization={organization} />}
          cursor={false}
          isAnimationActive={false}
          allowEscapeViewBox={{ x: true, y: true }}
          reverseDirection={{ x: false, y: upward }}
          wrapperStyle={{ zIndex: 10 }}
        />
        {LATE_PARTS.map((part) => (
          <Bar
            key={part.key}
            dataKey={part.key}
            stackId="owed"
            barSize={HEIGHT}
            isAnimationActive={false}
            shape={partShape(part.key, present)}
          />
        ))}
      </BarChart>
    </div>
  );
}
