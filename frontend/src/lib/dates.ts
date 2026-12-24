import { format, parseISO } from "date-fns";

export function formatDate(value: string): string {
  return format(parseISO(value), "MMM d, yyyy");
}

export function formatShortDate(value: string): string {
  return format(parseISO(value), "MMM d");
}

export function formatDateTime(value: string): string {
  return format(parseISO(value), "MMM d, h:mm a");
}

let teamTimeZone: string | undefined;

/** Called with each `GET /me`, which is where the team's time zone comes from. */
export function setTeamTimeZone(zone: string) {
  teamTimeZone = zone;
}

/**
 * Today as a plain date, in the team's time zone. Until that's known it's the date in the
 * browser's own zone, so nothing should show it before `GET /me` has answered.
 */
export function todayIso(now: Date = new Date()): string {
  // Swedish dates are written the way a plain date is, year first.
  return new Intl.DateTimeFormat("sv-SE", { timeZone: teamTimeZone }).format(now);
}
