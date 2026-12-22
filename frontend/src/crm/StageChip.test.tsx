import { cleanup, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Stage, Status } from "./queries";
import { StageChip, StatusChip } from "./StageChip";

const STAGE_LABELS: [Stage, string][] = [
  ["new", "New"],
  ["qualified", "Qualified"],
  ["proposal", "Proposal"],
  ["negotiation", "Negotiation"],
  ["won", "Won"],
  ["lost", "Lost"],
];

const STATUS_LABELS: [Status, string][] = [
  ["lead", "Lead"],
  ["qualified", "Qualified"],
  ["customer", "Customer"],
];

describe("chips", () => {
  it.each(STAGE_LABELS)("names the %s stage", (stage, label) => {
    render(<StageChip stage={stage} />);
    expect(screen.getByText(label)).toBeTruthy();
  });

  it.each(STATUS_LABELS)("names the %s status", (status, label) => {
    render(<StatusChip status={status} />);
    expect(screen.getByText(label)).toBeTruthy();
  });

  it("give every stage a look of its own, and every status too", () => {
    render(STAGE_LABELS.map(([stage]) => <StageChip key={stage} stage={stage} />));
    expect(new Set(STAGE_LABELS.map(([, label]) => screen.getByText(label).className)).size).toBe(6);
    cleanup();
    render(STATUS_LABELS.map(([status]) => <StatusChip key={status} status={status} />));
    expect(new Set(STATUS_LABELS.map(([, label]) => screen.getByText(label).className)).size).toBe(3);
  });
});
