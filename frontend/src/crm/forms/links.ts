import { z } from "zod";

/** A picker's value: required, unless a delete left the link blank. */
export function link(blankAllowed: boolean, message: string) {
  return z
    .number()
    .nullable()
    .refine((id) => id !== null || blankAllowed, message);
}

/** A link that's set can't be cleared, but one left blank by a delete can stay blank. */
export function mayStayBlank<Link extends string>(record: Record<Link, number | null> | undefined, field: Link) {
  return record !== undefined && record[field] === null;
}

export function linkPlaceholder(blankAllowed: boolean, prompt: string) {
  return blankAllowed ? "None" : prompt;
}
