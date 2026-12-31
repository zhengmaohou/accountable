import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";

import { fill, holdNews, holdSaves, mockApi, renderApp, user, type Call } from "../test-utils";
import type { CompanySettings } from "./settings";
import { SettingsPage, type LookPreview } from "./SettingsPage";

const DANA = { id: "teammate-dana-whitfield", name: "Dana Whitfield" };
const ALEX = { id: "teammate-alex-rivera", name: "Alex Rivera" };

// Midday in UTC, so the day is the same in any time zone the tests run in.
const SAMPLE: CompanySettings = {
  company_name: "Plainsong Systems",
  address: "48 Orchard Row, Suite 210\nBrooklyn, NY 11201",
  email: "accounts@plainsong.example",
  phone: "(718) 555-0142",
  tax_label: "Sales tax",
  tax_rate: "8.875",
  payment_terms_days: 30,
  quote_prefix: "QT-",
  invoice_prefix: "INV-",
  design: "modern",
  accent_color: "#3B4CCA",
  logo: null,
  opening_balance_cents: 4500000,
  opening_balance_on: "2025-11-01",
  updated_at: "2026-11-05T12:00:00Z",
  updated_by: DANA,
};

// B13: what a database that already existed starts with.
const DEFAULTS: CompanySettings = {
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
  updated_at: "2026-11-01T12:00:00Z",
  updated_by: null,
};

const BOXES = [
  "Company name",
  "Address",
  "Email",
  "Phone",
  "Opening balance",
  "Balance date",
  "Tax label",
  "Tax rate",
  "Payment terms",
  "Quote prefix",
  "Invoice prefix",
];

function box(label: string) {
  return screen.getByLabelText<HTMLInputElement>(label);
}

function saveButton() {
  return screen.getByRole("button", { name: "Save settings" });
}

/** The page, once the settings have been read. */
async function open(routes: Record<string, unknown>) {
  const calls = mockApi({ "GET /settings": SAMPLE, ...routes });
  const view = renderApp(<SettingsPage />);
  await screen.findByLabelText("Company name");
  return { calls, ...view };
}

/** Pastes the text in, which is quicker than typing it a key at a time. */
async function retype(label: string, text: string) {
  const keys = user();
  await keys.clear(box(label));
  if (text) await keys.paste(text);
}

/** A backend that starts with these settings and, once saved, replies with and keeps the saved ones. */
function savingBackend(start: CompanySettings, saved: CompanySettings) {
  let current = start;
  return {
    "GET /settings": () => ({ body: current }),
    "PATCH /settings": () => {
      current = saved;
      return { body: saved };
    },
  };
}

function patches(calls: Call[]) {
  return calls.filter((call) => call.method === "PATCH" && call.path === "/settings");
}

function messageBeside(label: string) {
  return box(label).closest("div.flex-col")?.querySelector('[role="alert"]')?.textContent;
}

describe("the Company settings page", () => {
  it("fills every box from the settings", async () => {
    await open({});
    expect(screen.getByRole("heading", { level: 1, name: "Company settings" })).toBeTruthy();
    expect(BOXES.map((label) => box(label).value)).toEqual([
      "Plainsong Systems",
      "48 Orchard Row, Suite 210\nBrooklyn, NY 11201",
      "accounts@plainsong.example",
      "(718) 555-0142",
      "45000.00",
      "2025-11-01",
      "Sales tax",
      "8.875",
      "30",
      "QT-",
      "INV-",
    ]);
  });

  it("has a panel for the company, for tax and for quotes and invoices", async () => {
    await open({});
    const panel = (name: string) => within(screen.getByRole("region", { name }));
    expect(panel("Company").getByLabelText("Address")).toBeTruthy();
    expect(panel("Cash").getByLabelText("Opening balance")).toBeTruthy();
    expect(panel("Tax").getByLabelText("Tax rate")).toBeTruthy();
    expect(panel("Quotes and invoices").getByLabelText("Invoice prefix")).toBeTruthy();
  });

  it("says what the rate and the terms are in, and hints at what a prefix can hold", async () => {
    await open({});
    expect(box("Tax rate").nextElementSibling?.textContent).toBe("%");
    expect(box("Payment terms").nextElementSibling?.textContent).toBe("days");
    for (const name of ["Quote prefix", "Invoice prefix"]) {
      expect(screen.getByRole("textbox", { name, description: "Up to 10 letters, digits and hyphens." })).toBeTruthy();
    }
  });

  it("says who last changed the settings and when", async () => {
    await open({});
    expect(screen.getByText(/^Last changed by Dana Whitfield on/).textContent).toBe(
      "Last changed by Dana Whitfield on Nov 5, 2026",
    );
  });

  it("shows nobody as having changed settings nobody has saved, and asks for the company name", async () => {
    await open({ "GET /settings": DEFAULTS });
    expect(screen.queryByText(/Last changed/)).toBeNull();
    expect(screen.getByText("No company name yet. Enter one below.")).toBeTruthy();
    expect(box("Company name").value).toBe("");
    expect(box("Tax rate").value).toBe("0");
  });

  it("stops asking for the company name once one is saved", async () => {
    const { calls } = await open(
      savingBackend(DEFAULTS, { ...DEFAULTS, company_name: "Plainsong Systems", updated_by: ALEX }),
    );
    await retype("Company name", "Plainsong Systems");
    await user().click(saveButton());

    await waitFor(() => expect(screen.queryByText("No company name yet. Enter one below.")).toBeNull());
    expect(patches(calls)).toHaveLength(1);
  });
});

