import { describe, expect, it } from "vitest";

import cases from "../../../shared/settings-cases.json";
import {
  ACCENT_COLOR_MESSAGE,
  CLASH_MESSAGE,
  COMPANY_NAME_MESSAGE,
  INVOICE_PREFIX_BLANK_MESSAGE,
  OPENING_BALANCE_BLANK_MESSAGE,
  OPENING_BALANCE_DATE_BLANK_MESSAGE,
  OPENING_BALANCE_DATE_IN_FUTURE_MESSAGE,
  OPENING_BALANCE_LIMIT_MESSAGE,
  OPENING_BALANCE_MESSAGE,
  PAYMENT_TERMS_MESSAGE,
  PREFIX_CHARACTERS_MESSAGE,
  QUOTE_PREFIX_BLANK_MESSAGE,
  RATE_DECIMALS_MESSAGE,
  RATE_RANGE_MESSAGE,
  TOO_LIGHT_MESSAGE,
  accentColorProblem,
  contrastOnWhite,
  logoFileProblem,
  paymentTermsProblem,
  prefixProblem,
  prefixesClash,
  settingsProblems,
  toForm,
  toRequest,
  taxRateProblem,
  type CompanySettings,
  type SettingsValues,
} from "./settings";

const RATE_MESSAGES: Record<string, string> = { range: RATE_RANGE_MESSAGE, decimals: RATE_DECIMALS_MESSAGE };
const PREFIX_MESSAGES: Record<string, string> = {
  blank: QUOTE_PREFIX_BLANK_MESSAGE,
  characters: PREFIX_CHARACTERS_MESSAGE,
};

const ACCEPTED_RATES = cases.tax_rates.accepted.map(([typed]) => String(typed));
const REFUSED_RATES = cases.tax_rates.refused as [string, string][];
const ACCEPTED_PREFIXES = cases.prefixes.accepted.map(([typed]) => typed);
const REFUSED_PREFIXES = cases.prefixes.refused as [string, string][];
const CLASHES = cases.clashes as [string, string, boolean][];
const COLOR_MESSAGES: Record<string, string> = { color: ACCENT_COLOR_MESSAGE, light: TOO_LIGHT_MESSAGE };
const ACCEPTED_COLORS = cases.accent_colors.accepted as [string, string][];
const REFUSED_COLORS = cases.accent_colors.refused as [string, string][];
const ACCEPTED_BALANCES = cases.opening_balances.accepted as [string, number][];
const REFUSED_BALANCES = cases.opening_balances.refused as [string, string, unknown][];
const BALANCE_MESSAGES: Record<string, string> = {
  unreadable: OPENING_BALANCE_MESSAGE,
  limit: OPENING_BALANCE_LIMIT_MESSAGE,
};
const PAIRS = cases.opening_balance_pairs.cases as [number | null, string | null, Record<string, string>][];
const PAIR_MESSAGES: Record<string, Record<string, string>> = {
  opening_balance_cents: { blank: OPENING_BALANCE_BLANK_MESSAGE },
  opening_balance_on: { blank: OPENING_BALANCE_DATE_BLANK_MESSAGE, future: OPENING_BALANCE_DATE_IN_FUTURE_MESSAGE },
};
const CONTRASTS = cases.accent_colors.contrasts as [string, string][];

const FILLED: SettingsValues = {
  company_name: "Plainsong Systems",
  address: "48 Orchard Row, Suite 210\nBrooklyn, NY 11201",
  email: "accounts@plainsong.example",
  phone: "(718) 555-0142",
  tax_label: "Sales tax",
  tax_rate: "8.875",
  payment_terms_days: "30",
  quote_prefix: "QT-",
  invoice_prefix: "INV-",
  design: "modern",
  accent_color: "#3B4CCA",
  logo: "keep",
  opening_balance_cents: "45000.00",
  opening_balance_on: "2025-11-01",
};

describe("the tax rate", () => {
  it.each(ACCEPTED_RATES)("accepts %j, as the backend does", (typed) => {
    expect(taxRateProblem(typed)).toBeUndefined();
  });

  it.each(REFUSED_RATES)("refuses %j with the backend's message for %s", (typed, message) => {
    expect(taxRateProblem(typed)).toBe(RATE_MESSAGES[message]);
  });
});

