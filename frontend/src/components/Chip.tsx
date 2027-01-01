import type { ReactNode } from "react";

const TONES = {
  seaGreen: "bg-sea-green text-midnight",
  marigold: "bg-marigold text-midnight",
  coral: "bg-coral text-midnight",
  info: "bg-chip-info text-white",
  won: "bg-ink text-on-won",
  alert: "bg-chip-alert text-white",
  quiet: "bg-page text-muted",
  archived: "bg-archived text-ink",
};

export type ChipTone = keyof typeof TONES;

/** Sets its own font, because a chip can sit in a cell of figures, which is in JetBrains Mono. */
export function Chip({ tone, children }: { tone: ChipTone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex h-[22px] items-center rounded-full px-2.5 font-sans text-[13px] leading-[18px] font-semibold whitespace-nowrap ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}