describe("checking before saving", () => {
  it.each([
    ["Company name", "", "Enter the company name"],
    ["Tax rate", "150", "Enter a rate from 0 to 100%"],
    ["Tax rate", "8.8751", "Use at most three decimal places"],
    ["Payment terms", "400", "Enter a whole number of days from 0 to 365"],
    ["Quote prefix", "QT_", "Use up to 10 letters, digits and hyphens"],
    ["Invoice prefix", "", "Enter a prefix, such as INV-"],
    ["Email", "accounts", "Enter a valid email address"],
    ["Opening balance", "lots", "Enter an amount in dollars and cents, such as 49.50"],
    ["Opening balance", "", "Enter the opening balance"],
    ["Opening balance", "1000000000.01", "Keep the opening balance between -$1 billion and $1 billion"],
  ])("shows a %s of %j its message, and sends nothing", async (label, typed, message) => {
    const { calls } = await open({});
    await retype(label, typed);
    await user().click(saveButton());

    expect(await screen.findByText(message)).toBeTruthy();
    expect(messageBeside(label)).toBe(message);
    expect(box(label).getAttribute("aria-invalid")).toBe("true");
    expect(patches(calls)).toEqual([]);
  });

  it("shows a prefix's error in place of its hint", async () => {
    await open({});
    await retype("Quote prefix", "QT_");
    await user().click(saveButton());
    await screen.findByText("Use up to 10 letters, digits and hyphens");
    expect(screen.getAllByText("Up to 10 letters, digits and hyphens.")).toHaveLength(1);
  });

  it("refuses prefixes that clash, beside the invoice prefix, and sends nothing", async () => {
    const { calls } = await open({});
    await retype("Invoice prefix", "inv-");
    await retype("Quote prefix", "INV-");
    await user().click(saveButton());

    const clash = "Clashes with the quote prefix. Neither can start with the other, ignoring capitals";
    expect(await screen.findByText(clash)).toBeTruthy();
    expect(messageBeside("Invoice prefix")).toBe(clash);
    expect(patches(calls)).toEqual([]);

    // Either prefix can put it right, and typing the same one again brings it back.
    fill(box("Quote prefix"), "");
    await waitFor(() => expect(messageBeside("Invoice prefix")).not.toBe(clash));
    fill(box("Quote prefix"), "INV-");
    await waitFor(() => expect(messageBeside("Invoice prefix")).toBe(clash));
    fill(box("Quote prefix"), "EST-");
    await waitFor(() => expect(messageBeside("Invoice prefix")).not.toBe(clash));
    expect(box("Invoice prefix").getAttribute("aria-invalid")).toBe("false");
  });

  it("puts the backend's messages beside their fields", async () => {
    await open({
      "PATCH /settings": () => ({
        status: 422,
        body: {
          detail: "Check the form.",
          fields: { invoice_prefix: "Clashes with the quote prefix", tax_rate: "Too high" },
        },
      }),
    });
    await user().click(saveButton());

    expect(await screen.findByText("Too high")).toBeTruthy();
    expect(messageBeside("Tax rate")).toBe("Too high");
    expect(messageBeside("Invoice prefix")).toBe("Clashes with the quote prefix");
  });
});