describe("the payment terms", () => {
  it.each(["0", "30", "365", " 45 "])("accepts %j days", (days) => {
    expect(paymentTermsProblem(days)).toBeUndefined();
  });

  it.each(["-1", "366", "400", "30.5", "", "thirty", "1e2"])("refuses %j days", (days) => {
    expect(paymentTermsProblem(days)).toBe(PAYMENT_TERMS_MESSAGE);
  });
});

describe("a prefix", () => {
  it.each(ACCEPTED_PREFIXES)("accepts %j, as the backend does", (typed) => {
    expect(prefixProblem(typed, QUOTE_PREFIX_BLANK_MESSAGE)).toBeUndefined();
  });

  it.each(REFUSED_PREFIXES)("refuses %j with the backend's message for %s", (typed, message) => {
    expect(prefixProblem(typed, QUOTE_PREFIX_BLANK_MESSAGE)).toBe(PREFIX_MESSAGES[message]);
  });

  it("names the invoice's own example when the invoice prefix is blank", () => {
    expect(prefixProblem("", INVOICE_PREFIX_BLANK_MESSAGE)).toBe("Enter a prefix, such as INV-");
  });

  it.each(CLASHES)("with a quote prefix of %j and an invoice prefix of %j, clashes: %s", (quote, invoice, clash) => {
    expect(prefixesClash(quote, invoice)).toBe(clash);
    expect(prefixesClash(invoice, quote)).toBe(clash);
  });
});

describe("the whole form's checks", () => {
  it("finds nothing wrong with the sample company", () => {
    expect(Object.values(settingsProblems(FILLED)).filter(Boolean)).toEqual([]);
  });

  it("gives every bad field its message at once", () => {
    const problems = settingsProblems({
      ...FILLED,
      company_name: " ",
      email: "accounts",
      tax_rate: "150",
      payment_terms_days: "400",
      quote_prefix: "QT_",
    });
    expect(problems).toMatchObject({
      company_name: COMPANY_NAME_MESSAGE,
      email: "Enter a valid email address",
      tax_rate: RATE_RANGE_MESSAGE,
      payment_terms_days: PAYMENT_TERMS_MESSAGE,
      quote_prefix: PREFIX_CHARACTERS_MESSAGE,
    });
  });

  it("puts a clash on the invoice prefix", () => {
    expect(settingsProblems({ ...FILLED, invoice_prefix: "qt-" }).invoice_prefix).toBe(CLASH_MESSAGE);
  });

  it("leaves the blank optional fields alone", () => {
    const problems = settingsProblems({ ...FILLED, address: "", email: "", phone: "", tax_label: "" });
    expect(Object.values(problems).filter(Boolean)).toEqual([]);
  });
});

describe("what a save sends", () => {
  it("sends the rate as the typed text, without the spaces at its ends", () => {
    expect(toRequest({ ...FILLED, tax_rate: " 8.8750 " }).tax_rate).toBe("8.8750");
  });

  it("sends the payment terms as a number", () => {
    expect(toRequest({ ...FILLED, payment_terms_days: " 45 " }).payment_terms_days).toBe(45);
  });

  it("sends blank optional fields as null, and keeps the address's lines", () => {
    const sent = toRequest({ ...FILLED, email: "  ", phone: "", tax_label: " " });
    expect([sent.email, sent.phone, sent.tax_label]).toEqual([null, null, null]);
    expect(sent.address).toBe("48 Orchard Row, Suite 210\nBrooklyn, NY 11201");
  });

  it("fills the form from settings nobody has saved, with blanks for what isn't there", () => {
    const settings: CompanySettings = {
      company_name: null,
      address: null,
      email: null,
      phone: null,
      tax_label: "Sales tax",
      tax_rate: "0",
      payment_terms_days: 30,
      quote_prefix: "QT-",
      invoice_prefix: "INV-",
      design: "classic",
      accent_color: "#073B4C",
      logo: null,
      opening_balance_cents: null,
      opening_balance_on: null,
      updated_at: "2026-11-05T14:03:00Z",
      updated_by: null,
    };
    expect(toForm(settings)).toEqual({
      company_name: "",
      address: "",
      email: "",
      phone: "",
      tax_label: "Sales tax",
      tax_rate: "0",
      payment_terms_days: "30",
      quote_prefix: "QT-",
      invoice_prefix: "INV-",
      design: "classic",
      accent_color: "#073B4C",
      logo: "keep",
      opening_balance_cents: "",
      opening_balance_on: "",
    });
  });
});

