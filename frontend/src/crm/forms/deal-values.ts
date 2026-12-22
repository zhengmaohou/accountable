import { z } from "zod";

import { todayIso } from "../../lib/dates";
import { isOpen } from "../deals";
import type { ContactRow, Deal, Meta, Stage } from "../queries";
import { link, mayStayBlank } from "./links";

const VALUE_MESSAGE = "Enter a whole number of dollars, zero or more";
const PROBABILITY_MESSAGE = "Enter a whole number from 0 to 100";

const FUTURE_CLOSE = "A won or lost deal can't have a close date in the future";

export function dealSchema(record?: Deal) {
  return z
    .object({
      name: z.string().trim().min(1, "Enter a name"),
      organization_id: link(mayStayBlank(record, "organization_id"), "Choose an organization"),
      main_contact_id: link(mayStayBlank(record, "main_contact_id"), "Choose a main contact"),
      stage: z.enum(["new", "qualified", "proposal", "negotiation", "won", "lost"]),
      value: z
        .string()
        .transform((text) => text.replace(/[$,\s]/g, ""))
        .pipe(z.string().regex(/^\d+$/, VALUE_MESSAGE))
        .transform(Number),
      probability: z
        .string()
        .trim()
        .regex(/^\d+$/, PROBABILITY_MESSAGE)
        .transform(Number)
        .pipe(z.number().max(100, PROBABILITY_MESSAGE)),
      close_date: z.string().min(1, "Choose a close date"),
    })
    .refine((deal) => isOpen(deal.stage) || deal.close_date <= todayIso(), {
      path: ["close_date"],
      message: FUTURE_CLOSE,
    });
}

/** What the form holds while it's being filled in. */
export type DealInput = z.input<ReturnType<typeof dealSchema>>;
/** What gets saved. */
export type DealOutput = z.output<ReturnType<typeof dealSchema>>;

export type DealDefaults = {
  defaultStage?: Stage;
  defaultOrganizationId?: number;
  defaultContactId?: number;
};

export function usualProbability(meta: Meta, stage: Stage) {
  return meta.stages.find((item) => item.key === stage)?.probability;
}

export function savedDealValues(record: Deal): DealInput {
  return {
    name: record.name,
    organization_id: record.organization_id,
    main_contact_id: record.main_contact_id,
    stage: record.stage,
    value: String(record.value),
    probability: String(record.probability),
    close_date: record.close_date,
  };
}

export function newDealValues(
  { defaultStage = "new", defaultOrganizationId, defaultContactId }: DealDefaults,
  meta: Meta,
  contacts: ContactRow[],
): DealInput {
  const contact = contacts.find((item) => item.id === defaultContactId);
  return {
    name: "",
    organization_id: defaultOrganizationId ?? contact?.organization_id ?? null,
    main_contact_id: defaultContactId ?? null,
    stage: defaultStage,
    value: "",
    probability: String(usualProbability(meta, defaultStage) ?? ""),
    close_date: isOpen(defaultStage) ? "" : todayIso(),
  };
}