describe("saving", () => {
  it("sends every field, the rate as typed and the terms as a number", async () => {
    const { calls } = await open({ "PATCH /settings": SAMPLE });
    await retype("Tax rate", " 8.50 ");
    await retype("Payment terms", "45");
    await retype("Phone", "");
    await user().click(saveButton());

    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0].body).toEqual({
      company_name: "Plainsong Systems",
      address: "48 Orchard Row, Suite 210\nBrooklyn, NY 11201",
      email: "accounts@plainsong.example",
      phone: null,
      tax_label: "Sales tax",
      tax_rate: "8.50",
      payment_terms_days: 45,
      quote_prefix: "QT-",
      invoice_prefix: "INV-",
      design: "modern",
      accent_color: "#3B4CCA",
      opening_balance_cents: 4500000,
      opening_balance_on: "2025-11-01",
    });
  });

  it("saves once, however quickly Save settings is pressed, says so and shows who saved", async () => {
    const saved = vi.spyOn(toast, "success");
    const { calls } = await open(
      savingBackend(SAMPLE, { ...SAMPLE, tax_rate: "8.5", updated_by: ALEX, updated_at: "2026-11-06T12:00:00Z" }),
    );
    await retype("Tax rate", "8.50");
    const release = holdSaves();
    // Two presses with nothing between them, before the page can redraw and disable the button.
    fireEvent.click(saveButton());
    fireEvent.click(saveButton());
    release();

    await waitFor(() => expect(saved).toHaveBeenCalledWith("Settings saved."));
    expect(patches(calls)).toHaveLength(1);
    // The message is asked for before the page has drawn the reply, so the page is waited for.
    await waitFor(() =>
      expect(screen.getByText(/^Last changed by/).textContent).toBe("Last changed by Alex Rivera on Nov 6, 2026"),
    );
    // The form shows the rate as saved, without its trailing zero (B7).
    await waitFor(() => expect(box("Tax rate").value).toBe("8.5"));
  });

  it("keeps the saved values in the form when the save is back before the page is told of it", async () => {
    const saved = vi.spyOn(toast, "success");
    await open(
      savingBackend(SAMPLE, { ...SAMPLE, tax_rate: "8.5", updated_by: ALEX, updated_at: "2026-11-06T12:00:00Z" }),
    );
    await retype("Tax rate", "8.50");
    // The stand-in backend answers at once, so the save is back before the page hears of the reply.
    // That takes a few milliseconds by itself. Held, it lasts until the test lets go.
    const tellThePage = holdNews();
    // Inside act, React draws nothing until the save is back, and has then done everything that
    // leads the form to do, effects included, before the test goes on. So this can't look too soon.
    await act(async () => {
      fireEvent.click(saveButton());
      await vi.waitFor(() => expect(saved).toHaveBeenCalledWith("Settings saved."));
    });

    // The page still has the settings from before the save, and the form has the reply's (B8).
    expect(screen.getByText(/^Last changed by/).textContent).toBe("Last changed by Dana Whitfield on Nov 5, 2026");
    expect(box("Tax rate").value).toBe("8.5");

    await act(async () => tellThePage());
    expect(screen.getByText(/^Last changed by/).textContent).toBe("Last changed by Alex Rivera on Nov 6, 2026");
    expect(box("Tax rate").value).toBe("8.5");
  });

  it("saves when Enter is pressed in a one-line box", async () => {
    const { calls } = await open({ "PATCH /settings": SAMPLE });
    await user().type(box("Phone"), "{Enter}");
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
  });

  it("starts a new line when Enter is pressed in the address box, rather than saving", async () => {
    const { calls } = await open({ "PATCH /settings": SAMPLE });
    await user().type(box("Address"), "{Enter}USA");
    expect(box("Address").value).toBe("48 Orchard Row, Suite 210\nBrooklyn, NY 11201\nUSA");
    expect(patches(calls)).toEqual([]);
  });

  it("keeps what's typed while a save is on its way, still to be saved, and shows the rest as saved", async () => {
    const saved = vi.spyOn(toast, "success");
    let current = SAMPLE;
    const afterSave = { ...SAMPLE, tax_rate: "8.5", updated_by: ALEX };
    const { calls, client } = await open({
      "GET /settings": () => ({ body: current }),
      "PATCH /settings": () => {
        current = afterSave;
        return { body: afterSave };
      },
    });
    await retype("Tax rate", "8.50");
    const release = holdSaves();
    await user().click(saveButton());
    await waitFor(() => expect(saveButton()).toHaveProperty("disabled", true));
    await retype("Phone", "(718) 555-0199");
    release();

    await waitFor(() => expect(saved).toHaveBeenCalledWith("Settings saved."));
    // The message is asked for before the page has drawn the reply, so the page is waited for.
    await waitFor(() => expect(box("Tax rate").value).toBe("8.5"));
    expect(box("Phone").value).toBe("(718) 555-0199");

    // Not saved yet, so a teammate's newer save leaves it alone (B10), and the next save sends it.
    current = { ...afterSave, updated_by: DANA };
    await act(() => client.refetchQueries());
    await screen.findByText(/^Last changed by Dana Whitfield/);
    expect(box("Phone").value).toBe("(718) 555-0199");
    await user().click(saveButton());
    await waitFor(() => expect(patches(calls)).toHaveLength(2));
    expect(patches(calls)[1].body).toMatchObject({ phone: "(718) 555-0199", tax_rate: "8.5" });
  });

  it("keeps what was typed when the save fails, and says so", async () => {
    const failed = vi.spyOn(toast, "error");
    await open({ "PATCH /settings": () => ({ status: 500, body: { detail: "Something went wrong." } }) });
    await retype("Company name", "Plainsong Studios");
    await user().click(saveButton());

    await waitFor(() => expect(failed).toHaveBeenCalledWith("Something went wrong."));
    expect(box("Company name").value).toBe("Plainsong Studios");
  });
});