describe("the accent color", () => {
  it.each(ACCEPTED_COLORS)("accepts %j and sends it as %s, as the backend keeps it", (typed, kept) => {
    expect(accentColorProblem(typed)).toBeUndefined();
    expect(toRequest({ ...FILLED, accent_color: typed }).accent_color).toBe(kept);
  });

  it.each(REFUSED_COLORS)("refuses %j with the backend's message for %s", (typed, message) => {
    expect(accentColorProblem(typed)).toBe(COLOR_MESSAGES[message]);
    expect(settingsProblems({ ...FILLED, accent_color: typed }).accent_color).toBe(COLOR_MESSAGES[message]);
  });

  it.each(CONTRASTS)("works out %s against white as %s to 1, as the backend does", (color, contrast) => {
    expect(contrastOnWhite(color).toFixed(2)).toBe(contrast);
  });
});

describe("a file chosen as the logo", () => {
  const ONE_MB = 1_048_576;

  function file(type: string, bytes = 10, name = "logo.png") {
    return new File([new Uint8Array(bytes)], name, { type });
  }

  it.each(["image/png", "image/jpeg"])("is fine as %s of up to 1 MB", (type) => {
    expect(logoFileProblem(file(type))).toBeUndefined();
    expect(logoFileProblem(file(type, ONE_MB))).toBeUndefined();
  });

  it("is refused a byte over 1 MB", () => {
    expect(logoFileProblem(file("image/png", ONE_MB + 1))).toBe("Keep the logo to 1 MB or less");
  });

  it.each(["image/svg+xml", "image/gif", "text/plain", "application/pdf", ""])(
    "is refused as %j, whatever its name says",
    (type) => {
      expect(logoFileProblem(file(type))).toBe("Choose a PNG or JPEG image");
    },
  );
});

describe("the logo in what a save sends", () => {
  it("is left out when it hasn't been touched, so the saved one stays", () => {
    expect("logo" in toRequest(FILLED)).toBe(false);
  });

  it("is null when it's been removed", () => {
    expect(toRequest({ ...FILLED, logo: "remove" }).logo).toBeNull();
  });

  it("is the chosen file as base64 text, without the start of its address", () => {
    const chosen = { name: "logo.png", address: "data:image/png;base64,iVBORw0KGgo=" };
    expect(toRequest({ ...FILLED, logo: chosen }).logo).toEqual({ data: "iVBORw0KGgo=" });
  });

  it("sends the design as chosen", () => {
    expect(toRequest({ ...FILLED, design: "minimal" }).design).toBe("minimal");
  });
});

describe("the opening balance and its date", () => {
  const TODAY = cases.opening_balance_pairs.today;
  const problems = (cents: string, on: string) =>
    settingsProblems({ ...FILLED, opening_balance_cents: cents, opening_balance_on: on }, TODAY);

  it.each(ACCEPTED_BALANCES)("take %j and send it as %i cents, as the backend keeps it", (typed, cents) => {
    expect(problems(typed, "2025-11-01").opening_balance_cents).toBeUndefined();
    expect(toRequest({ ...FILLED, opening_balance_cents: typed }).opening_balance_cents).toBe(cents);
  });

  it.each(REFUSED_BALANCES)("refuse %j with the backend's message for %s", (typed, message) => {
    expect(problems(typed, "2025-11-01").opening_balance_cents).toBe(BALANCE_MESSAGES[message]);
  });

  it.each(PAIRS)("of %j cents on %j have the backend's problems", (cents, on, expected) => {
    const found = problems(cents === null ? "" : String(cents / 100), on ?? "");
    for (const field of ["opening_balance_cents", "opening_balance_on"] as const) {
      expect(found[field]).toBe(PAIR_MESSAGES[field][expected[field]]);
    }
  });

  it("are sent as null when they're blank, never as $0.00", () => {
    const sent = toRequest({ ...FILLED, opening_balance_cents: " ", opening_balance_on: "" });
    expect([sent.opening_balance_cents, sent.opening_balance_on]).toEqual([null, null]);
  });

  it("fill the form as text to edit, below zero included", () => {
    const saved = {
      ...FILLED,
      payment_terms_days: 30,
      logo: null,
      updated_at: "2026-11-05T14:03:00Z",
      updated_by: null,
    };
    const form = toForm({ ...saved, opening_balance_cents: -125000, opening_balance_on: "2025-11-01" });
    expect([form.opening_balance_cents, form.opening_balance_on]).toEqual(["-1250.00", "2025-11-01"]);
  });
});
