import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { z } from "zod";

import { api, picture } from "../lib/api";
import { todayIso } from "../lib/dates";
import { parseSignedPrice, priceText } from "../lib/money";
import { KEPT_UNTIL_IT_CHANGES, useWrite, type Person } from "../lib/records";
import { EMAIL_MESSAGE, isEmail } from "../lib/validate";

/** The company settings (B1), as GET and PATCH /settings reply. The rate is text, such as "8.875" (B7). */
export type CompanySettings = {
  company_name: string | null;
  address: string | null;
  email: string | null;
  phone: string | null;
  tax_label: string | null;
  tax_rate: string;
  payment_terms_days: number;
  quote_prefix: string;
  invoice_prefix: string;
  /** How the company's quotes and invoices look (B18). */
  design: Design;
  accent_color: string;
  /** Which logo is saved, never its bytes, or null with no logo (B20). */
  logo: LogoInfo | null;
  /** The cash at the start of its date, in whole cents. Both are null, or neither is (B22). */
  opening_balance_cents: number | null;
  opening_balance_on: string | null;
  updated_at: string;
  /** Nobody, until someone saves them (B9, B13). */
  updated_by: Person | null;
};

export type Design = "classic" | "modern" | "minimal";
export type LogoInfo = { type: string; fingerprint: string };

/** The three designs, each with a line saying what it looks like (IN21). */
export const DESIGNS: { key: Design; name: string; look: string }[] = [
  { key: "classic", name: "Classic", look: "A letterhead, with Invoice in a serif." },
  { key: "modern", name: "Modern", look: "A band of your color across the top." },
  { key: "minimal", name: "Minimal", look: "Wide margins, with no lines or fills." },
];

/** What a save sends. The logo goes only when it was changed: a file as base64 text, or null to remove it (B20). */
export type SettingsRequest = Omit<CompanySettings, "updated_at" | "updated_by" | "logo"> & {
  logo?: { data: string } | null;
};

const SETTINGS_KEY = ["settings"];

export function useCompanySettings() {
  return useQuery({ queryKey: SETTINGS_KEY, queryFn: () => api<CompanySettings>("/settings") });
}

/**
 * Reads the settings as the newest reply left them. A reply goes where the pages read from at
 * once, and a page is told a moment later, so the settings a page was last handed can be older
 * than a save of its own that has just come back.
 */
export function useNewestSettings() {
  const client = useQueryClient();
  return useCallback(() => client.getQueryData<CompanySettings>(SETTINGS_KEY), [client]);
}

/** Saves the whole form. The reply shows at once, before everything is read again. */
export function useSaveSettings() {
  const client = useQueryClient();
  return useWrite(async (values: SettingsRequest) => {
    const saved = await api<CompanySettings>("/settings", { method: "PATCH", body: values });
    client.setQueryData(SETTINGS_KEY, saved);
    return saved;
  });
}

/**
 * The saved logo as an address a page can show, or null with none or while it's on its way. It's kept
 * under its fingerprint, so it's fetched once and again only when the logo changes, not after every save.
 */
export function useLogo(logo: LogoInfo | null | undefined): string | null {
  const fetched = useQuery({
    queryKey: [...SETTINGS_KEY, "logo", logo?.fingerprint],
    queryFn: () => picture("/settings/logo"),
    enabled: logo != null,
    staleTime: Infinity,
    meta: KEPT_UNTIL_IT_CHANGES,
  });
  return logo ? (fetched.data ?? null) : null;
}

// The backend checks the same rules, from the same cases in shared/settings-cases.json, and has the last word (B5).

export const COMPANY_NAME_MESSAGE = "Enter the company name";
export const RATE_RANGE_MESSAGE = "Enter a rate from 0 to 100%";
export const RATE_DECIMALS_MESSAGE = "Use at most three decimal places";
export const PAYMENT_TERMS_MESSAGE = "Enter a whole number of days from 0 to 365";
export const QUOTE_PREFIX_BLANK_MESSAGE = "Enter a prefix, such as QT-";
export const INVOICE_PREFIX_BLANK_MESSAGE = "Enter a prefix, such as INV-";
export const PREFIX_CHARACTERS_MESSAGE = "Use up to 10 letters, digits and hyphens";
export const CLASH_MESSAGE = "Clashes with the quote prefix. Neither can start with the other, ignoring capitals";
export const ACCENT_COLOR_MESSAGE = "Enter a color such as #3B4CCA";
export const TOO_LIGHT_MESSAGE = "Choose a darker color. This one would be hard to read on white";
export const NOT_A_PICTURE_MESSAGE = "Choose a PNG or JPEG image";
export const LOGO_TOO_BIG_MESSAGE = "Keep the logo to 1 MB or less";
export const OPENING_BALANCE_MESSAGE = "Enter an amount in dollars and cents, such as 49.50";
export const OPENING_BALANCE_LIMIT_MESSAGE = "Keep the opening balance between -$1 billion and $1 billion";
export const OPENING_BALANCE_BLANK_MESSAGE = "Enter the opening balance";
export const OPENING_BALANCE_DATE_BLANK_MESSAGE = "Enter the date of the opening balance";
export const OPENING_BALANCE_DATE_IN_FUTURE_MESSAGE = "The balance date can't be in the future";