describe("the Cash panel", () => {
  /** How the two boxes are when they save: a date box takes a whole date at once. */
  function setCash(balance: string, on: string) {
    fill(box("Opening balance"), balance);
    fill(box("Balance date"), on);
  }

  it("says what the two boxes are, and shows a hint under them that both are described by", async () => {
    await open({});
    const hint = "The cash in your bank at the start of that day.";
    expect(screen.getByRole("textbox", { name: "Opening balance", description: hint })).toBeTruthy();
    expect(box("Balance date").getAttribute("aria-describedby")).toBe(screen.getByText(hint).id);
  });

  it("saves both boxes, a balance below zero included", async () => {
    const { calls } = await open({ "PATCH /settings": SAMPLE });
    setCash("-$1,250.00", "2026-01-31");
    fireEvent.click(saveButton());
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0].body).toMatchObject({ opening_balance_cents: -125000, opening_balance_on: "2026-01-31" });
  });

  it("clears both", async () => {
    const { calls } = await open({ "PATCH /settings": SAMPLE });
    setCash("", "");
    fireEvent.click(saveButton());
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0].body).toMatchObject({ opening_balance_cents: null, opening_balance_on: null });
  });

  it.each([
    ["", "Enter the date of the opening balance"],
    ["2999-01-01", "The balance date can't be in the future"],
  ])("refuses a balance dated %j, beside the date, and sends nothing", async (on, message) => {
    const { calls } = await open({});
    setCash("45000", on);
    fireEvent.click(saveButton());
    await screen.findByText(message);
    expect(messageBeside("Balance date")).toBe(message);
    // The hint is still there, and the box is described by its message as well.
    expect(box("Balance date").getAttribute("aria-describedby")?.split(" ")).toHaveLength(2);
    expect(patches(calls)).toEqual([]);
  });

  it.each([
    ["Opening balance", "", "2026-01-31", "Balance date"],
    ["Balance date", "45000", "", "Opening balance"],
  ])("drops the message beside %s once the other box is cleared", async (wrong, balance, on, other) => {
    await open({});
    setCash(balance, on);
    fireEvent.click(saveButton());
    await waitFor(() => expect(messageBeside(wrong)).toMatch(/^Enter the /));

    fill(box(other), "");
    await waitFor(() => expect(messageBeside(wrong)).toBeUndefined());
  });

  it("brings the message back if the box is typed in again, until a save goes through", async () => {
    const blank = { ...SAMPLE, opening_balance_cents: null, opening_balance_on: null };
    let current: CompanySettings = blank;
    const { calls, client } = await open({ "GET /settings": () => ({ body: current }), "PATCH /settings": blank });
    setCash("45000", "");
    fireEvent.click(saveButton());
    await waitFor(() => expect(messageBeside("Balance date")).toMatch(/^Enter the /));
    fill(box("Opening balance"), "");
    await waitFor(() => expect(messageBeside("Balance date")).toBeUndefined());
    // Both are as they were saved, so a teammate's newer save fills the form again before the next key.
    current = { ...blank, phone: "(718) 555-0199", updated_by: ALEX };
    await act(() => client.refetchQueries());
    await waitFor(() => expect(box("Phone").value).toBe("(718) 555-0199"));
    fill(box("Opening balance"), "46000");
    await waitFor(() => expect(messageBeside("Balance date")).toMatch(/^Enter the /));

    fill(box("Opening balance"), "");
    await waitFor(() => expect(messageBeside("Balance date")).toBeUndefined());
    fireEvent.click(saveButton());
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    await waitFor(() => expect(saveButton()).toHaveProperty("disabled", false));
    fill(box("Opening balance"), "47000");
    await act(async () => {});
    expect(box("Balance date").value).toBe("");
    expect(messageBeside("Balance date")).toBeUndefined();
  });

  it("says nothing beside a box that had no message while the other is typed in", async () => {
    await open({});
    setCash("", "");
    fill(box("Tax rate"), "150");
    fireEvent.click(saveButton());
    await waitFor(() => expect(messageBeside("Tax rate")).toBeTruthy());

    fill(box("Opening balance"), "45000");
    await waitFor(() => expect(box("Opening balance").value).toBe("45000"));
    await act(async () => {});
    expect(messageBeside("Balance date")).toBeUndefined();
  });
});

