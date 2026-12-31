import { format, lastDayOfMonth, parseISO } from "date-fns";

export function formatDate(value: string): string {
  return format(parseISO(value), "MMM d, yyyy");
}

export function formatShortDate(value: string): string {
  return format(parseISO(value), "MMM d");
}

/** The month a key such as 2026-12 names, with its year: December 2026. */
export function formatMonth(key: string): string {
  return format(parseISO(`${key}-01`), "MMMM yyyy");
}

/** The last day of the month a key such as 2026-12 names, as a plain date. */
export function lastDayOf(key: string): string {
  return todayIso(lastDayOfMonth(parseISO(`${key}-01`)));
}

export function formatDateTime(value: string): string {
  return format(parseISO(value), "MMM d, h:mm a");
}

/** Today as a plain date, in the computer's own time zone. */
export function todayIso(now: Date = new Date()): string {
  return format(now, "yyyy-MM-dd");
}