// Digits with an optional point, and at least one digit: 8.875, 8, .5 or 5.
const RATE_DIGITS = /^(?=\.?\d)(\d*)(?:\.(\d*))?$/;
const MAX_DECIMAL_PLACES = 3;
const PREFIX = /^[A-Za-z0-9-]{1,10}$/;
const MAX_PAYMENT_TERMS = 365;
// Nothing but # and six hex digits (B19).
const ACCENT_COLOR = /^#[0-9A-Fa-f]{6}$/;
// The usual minimum for small text. The designs set text in the accent color on white, and white text on it.
const MIN_CONTRAST = 4.5;
const MAX_LOGO_BYTES = 1_048_576;
// $1 billion either side of zero, in whole cents (B4).
const MAX_OPENING_BALANCE_CENTS = 100_000_000_000;
const LOGO_TYPES = ["image/png", "image/jpeg"];

/**
 * What's wrong with a typed tax rate, if anything. It's read from the digits, never
 * through Number(), so 8.875 can't become a binary fraction on the way (B7).
 */
export function taxRateProblem(text: string): string | undefined {
  const match = RATE_DIGITS.exec(text.trim());
  if (!match) return RATE_RANGE_MESSAGE;
  const whole = match[1].replace(/^0+/, "");
  const places = (match[2] ?? "").replace(/0+$/, "");
  // Up to two digits is under 100, and the only rate with three is exactly 100.
  const inRange = whole.length < 3 || (whole === "100" && places === "");
  if (!inRange) return RATE_RANGE_MESSAGE;
  if (places.length > MAX_DECIMAL_PLACES) return RATE_DECIMALS_MESSAGE;
  return undefined;
}

export function paymentTermsProblem(text: string): string | undefined {
  const days = text.trim();
  return /^\d{1,3}$/.test(days) && Number(days) <= MAX_PAYMENT_TERMS ? undefined : PAYMENT_TERMS_MESSAGE;
}

export function prefixProblem(text: string, blankMessage: string): string | undefined {
  const prefix = text.trim();
  if (prefix === "") return blankMessage;
  return PREFIX.test(prefix) ? undefined : PREFIX_CHARACTERS_MESSAGE;
}

/** Whether a quote's number and an invoice's could ever be the same (B6). */
export function prefixesClash(quote: string, invoice: string): boolean {
  const [q, i] = [quote.trim().toLowerCase(), invoice.trim().toLowerCase()];
  return q.startsWith(i) || i.startsWith(q);
}

/** How much light one of a color's three channels gives, as the Web Content Accessibility Guidelines work it out. */
function light(channel: number): number {
  const share = channel / 255;
  return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
}

/**
 * A color's contrast against white, from 1 for white itself to 21 for black. The color is # and six hex
 * digits. The backend does the same sum, and both run the cases in shared/settings-cases.json (B19).
 */
export function contrastOnWhite(color: string): number {
  const [red, green, blue] = [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16));
  return 1.05 / (0.2126 * light(red) + 0.7152 * light(green) + 0.0722 * light(blue) + 0.05);
}

/** What's wrong with a typed or picked accent color, if anything (B19). */
export function accentColorProblem(text: string): string | undefined {
  const color = text.trim();
  if (!ACCENT_COLOR.test(color)) return ACCENT_COLOR_MESSAGE;
  return contrastOnWhite(color) < MIN_CONTRAST ? TOO_LIGHT_MESSAGE : undefined;
}

/**
 * What's wrong with a file chosen as the logo, if anything, so most mistakes show without a trip to the
 * backend, which checks the bytes themselves and has the last word (B20).
 */
export function logoFileProblem(file: File): string | undefined {
  if (!LOGO_TYPES.includes(file.type)) return NOT_A_PICTURE_MESSAGE;
  return file.size > MAX_LOGO_BYTES ? LOGO_TOO_BIG_MESSAGE : undefined;
}

/** What's wrong with a typed opening balance, if anything. With no date it can be blank (B22). */
function openingBalanceProblem(text: string, on: string): string | undefined {
  if (text.trim() === "") return on === "" ? undefined : OPENING_BALANCE_BLANK_MESSAGE;
  const cents = parseSignedPrice(text);
  if (cents === null) return OPENING_BALANCE_MESSAGE;
  return Math.abs(cents) > MAX_OPENING_BALANCE_CENTS ? OPENING_BALANCE_LIMIT_MESSAGE : undefined;
}

/** What's wrong with the opening balance's date, if anything. With no balance it can be blank (B22). */
function openingBalanceDateProblem(on: string, balance: string, today: string): string | undefined {
  if (on === "") return balance.trim() === "" ? undefined : OPENING_BALANCE_DATE_BLANK_MESSAGE;
  return on > today ? OPENING_BALANCE_DATE_IN_FUTURE_MESSAGE : undefined;
}

