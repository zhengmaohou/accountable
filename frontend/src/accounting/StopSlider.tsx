import { format, parseISO } from "date-fns";

import { formatDate } from "../lib/dates";
import type { Stop } from "./queries";

/** Half the knob's width, which the ends of its travel stand in from the ends of the track. */
const KNOB = 10;

type Props = {
  stops: Stop[];
  /** The stop shown. */
  index: number;
  today: string;
  onChoose: (on: string) => void;
};

/** Where a stop's label goes: under its knob, but the two at the ends stay inside the track. */
function labelPlace(place: number, last: number) {
  if (place === 0) return { left: 0 };
  if (place === last) return { right: 0 };
  return { left: `calc(${KNOB}px + (100% - ${2 * KNOB}px) * ${place / last})`, transform: "translateX(-50%)" };
}

/**
 * A stop for each of the last 11 month ends, then today (Z7). The browser's own range input,
 * so the arrows, Home and End work, and a screen reader hears the stop's date (Z8).
 */
export function StopSlider({ stops, index, today, onChoose }: Props) {
  const last = stops.length - 1;
  const date = formatDate(stops[index].on);
  return (
    <div>
      <p className="font-semibold">
        As of {date}
        {stops[index].on === today && " (today)"}
      </p>
      <input
        type="range"
        aria-label="As of"
        aria-valuetext={date}
        min={0}
        max={last}
        step={1}
        value={index}
        onChange={(event) => onChoose(stops[Number(event.target.value)].on)}
        className="stop-slider mt-2"
      />
      {/* Set below the knob's focus ring, which reaches 4px past it. */}
      <div aria-hidden="true" className="relative mt-1.5 h-[18px] text-[13px] leading-[18px] text-muted">
        {stops.map((stop, place) => (
          <span key={stop.on} className="absolute" style={labelPlace(place, last)}>
            {stop.on === today ? "Today" : format(parseISO(stop.on), "MMM")}
          </span>
        ))}
      </div>
    </div>
  );
}