describe("reading the settings", () => {
  it("says so if they can't be read, offers Try again, and shows no form to save blanks from", async () => {
    let broken = true;
    mockApi({
      "GET /settings": () => (broken ? { status: 500, body: { detail: "Something went wrong." } } : { body: SAMPLE }),
    });
    renderApp(<SettingsPage />);

    expect(await screen.findByText("Couldn't load this.")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save settings" })).toBeNull();

    broken = false;
    await user().click(screen.getByRole("button", { name: "Try again" }));
    expect((await screen.findByLabelText<HTMLInputElement>("Company name")).value).toBe("Plainsong Systems");
  });

  it("keeps the form if a later read fails, and says it may be out of date", async () => {
    let broken = false;
    const { client } = await open({
      "GET /settings": () => (broken ? { status: 500, body: { detail: "Something went wrong." } } : { body: SAMPLE }),
    });
    broken = true;
    await act(() => client.refetchQueries());

    expect(await screen.findByText("Couldn't refresh this, so it may be out of date.")).toBeTruthy();
    expect(box("Company name").value).toBe("Plainsong Systems");
  });

  it("fills an untouched form with a teammate's newer save", async () => {
    let current = SAMPLE;
    const { client } = await open({ "GET /settings": () => ({ body: current }) });
    current = { ...SAMPLE, phone: "(718) 555-0199", updated_by: ALEX };
    await act(() => client.refetchQueries());

    await waitFor(() => expect(box("Phone").value).toBe("(718) 555-0199"));
    expect(screen.getByText(/^Last changed by Alex Rivera/)).toBeTruthy();
  });

  it("leaves what's being typed alone when a teammate's newer save arrives", async () => {
    let current = SAMPLE;
    const { client } = await open({ "GET /settings": () => ({ body: current }) });
    await retype("Company name", "Plainsong Studios");
    current = { ...SAMPLE, phone: "(718) 555-0199", updated_by: ALEX };
    await act(() => client.refetchQueries());

    await screen.findByText(/^Last changed by Alex Rivera/);
    expect(box("Company name").value).toBe("Plainsong Studios");
    expect(box("Phone").value).toBe("(718) 555-0142");
  });
});

// The Documents panel (B18 to B21)

const PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const SAVED_LOGO = `data:image/png;base64,${PNG_BASE64}`;

function pictureFile(name = "logo.png", type = "image/png") {
  const bytes = Uint8Array.from(atob(PNG_BASE64), (letter) => letter.charCodeAt(0));
  return new File([bytes], name, { type });
}

function documents() {
  return within(screen.getByRole("region", { name: "Documents" }));
}

function design(name: string) {
  return documents().getByRole<HTMLInputElement>("radio", { name: new RegExp(`^${name}`) });
}

function colorText() {
  return documents().getByLabelText<HTMLInputElement>("Accent color");
}

function colorPicker() {
  return documents().getByLabelText<HTMLInputElement>("Pick an accent color");
}

function fileBox() {
  return documents().getByLabelText<HTMLInputElement>("Choose file");
}

async function choose(file: File) {
  fireEvent.change(fileBox(), { target: { files: [file] } });
}

async function saved(calls: Call[]) {
  await user().click(saveButton());
  await waitFor(() => expect(patches(calls)).toHaveLength(1));
  return patches(calls)[0].body as Record<string, unknown>;
}

/** Stands in for the invoices' sample invoice, showing what the page hands it. */
const Preview: LookPreview = ({ design, accentColor, logo }) => (
  <output data-testid="preview">{JSON.stringify({ design, accentColor, logo })}</output>
);

function previewed() {
  return JSON.parse(screen.getByTestId("preview").textContent ?? "{}") as Record<string, unknown>;
}

describe("the Documents panel", () => {
  it("shows the three designs with the saved one chosen, the accent color and no logo", async () => {
    await open({});
    expect(["Classic", "Modern", "Minimal"].map((name) => design(name).checked)).toEqual([false, true, false]);
    expect(colorText().value).toBe("#3B4CCA");
    expect(colorPicker().value).toBe("#3b4cca");
    expect(documents().getByText("No logo")).toBeTruthy();
    expect(documents().getByText("PNG or JPEG, up to 1 MB.")).toBeTruthy();
    expect(documents().queryByRole("button", { name: "Remove logo" })).toBeNull();
  });

  it.each(["Classic", "Minimal"])("saves the %s design once it's chosen", async (name) => {
    const { calls } = await open({ "PATCH /settings": SAMPLE });
    await user().click(design(name));
    expect(design(name).checked).toBe(true);
    expect((await saved(calls)).design).toBe(name.toLowerCase());
  });

  it("takes a color picked in the browser's own box, and shows it in capitals", async () => {
    const { calls } = await open({ "PATCH /settings": SAMPLE });
    fireEvent.input(colorPicker(), { target: { value: "#073b4c" } });
    expect(colorText().value).toBe("#073B4C");
    expect((await saved(calls)).accent_color).toBe("#073B4C");
  });

  it("takes a color typed, in either case, and moves the picker to it", async () => {
    const { calls } = await open({ "PATCH /settings": SAMPLE });
    await retype("Accent color", "#437ab2");
    expect(colorPicker().value).toBe("#437ab2");
    expect((await saved(calls)).accent_color).toBe("#437AB2");
  });

  it.each([
    ["blue", "Enter a color such as #3B4CCA"],
    ["#06D6A0", "Choose a darker color. This one would be hard to read on white"],
  ])("refuses %s as soon as it's typed, and sends nothing", async (typed, message) => {
    const { calls } = await open({});
    await retype("Accent color", typed);
    expect(await documents().findByText(message)).toBeTruthy();
    expect(colorPicker().value).toBe("#3b4cca");
    await user().click(saveButton());
    expect(patches(calls)).toEqual([]);
  });

  it("refuses a color that's too light as soon as it's picked", async () => {
    await open({});
    fireEvent.input(colorPicker(), { target: { value: "#ffc145" } });
    expect(await documents().findByText("Choose a darker color. This one would be hard to read on white")).toBeTruthy();
  });

  it("shows a chosen logo at once, and sends it as base64 text only with Save settings", async () => {
    const { calls } = await open({ "PATCH /settings": SAMPLE });
    await choose(pictureFile());

    const shown = await documents().findByRole<HTMLImageElement>("img", { name: "The logo" });
    expect(shown.src).toBe(SAVED_LOGO);
    expect(documents().queryByText("No logo")).toBeNull();
    expect(patches(calls)).toEqual([]);

    expect((await saved(calls)).logo).toEqual({ data: PNG_BASE64 });
  });

  it.each([
    [
      "a file that's too big",
      () => new File([new Uint8Array(1_048_577)], "logo.png", { type: "image/png" }),
      "Keep the logo to 1 MB or less",
    ],
    [
      "a file of the wrong type",
      () => new File(["<svg/>"], "logo.png", { type: "image/svg+xml" }),
      "Choose a PNG or JPEG image",
    ],
  ])("refuses %s before anything is sent, and keeps the logo as it was", async (_what, file, message) => {
    const { calls } = await open({ "PATCH /settings": SAMPLE });
    await choose(file());
    expect(await documents().findByText(message)).toBeTruthy();
    expect(documents().getByText("No logo")).toBeTruthy();
    expect("logo" in (await saved(calls))).toBe(false);
  });

  it("shows the saved logo, fetched with the token, and sends none when it's left alone", async () => {
    const withLogo = { ...SAMPLE, logo: { type: "image/png", fingerprint: "abc123" } };
    const { calls } = await open({
      "GET /settings": withLogo,
      "GET /settings/logo": () => ({ picture: SAVED_LOGO }),
      "PATCH /settings": withLogo,
    });
    const shown = await documents().findByRole<HTMLImageElement>("img", { name: "The logo" });
    expect(shown.src).toBe(SAVED_LOGO);
    expect("logo" in (await saved(calls))).toBe(false);
    expect(calls.filter((call) => call.path === "/settings/logo")).toHaveLength(1);
  });

  it("removes the logo with Remove logo, once saved", async () => {
    const withLogo = { ...SAMPLE, logo: { type: "image/png", fingerprint: "abc123" } };
    const { calls } = await open({
      "GET /settings": withLogo,
      "GET /settings/logo": () => ({ picture: SAVED_LOGO }),
      "PATCH /settings": SAMPLE,
    });
    await documents().findByRole("img", { name: "The logo" });
    await user().click(documents().getByRole("button", { name: "Remove logo" }));
    expect(documents().getByText("No logo")).toBeTruthy();
    expect(patches(calls)).toEqual([]);
    expect((await saved(calls)).logo).toBeNull();
  });

  it("puts the backend's message for a logo beside it", async () => {
    await open({
      "PATCH /settings": () => ({
        status: 422,
        body: { detail: "Check the form.", fields: { logo: "Keep the logo to 2,000 pixels on each side or less" } },
      }),
    });
    await choose(pictureFile());
    await documents().findByRole("img", { name: "The logo" });
    await user().click(saveButton());
    expect(await documents().findByText("Keep the logo to 2,000 pixels on each side or less")).toBeTruthy();
  });

  it("shows its choices alone when no preview is handed to it", async () => {
    await open({});
    expect(screen.queryByTestId("preview")).toBeNull();
    expect(design("Modern")).toBeTruthy();
  });
});

describe("the preview the Documents panel is handed", () => {
  async function openWithPreview(routes: Record<string, unknown> = {}) {
    const calls = mockApi({ "GET /settings": SAMPLE, ...routes });
    renderApp(<SettingsPage preview={Preview} />);
    await screen.findByLabelText("Company name");
    return calls;
  }

  it("is given the saved look to start with", async () => {
    await openWithPreview();
    expect(previewed()).toEqual({ design: "modern", accentColor: "#3B4CCA", logo: null });
  });

  it("follows each choice as it's made, before anything is saved", async () => {
    const calls = await openWithPreview();
    await user().click(design("Minimal"));
    await retype("Accent color", "#073b4c");
    await choose(pictureFile());
    await waitFor(() => expect(previewed()).toEqual({ design: "minimal", accentColor: "#073B4C", logo: SAVED_LOGO }));
    expect(patches(calls)).toEqual([]);
  });

  it("is left as it was by a color that's refused", async () => {
    await openWithPreview();
    await retype("Accent color", "#06D6A0");
    await documents().findByText("Choose a darker color. This one would be hard to read on white");
    expect(previewed().accentColor).toBe("#3B4CCA");
    await retype("Accent color", "#0");
    expect(previewed().accentColor).toBe("#3B4CCA");
  });

  it("shows the saved logo, and none once it's removed", async () => {
    await openWithPreview({
      "GET /settings": { ...SAMPLE, logo: { type: "image/png", fingerprint: "abc123" } },
      "GET /settings/logo": () => ({ picture: SAVED_LOGO }),
    });
    await waitFor(() => expect(previewed().logo).toBe(SAVED_LOGO));
    await user().click(documents().getByRole("button", { name: "Remove logo" }));
    expect(previewed().logo).toBeNull();
  });
});