/** A file chosen as the logo and not yet saved: its name, and its bytes as an address a page can show. */
export type ChosenLogo = { name: string; address: string };
/** What the form will do about the logo: leave the saved one, take it away, or save a chosen file (B20). */
export type LogoChoice = "keep" | "remove" | ChosenLogo;

/** The form's boxes, all text as typed, so nothing is rounded or reformatted while it's edited. */
export type SettingsValues = {
  company_name: string;
  address: string;
  email: string;
  phone: string;
  tax_label: string;
  tax_rate: string;
  payment_terms_days: string;
  quote_prefix: string;
  invoice_prefix: string;
  design: Design;
  accent_color: string;
  logo: LogoChoice;
  opening_balance_cents: string;
  opening_balance_on: string;
};

type Problems = Partial<Record<keyof SettingsValues, string>>;

/** Every field's message at once, the clash included, as the backend would give them (B4 to B6, B22). */
export function settingsProblems(values: SettingsValues, today: string = todayIso()): Problems {
  const email = values.email.trim();
  const problems: Problems = {
    company_name: values.company_name.trim() === "" ? COMPANY_NAME_MESSAGE : undefined,
    email: email === "" || isEmail(email) ? undefined : EMAIL_MESSAGE,
    tax_rate: taxRateProblem(values.tax_rate),
    payment_terms_days: paymentTermsProblem(values.payment_terms_days),
    quote_prefix: prefixProblem(values.quote_prefix, QUOTE_PREFIX_BLANK_MESSAGE),
    invoice_prefix: prefixProblem(values.invoice_prefix, INVOICE_PREFIX_BLANK_MESSAGE),
    accent_color: accentColorProblem(values.accent_color),
    opening_balance_cents: openingBalanceProblem(values.opening_balance_cents, values.opening_balance_on),
    opening_balance_on: openingBalanceDateProblem(values.opening_balance_on, values.opening_balance_cents, today),
  };
  const bothFine = !problems.quote_prefix && !problems.invoice_prefix;
  if (bothFine && prefixesClash(values.quote_prefix, values.invoice_prefix)) problems.invoice_prefix = CLASH_MESSAGE;
  return problems;
}

export const settingsSchema = z
  .object({
    company_name: z.string(),
    address: z.string(),
    email: z.string(),
    phone: z.string(),
    tax_label: z.string(),
    tax_rate: z.string(),
    payment_terms_days: z.string(),
    quote_prefix: z.string(),
    invoice_prefix: z.string(),
    design: z.enum(["classic", "modern", "minimal"]),
    accent_color: z.string(),
    logo: z.custom<LogoChoice>(),
    opening_balance_cents: z.string(),
    opening_balance_on: z.string(),
  })
  .superRefine((values, context) => {
    for (const [field, message] of Object.entries(settingsProblems(values))) {
      if (message) context.addIssue({ code: "custom", path: [field], message });
    }
  });

export function toForm(settings: CompanySettings): SettingsValues {
  return {
    company_name: settings.company_name ?? "",
    address: settings.address ?? "",
    email: settings.email ?? "",
    phone: settings.phone ?? "",
    tax_label: settings.tax_label ?? "",
    tax_rate: settings.tax_rate,
    payment_terms_days: String(settings.payment_terms_days),
    quote_prefix: settings.quote_prefix,
    invoice_prefix: settings.invoice_prefix,
    design: settings.design,
    accent_color: settings.accent_color,
    logo: "keep",
    opening_balance_cents: settings.opening_balance_cents === null ? "" : priceText(settings.opening_balance_cents),
    opening_balance_on: settings.opening_balance_on ?? "",
  };
}

function blankToNull(text: string): string | null {
  return text.trim() || null;
}

/** The logo as a save sends it: nothing to keep the saved one, null to remove it, or the chosen file as base64 text. */
function logoToSend(logo: LogoChoice): Pick<SettingsRequest, "logo"> {
  if (logo === "keep") return {};
  if (logo === "remove") return { logo: null };
  return { logo: { data: logo.address.slice(logo.address.indexOf(",") + 1) } };
}

/** The rate goes as the typed text, so it reaches the backend exactly as typed (B7). */
export function toRequest(values: SettingsValues): SettingsRequest {
  return {
    company_name: values.company_name.trim(),
    address: blankToNull(values.address),
    email: blankToNull(values.email),
    phone: blankToNull(values.phone),
    tax_label: blankToNull(values.tax_label),
    tax_rate: values.tax_rate.trim(),
    payment_terms_days: Number(values.payment_terms_days.trim()),
    quote_prefix: values.quote_prefix.trim(),
    invoice_prefix: values.invoice_prefix.trim(),
    design: values.design,
    accent_color: values.accent_color.trim().toUpperCase(),
    ...logoToSend(values.logo),
    opening_balance_cents: parseSignedPrice(values.opening_balance_cents),
    opening_balance_on: blankToNull(values.opening_balance_on),
  };
}
