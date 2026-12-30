import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { Toaster } from "sonner";
import { describe, expect, it, vi } from "vitest";

import { queryDefaults } from "../../lib/queryDefaults";
import { fill, holdSaves, mockApi, type Call } from "../../test-utils";
import type { QuoteDocument, QuoteLine, QuoteToSave, SavedQuote } from "../queries";
import { NewQuote, Quote, dealValue } from "./Quote";

const ALEX = { id: "alex", name: "Alex Rivera" };
const DANA = { id: "dana", name: "Dana Whitfield" };
const ADDED = "2026-11-05T14:03:00Z";
const CHANGED = "2026-11-06T09:12:00Z";
const SOMEDAY = "2099-12-05";
const LONG_AGO = "2020-12-05";

const LICENSES: QuoteLine = {
  id: 31,
  product_id: 1,
  name: "Standard license, per user per year",
  description: "One named user, with every module and updates.",
  quantity: 40,
  unit_price_cents: 48000,
  amount_cents: 1920000,
};
const SUPPORT: QuoteLine = {
  id: 32,
  product_id: 2,
  name: "Annual support plan",
  description: null,
  quantity: 1,
  unit_price_cents: 478800,
  amount_cents: 478800,
};

// The spec's quote: $23,988.00 before tax.
const DRAFT: SavedQuote = {
  id: 7,
  number: "QT-0004",
  status: "draft",
  deal: { id: 12, name: "Renewal and upgrade", open: true, accepted_quote: null },
  quote_date: "2026-11-05",
  valid_until: SOMEDAY,
  sent_on: null,
  decided_on: null,
  company: { name: "Plainsong Systems", address: null, email: null, phone: null },
  prepared_for: { organization: "Harbor & Pine", contact: "Sam Carter" },
  tax_label: "Sales tax",
  tax_rate: "8.875",
  lines: [LICENSES, SUPPORT],
  subtotal_cents: 2398800,
  tax_cents: 212894,
  total_cents: 2611694,
  created_at: ADDED,
  created_by: ALEX,
  updated_at: ADDED,
  updated_by: ALEX,
};
const SENT: SavedQuote = { ...DRAFT, status: "sent", sent_on: "2026-11-06", updated_at: CHANGED, updated_by: DANA };
const ACCEPTED: SavedQuote = {
  ...SENT,
  status: "accepted",
  decided_on: "2026-11-20",
  deal: { ...SENT.deal, open: false, accepted_quote: "QT-0004" },
};
const DECLINED: SavedQuote = { ...SENT, status: "declined", decided_on: "2026-11-21" };
const NEW: QuoteDocument = {
  ...DRAFT,
  id: null,
  number: null,
  lines: [],
  subtotal_cents: 0,
  tax_cents: 0,
  total_cents: 0,
  created_at: null,
  created_by: null,
  updated_at: null,
  updated_by: null,
};
const PRODUCTS = [
  { id: 1, name: "Standard license, per user per year", description: null, unit_price_cents: 48000, active: true },
];

const FAILED = { status: 500, body: { detail: "Something went wrong." } };
const SENT_MEANWHILE = "QT-0004 has been sent, so it can't be changed. Copy it to make a new draft.";

function Address() {
  const { pathname, search } = useLocation();
  return <output data-testid="address">{pathname + search}</output>;
}

/** What the page's place in the browser's history holds, which reloading the page or coming back to it would bring back. */
function HeldInHistory() {
  return <output data-testid="held-in-history">{JSON.stringify(useLocation().state)}</output>;
}

function show(address: string) {
  const client = new QueryClient({ defaultOptions: queryDefaults });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[address]}>
        <Routes>
          <Route path="/quotes/new" element={<NewQuote />} />
          <Route path="/quotes/:id" element={<Quote />} />
          <Route path="*" element={<Address />} />
        </Routes>
        <HeldInHistory />
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

type Routes = Record<string, unknown>;

/** A backend holding this quote, whose saves and button presses change what the next read gets. */
function backend(quote: SavedQuote, routes: Routes = {}) {
  let held = quote;
  const becomes = (changes: Partial<SavedQuote>) => () => {
    held = { ...held, ...changes };
    return { body: held };
  };
  /** The lines as a save leaves them: each kept line with what was sent for it, in the order sent. */
  const saved = (sent: QuoteToSave) =>
    sent.lines.map((line) => {
      const kept = held.lines.find((each) => each.id === line.id) ?? { ...LICENSES, id: 99 };
      return { ...kept, ...line, id: kept.id, amount_cents: line.quantity * line.unit_price_cents };
    });
  return mockApi({
    "GET /products": PRODUCTS,
    [`GET /quotes/${quote.id}`]: () => ({ body: held }),
    [`PATCH /quotes/${quote.id}`]: (body: unknown) => {
      const sent = body as QuoteToSave;
      return becomes({ valid_until: sent.valid_until, lines: saved(sent) })();
    },
    [`POST /quotes/${quote.id}/send`]: becomes({ status: "sent", sent_on: "2026-11-06" }),
    [`POST /quotes/${quote.id}/decline`]: becomes({ status: "declined", decided_on: "2026-11-21" }),
    [`GET /quotes/${quote.id}/pdf`]: { pdf: true },
    ...routes,
  });
}

// Everything below is found by its tag and its words, or by an attribute, straight from the
// page. Asking for it by role makes the test's page work out every element's role and name
// each time, which was most of what these tests spent, and put two of them past a second
// inside the check.

/** The page's title, once it reads this. */
function titled(name: string) {
  return screen.findByText(name, { selector: "h1" });
}

/** The row the title sits in, with its chip and the page's buttons. */
function titleRow() {
  return document.querySelector("h1")!.parentElement!;
}

function button(name: string) {
  return screen.getByText(name, { selector: "button" }) as HTMLButtonElement;
}

function link(name: string) {
  return screen.getByText(name, { selector: "a" });
}

/** A draft's form, or null on a page that has none. */
function form() {
  return document.querySelector('form[aria-label="Quote"]');
}

async function showQuote(quote: SavedQuote = DRAFT, routes: Routes = {}) {
  const calls = backend(quote, routes);
  const client = show(`/quotes/${quote.id}`);
  await titled(quote.number);
  return { calls, client };
}

function writes(calls: Call[]) {
  return calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.path}`);
}

function reads(calls: Call[], path: string) {
  return calls.filter((call) => call.method === "GET" && call.path === path).length;
}

/** The page's own buttons, beside its title, in order. */
function headerButtons() {
  return [...titleRow().querySelectorAll("button")].map((each) => each.textContent);
}

function press(name: string) {
  fireEvent.click(button(name));
}

function panel(name: string) {
  return within(document.querySelector<HTMLElement>(`section[aria-label="${name}"]`)!);
}

function details() {
  return [...document.querySelectorAll('section[aria-label="Details"] dl > div')].map((row) => row.textContent);
}

function sheet() {
  return panel("Quote document");
}

function sheetTotal() {
  return sheet().getByText("Total").parentElement!.textContent;
}

/** One line's boxes, by its place from 1 and its name. */
function lineGroup(place: number, name: string) {
  return document.querySelector<HTMLElement>(`[role="group"][aria-label="Line ${place}: ${name}"]`)!;
}

function lineBox(place: number, name: string, label: string) {
  return within(lineGroup(place, name)).getByLabelText(label) as HTMLInputElement;
}

function quantity() {
  return lineBox(1, LICENSES.name, "Quantity");
}

/** The dialog that asks first, or null while there's none. */
function dialog() {
  return document.querySelector<HTMLElement>('[role="alertdialog"]');
}

/** The dialog, once it has opened, with this title if one is given. */
async function opened(title?: string) {
  const asking = await waitFor(() => {
    const found = dialog();
    if (!found) throw new Error("No dialog has opened");
    return found;
  });
  if (title !== undefined) expect(within(asking).getByText(title)).toBeTruthy();
  return within(asking);
}

/** Presses a button in the dialog that asks first, once it has opened. */
async function confirm(name: string) {
  fireEvent.click((await opened()).getByText(name, { selector: "button" }));
}

/**
 * Keeps reads of one path unanswered until released, on top of mockApi, as holdSaves does for
 * saves. The stand-in backend answers at once, which a real one never does: the page has time
 * to draw a save's reply before the read that follows it comes back.
 */
function holdReads(path: string) {
  let release = () => undefined as void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const answer = globalThis.fetch;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    if ((init.method ?? "GET") === "GET" && url === `/api${path}`) await held;
    return answer(url, init);
  });
  return release;
}

/** Stands in for the browser saving a file, and says what was saved. */
function savedFiles() {
  // jsdom's URL has neither. They're added to it, not put in its place, because the router needs the rest.
  Object.assign(URL, { createObjectURL: () => "blob:the-file", revokeObjectURL: () => undefined });
  const saved: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    saved.push(this.download);
  });
  return saved;
}

describe("a draft's page", () => {
  it("shows its number and status, its deal, its buttons, its form and the preview", async () => {
    await showQuote();
    expect(document.querySelector("h1")!.className).toContain("num");
    expect(within(titleRow()).getByText("Draft")).toBeTruthy();
    expect(headerButtons()).toEqual(["Save quote", "Mark as sent", "Copy to new draft", "Download PDF"]);
    expect(button("Save quote").className).toContain("btn-primary");
    expect(link("Renewal and upgrade").getAttribute("href")).toBe("/deals/12");
    expect(details()).toEqual(["DateNov 5, 2026"]);
    expect(panel("Details").getByText(/^Added by Alex Rivera on/)).toBeTruthy();
    expect(form()).toBeTruthy();
    expect((screen.getByLabelText("Valid until") as HTMLInputElement).value).toBe(SOMEDAY);
    expect(quantity().value).toBe("40");
    expect(sheet().getByText("Draft")).toBeTruthy();
    expect(sheetTotal()).toBe("Total$26,116.94");
    expect(document.title).toBe("QT-0004 | Accountable");
  });

  it("works the preview out again with each keystroke, without asking the backend", async () => {
    const { calls } = await showQuote();
    const before = calls.length;
    fill(quantity(), "41");
    expect(sheet().getByText("41")).toBeTruthy();
    expect(sheetTotal()).toBe("Total$26,639.54");
    fill(screen.getByLabelText("Valid until"), "2099-12-24");
    expect(sheet().getByText("Dec 24, 2099")).toBeTruthy();
    fill(lineBox(2, SUPPORT.name, "Description"), "<b>Rush</b>\nby Friday");
    expect(sheet().getByText(/by Friday/).textContent).toBe("<b>Rush</b>\nby Friday");
    expect(calls.length).toBe(before);
  });

  it("keeps the preview's date while the date box is empty", async () => {
    await showQuote();
    fill(screen.getByLabelText("Valid until"), "");
    expect(sheet().getByText("Dec 5, 2099")).toBeTruthy();
  });

  it("saves what's typed, lines whole and in order, and says so", async () => {
    const { calls } = await showQuote();
    fill(quantity(), "41");
    press("Save quote");
    expect(await screen.findByText("Quote saved.")).toBeTruthy();
    expect(calls.filter((call) => call.method === "PATCH")).toEqual([
      {
        method: "PATCH",
        path: "/quotes/7",
        body: {
          valid_until: SOMEDAY,
          lines: [
            { id: 31, product_id: 1, description: LICENSES.description, quantity: 41, unit_price_cents: 48000 },
            { id: 32, product_id: 2, description: null, quantity: 1, unit_price_cents: 478800 },
          ],
        },
      },
    ]);
  });

  it("saves on Enter in a one-line box", async () => {
    const { calls } = await showQuote();
    fill(quantity(), "41");
    fireEvent.submit(quantity().form!);
    expect(await screen.findByText("Quote saved.")).toBeTruthy();
    expect(writes(calls)).toEqual(["PATCH /quotes/7"]);
  });

  it("saves once, however quickly Save quote is pressed", async () => {
    const { calls } = await showQuote();
    const release = holdSaves();
    press("Save quote");
    press("Save quote");
    release();
    expect(await screen.findByText("Quote saved.")).toBeTruthy();
    expect(writes(calls)).toEqual(["PATCH /quotes/7"]);
  });

  it("keeps what was typed and says so when the save fails", async () => {
    const { calls } = await showQuote(DRAFT, { "PATCH /quotes/7": () => FAILED });
    fill(quantity(), "41");
    press("Save quote");
    expect(await screen.findByText("Something went wrong.")).toBeTruthy();
    expect(quantity().value).toBe("41");
    expect(screen.queryByText("Quote saved.")).toBeNull();
    expect(writes(calls)).toEqual(["PATCH /quotes/7"]);
  });

  it("keeps what was typed, and says why, when a teammate sent the quote meanwhile", async () => {
    let sentMeanwhile = false;
    const { client } = await showQuote(DRAFT, {
      "GET /quotes/7": () => ({ body: sentMeanwhile ? SENT : DRAFT }),
      "PATCH /quotes/7": () => ({ status: 409, body: { detail: SENT_MEANWHILE } }),
    });
    fill(quantity(), "41");
    sentMeanwhile = true;
    press("Save quote");
    expect(await screen.findByText(SENT_MEANWHILE)).toBeTruthy();
    // The page hears the quote was sent, and still shows the form with what was typed (QT17).
    await act(() => client.invalidateQueries());
    await waitFor(() => expect(within(titleRow()).getByText("Sent")));
    expect(quantity().value).toBe("41");
  });

  it("puts the backend's messages beside their boxes", async () => {
    await showQuote(DRAFT, {
      "PATCH /quotes/7": () => ({
        status: 422,
        body: { detail: "Check the form.", fields: { "lines.0.quantity": "Enter a whole number from 1 to 1,000,000" } },
      }),
    });
    press("Save quote");
    const complaint = await within(lineGroup(1, LICENSES.name)).findByText("Enter a whole number from 1 to 1,000,000");
    expect(complaint.getAttribute("role")).toBe("alert");
  });

  it("doesn't put a refusal under the line that took the place of one removed while the save was on its way", async () => {
    const archived = "This product is archived. Choose another.";
    await showQuote(DRAFT, {
      "PATCH /quotes/7": () => ({
        status: 422,
        body: { detail: "Check the form.", fields: { "lines.0.product_id": archived } },
      }),
    });
    const release = holdSaves();
    press("Save quote");
    await waitFor(() => expect(button("Save quote").disabled).toBe(true));
    fireEvent.click(document.querySelector(`button[aria-label="Remove ${LICENSES.name}"]`)!);
    release();

    // The refusal was about the first line sent, which has gone, so it's said with that line's name.
    expect(await screen.findByText(`${LICENSES.name}: ${archived}`)).toBeTruthy();
    expect(within(lineGroup(1, SUPPORT.name)).queryByRole("alert")).toBeNull();
  });

  it("doesn't send a form with a box it can't read", async () => {
    const { calls } = await showQuote();
    fill(quantity(), "lots");
    press("Save quote");
    expect(await screen.findByText("Enter a whole number from 1 to 1,000,000")).toBeTruthy();
    expect(writes(calls)).toEqual([]);
  });

  it("leaves a typed form alone when a newer reply arrives, and fills an untouched one", async () => {
    let held = DRAFT;
    const { client } = await showQuote(DRAFT, { "GET /quotes/7": () => ({ body: held }) });

    held = { ...DRAFT, lines: [{ ...LICENSES, quantity: 50 }, SUPPORT] };
    await act(() => client.invalidateQueries());
    await waitFor(() => expect(quantity().value).toBe("50"));

    fill(quantity(), "41");
    held = { ...DRAFT, updated_at: CHANGED, updated_by: DANA, lines: [{ ...LICENSES, quantity: 60 }, SUPPORT] };
    await act(() => client.invalidateQueries());
    // Once the page says who changed it, the newer reply has been drawn, and could have filled the form.
    expect(await panel("Details").findByText(/^Last changed by Dana Whitfield/)).toBeTruthy();
    await act(async () => {});
    expect(quantity().value).toBe("41");
    expect(sheet().getByText("41")).toBeTruthy();
  });

  it("keeps what's typed while a save is on its way, still to be saved", async () => {
    const { calls } = await showQuote();
    const release = holdSaves();
    fill(quantity(), "41");
    press("Save quote");
    // The save is on its way once the button has gone quiet.
    await waitFor(() => expect((button("Save quote") as HTMLButtonElement).disabled).toBe(true));
    fill(quantity(), "42");
    release();
    expect(await screen.findByText("Quote saved.")).toBeTruthy();
    expect(quantity().value).toBe("42");
    press("Save quote");
    await waitFor(() => expect(writes(calls)).toHaveLength(2));
    expect((calls.filter((call) => call.method === "PATCH")[1].body as { lines: QuoteLine[] }).lines[0].quantity).toBe(
      42,
    );
  });

  it("keeps a change typed back to what it was while a save is on its way, still to be saved", async () => {
    const asSaved = (sent: QuoteToSave) => ({
      ...DRAFT,
      updated_at: CHANGED,
      updated_by: DANA,
      lines: [{ ...LICENSES, quantity: sent.lines[0].quantity }, SUPPORT],
    });
    let onTheBackend = DRAFT;
    const { calls } = await showQuote(DRAFT, {
      "GET /quotes/7": () => ({ body: onTheBackend }),
      "PATCH /quotes/7": (body: unknown) => ({ body: (onTheBackend = asSaved(body as QuoteToSave)) }),
    });
    const releaseSave = holdSaves();
    fill(quantity(), "41");
    press("Save quote");
    await waitFor(() => expect(button("Save quote").disabled).toBe(true));
    fill(quantity(), "40");

    // The save's reply is drawn while the read that follows it is still on its way, as in a browser.
    const releaseRead = holdReads("/quotes/7");
    releaseSave();
    expect(await panel("Details").findByText(/^Last changed by Dana Whitfield/)).toBeTruthy();
    await act(async () => {});
    releaseRead();
    expect(await screen.findByText("Quote saved.")).toBeTruthy();
    expect(quantity().value).toBe("40");

    press("Save quote");
    await waitFor(() => expect(writes(calls)).toHaveLength(2));
    expect((calls.filter((call) => call.method === "PATCH")[1].body as QuoteToSave).lines[0].quantity).toBe(40);
  });

  it("shows what was saved when the read after the save fails, not what it read before", async () => {
    let down = false;
    await showQuote(DRAFT, { "GET /quotes/7": () => (down ? FAILED : { body: DRAFT }) });
    fill(quantity(), "50");
    down = true;
    press("Save quote");
    expect(await screen.findByText("Quote saved.")).toBeTruthy();
    // The save's own reply is the newest there is. What the page read before it is older.
    await act(async () => {});
    expect(quantity().value).toBe("50");
    expect(sheet().getByText("50")).toBeTruthy();
  });

  it("shows the form to add its first line when it has none", async () => {
    await showQuote({ ...DRAFT, lines: [], subtotal_cents: 0, tax_cents: 0, total_cents: 0 });
    expect(button("Add product")).toBeTruthy();
    expect(sheetTotal()).toBe("Total$0.00");
  });
});

describe("Mark as sent", () => {
  it("asks first, then sends, and the page shows the quote with no form", async () => {
    const { calls } = await showQuote();
    press("Mark as sent");
    await opened("Mark QT-0004 as sent?");
    expect(
      within(dialog()!).getByText("It can't be changed after this. To change it later, copy it to a new draft."),
    ).toBeTruthy();
    expect(writes(calls)).toEqual([]);
    await confirm("Mark as sent");
    expect(await screen.findByText("Quote sent.")).toBeTruthy();
    expect(writes(calls)).toEqual(["POST /quotes/7/send"]);
    await waitFor(() => expect(form()).toBeNull());
    expect(dialog()).toBeNull();
    expect(headerButtons()).toEqual(["Accept", "Decline", "Copy to new draft", "Download PDF"]);
  });

  it("saves anything typed first, so what's sent is what's on screen", async () => {
    const { calls } = await showQuote();
    fill(quantity(), "41");
    press("Mark as sent");
    await confirm("Mark as sent");
    expect(await screen.findByText("Quote sent.")).toBeTruthy();
    expect(writes(calls)).toEqual(["PATCH /quotes/7", "POST /quotes/7/send"]);
  });

  it("changes nothing on Cancel", async () => {
    const { calls } = await showQuote();
    press("Mark as sent");
    await confirm("Cancel");
    expect(dialog()).toBeNull();
    expect(writes(calls)).toEqual([]);
  });

  it("doesn't ask while a box can't be read, and shows which", async () => {
    const { calls } = await showQuote();
    fill(quantity(), "0");
    press("Mark as sent");
    expect(await screen.findByText("Enter a whole number from 1 to 1,000,000")).toBeTruthy();
    expect(dialog()).toBeNull();
    expect(writes(calls)).toEqual([]);
  });

  it("says why when it's refused, leaving a draft with what was typed saved", async () => {
    const refusal = "Add the company's name in Company settings first.";
    const { calls } = await showQuote(DRAFT, {
      "POST /quotes/7/send": () => ({ status: 409, body: { detail: refusal } }),
    });
    fill(quantity(), "41");
    press("Mark as sent");
    await confirm("Mark as sent");
    expect(await screen.findByText(refusal)).toBeTruthy();
    expect(writes(calls)).toEqual(["PATCH /quotes/7", "POST /quotes/7/send"]);
    expect(dialog()).toBeNull();
    expect(form()).toBeTruthy();
    expect(quantity().value).toBe("41");
  });

  it("puts a refusal about the valid-until date beside the date", async () => {
    await showQuote(DRAFT, {
      "POST /quotes/7/send": () => ({
        status: 422,
        body: { detail: "Check the form.", fields: { valid_until: "Choose a valid-until date from today on." } },
      }),
    });
    press("Mark as sent");
    await confirm("Mark as sent");
    expect(await screen.findByText("Choose a valid-until date from today on.")).toBeTruthy();
    expect(screen.getByLabelText("Valid until").getAttribute("aria-invalid")).toBe("true");
  });

  it("doesn't send when the save before it fails", async () => {
    const { calls } = await showQuote(DRAFT, { "PATCH /quotes/7": () => FAILED });
    fill(quantity(), "41");
    press("Mark as sent");
    await confirm("Mark as sent");
    expect(await screen.findByText("Something went wrong.")).toBeTruthy();
    expect(writes(calls)).toEqual(["PATCH /quotes/7"]);
  });
});

describe("Download PDF", () => {
  it("downloads the quote under its number", async () => {
    const saved = savedFiles();
    const { calls } = await showQuote(SENT);
    press("Download PDF");
    await waitFor(() => expect(saved).toEqual(["QT-0004.pdf"]));
    expect(reads(calls, "/quotes/7/pdf")).toBe(1);
    expect(writes(calls)).toEqual([]);
  });

  it("saves a draft's changes first, because the PDF is made from the quote as saved", async () => {
    const saved = savedFiles();
    const { calls } = await showQuote();
    fill(quantity(), "41");
    press("Download PDF");
    await waitFor(() => expect(saved).toEqual(["QT-0004.pdf"]));
    const order = calls.filter((call) => call.method === "PATCH" || call.path.endsWith("/pdf"));
    expect(order.map((call) => `${call.method} ${call.path}`)).toEqual(["PATCH /quotes/7", "GET /quotes/7/pdf"]);
  });

  it("downloads an untouched draft without saving it", async () => {
    const saved = savedFiles();
    const { calls } = await showQuote();
    press("Download PDF");
    await waitFor(() => expect(saved).toEqual(["QT-0004.pdf"]));
    expect(writes(calls)).toEqual([]);
  });

  it("says why when the backend refuses, and downloads nothing", async () => {
    const saved = savedFiles();
    const refusal = "Add the company's name in Company settings first.";
    await showQuote(DRAFT, { "GET /quotes/7/pdf": () => ({ status: 409, body: { detail: refusal } }) });
    press("Download PDF");
    expect(await screen.findByText(refusal)).toBeTruthy();
    expect(saved).toEqual([]);
  });

  it("downloads nothing when the save before it fails", async () => {
    const saved = savedFiles();
    const { calls } = await showQuote(DRAFT, { "PATCH /quotes/7": () => FAILED });
    fill(quantity(), "41");
    press("Download PDF");
    expect(await screen.findByText("Something went wrong.")).toBeTruthy();
    expect(reads(calls, "/quotes/7/pdf")).toBe(0);
    expect(saved).toEqual([]);
  });
});

describe("Copy to new draft", () => {
  const COPY: SavedQuote = { ...DRAFT, id: 15, number: "QT-0012" };

  it("opens the copy and says its number", async () => {
    const { calls } = await showQuote(SENT, { "POST /quotes/7/copy": COPY, "GET /quotes/15": COPY });
    press("Copy to new draft");
    expect(await titled("QT-0012")).toBeTruthy();
    expect(await screen.findByText("Copied to QT-0012.")).toBeTruthy();
    expect(writes(calls)).toEqual(["POST /quotes/7/copy"]);
    expect(form()).toBeTruthy();
  });

  it("copies once, however quickly it's pressed", async () => {
    const { calls } = await showQuote(SENT, { "POST /quotes/7/copy": COPY, "GET /quotes/15": COPY });
    const release = holdSaves();
    press("Copy to new draft");
    press("Copy to new draft");
    release();
    await titled("QT-0012");
    expect(writes(calls)).toEqual(["POST /quotes/7/copy"]);
  });

  it("says why when it's refused", async () => {
    const refusal = "This deal is closed, so it can't take a new quote.";
    await showQuote(SENT, { "POST /quotes/7/copy": () => ({ status: 409, body: { detail: refusal } }) });
    press("Copy to new draft");
    expect(await screen.findByText(refusal)).toBeTruthy();
    expect(screen.getByText("QT-0004", { selector: "h1" })).toBeTruthy();
  });

  it.each([DRAFT, SENT, DECLINED])("isn't offered once the deal is closed: $status", async (quote) => {
    await showQuote({ ...quote, deal: { ...quote.deal, open: false } });
    expect(headerButtons()).not.toContain("Copy to new draft");
    expect(headerButtons()).toContain("Download PDF");
  });
});

describe("a sent quote's page", () => {
  it("shows the quote with no form, and Accept as its main button", async () => {
    await showQuote(SENT);
    expect(headerButtons()).toEqual(["Accept", "Decline", "Copy to new draft", "Download PDF"]);
    expect(button("Accept").className).toContain("btn-primary");
    expect(button("Decline").className).not.toContain("btn-danger");
    expect(form()).toBeNull();
    expect(document.querySelector("input, textarea")).toBeNull();
    expect(details()).toEqual(["DateNov 5, 2026", "Valid untilDec 5, 2099", "SentNov 6, 2026"]);
    expect(panel("Details").getByText(/^Last changed by Dana Whitfield on/)).toBeTruthy();
    expect(sheet().queryByText("Draft")).toBeNull();
    expect(sheetTotal()).toBe("Total$26,116.94");
    const title = titleRow();
    expect(within(title).getByText("Sent")).toBeTruthy();
  });

  it("shows as Expired once its valid-until date has passed, and can still be accepted or declined", async () => {
    await showQuote({ ...SENT, valid_until: LONG_AGO });
    const title = titleRow();
    expect(within(title).getByText("Expired")).toBeTruthy();
    expect(within(title).queryByText("Sent")).toBeNull();
    expect(headerButtons()).toEqual(["Accept", "Decline", "Copy to new draft", "Download PDF"]);
  });

  it.each([
    [
      "the deal has an accepted quote",
      { accepted_quote: "QT-0003" },
      "This deal already has an accepted quote, QT-0003.",
    ],
    ["the deal is closed", { open: false }, "This deal is closed, so its quotes can't be accepted."],
  ])("has no Accept, and says why, when %s", async (_when, deal, reason) => {
    await showQuote({ ...SENT, deal: { ...SENT.deal, ...deal } });
    expect(headerButtons()).not.toContain("Accept");
    expect(headerButtons()).toContain("Decline");
    expect(screen.getByText(reason)).toBeTruthy();
  });
});

describe("Accept", () => {
  const WON = {
    quote: ACCEPTED,
    changes: {
      deal_name: "Renewal and upgrade",
      deal_value: 23988,
      close_date: "2026-11-20",
      new_customer: "Sam Carter",
    },
  };

  it("asks first, naming what it will change on the deal, then says what changed", async () => {
    const { calls } = await showQuote(SENT, { "POST /quotes/7/accept": WON });
    press("Accept");
    await opened("Accept QT-0004?");
    expect(
      within(dialog()!).getByText(
        "Renewal and upgrade will move to Won with a value of $23,988. This can't be undone.",
      ),
    ).toBeTruthy();
    expect(writes(calls)).toEqual([]);
    await confirm("Accept quote");
    expect(
      await screen.findByText(
        "Quote accepted. Renewal and upgrade is now Won at $23,988. Close date set to today. Sam Carter is now a customer.",
      ),
    ).toBeTruthy();
    expect(writes(calls)).toEqual(["POST /quotes/7/accept"]);
    expect(dialog()).toBeNull();
  });

  it("leaves out the customer when nobody became one", async () => {
    const changes = { ...WON.changes, new_customer: null };
    await showQuote(SENT, { "POST /quotes/7/accept": { ...WON, changes } });
    press("Accept");
    await confirm("Accept quote");
    expect(
      await screen.findByText("Quote accepted. Renewal and upgrade is now Won at $23,988. Close date set to today."),
    ).toBeTruthy();
  });

  it("accepts once, however quickly the button is pressed", async () => {
    const { calls } = await showQuote(SENT, { "POST /quotes/7/accept": WON });
    press("Accept");
    const accept = (await opened()).getByText("Accept quote", { selector: "button" });
    const release = holdSaves();
    fireEvent.click(accept);
    fireEvent.click(accept);
    release();
    await screen.findByText(/^Quote accepted\./);
    expect(writes(calls)).toEqual(["POST /quotes/7/accept"]);
  });

  it("says why when it's refused, such as a teammate accepting another quote first", async () => {
    const refusal = "This deal already has an accepted quote, QT-0003.";
    await showQuote(SENT, { "POST /quotes/7/accept": () => ({ status: 409, body: { detail: refusal } }) });
    press("Accept");
    await confirm("Accept quote");
    expect(await screen.findAllByText(refusal)).not.toHaveLength(0);
    expect(dialog()).toBeNull();
  });

  it.each([
    [2398800, 23988],
    [2399650, 23997],
    [2399649, 23996],
    [50, 1],
    [49, 0],
  ])("names the deal's value as the subtotal to the nearest dollar, halves up: %i cents", (cents, dollars) => {
    expect(dealValue(cents)).toBe(dollars);
  });
});

describe("Decline", () => {
  it("asks first, then declines and says so", async () => {
    const { calls } = await showQuote(SENT);
    press("Decline");
    await opened("Decline QT-0004?");
    expect(within(dialog()!).getByText("This can't be undone.")).toBeTruthy();
    const main = within(dialog()!).getByText("Decline quote", { selector: "button" });
    expect(main.className).not.toContain("btn-danger");
    await confirm("Decline quote");
    expect(await screen.findByText("Quote declined.")).toBeTruthy();
    expect(writes(calls)).toEqual(["POST /quotes/7/decline"]);
    await waitFor(() => expect(headerButtons()).toEqual(["Copy to new draft", "Download PDF"]));
  });

  it("says why when it's refused", async () => {
    const refusal = "QT-0004 has already been accepted.";
    await showQuote(SENT, { "POST /quotes/7/decline": () => ({ status: 409, body: { detail: refusal } }) });
    press("Decline");
    await confirm("Decline quote");
    expect(await screen.findByText(refusal)).toBeTruthy();
  });
});

describe("an accepted or declined quote's page", () => {
  it.each([
    [ACCEPTED, "Accepted", "AcceptedNov 20, 2026", ["Download PDF"]],
    [DECLINED, "Declined", "DeclinedNov 21, 2026", ["Copy to new draft", "Download PDF"]],
  ] as const)(
    "shows a $0.status quote with the day it was decided and no main button",
    async (quote, chip, day, buttons) => {
      await showQuote(quote);
      const title = titleRow();
      expect(within(title).getByText(chip)).toBeTruthy();
      expect(headerButtons()).toEqual(buttons);
      expect(details()).toEqual(["DateNov 5, 2026", "Valid untilDec 5, 2099", "SentNov 6, 2026", day]);
      expect(form()).toBeNull();
      expect(document.querySelector(".btn-primary")).toBeNull();
      // Only a sent quote says why it can't be accepted.
      expect(screen.queryByText(/accepted quote, QT-/)).toBeNull();
    },
  );
});

describe("a quote that can't be shown", () => {
  it.each(["/quotes/999", "/quotes/abc", "/quotes/0", "/quotes/7.5"])("says %s no longer exists", async (address) => {
    mockApi({ "GET /quotes/999": () => ({ status: 404, body: { detail: "Quote not found" } }) });
    show(address);
    expect(await titled("This quote no longer exists")).toBeTruthy();
    expect(link("Back to Quotes").getAttribute("href")).toBe("/quotes");
  });

  it("offers to try again when it couldn't be read", async () => {
    let fails = true;
    mockApi({ "GET /quotes/7": () => (fails ? FAILED : { body: SENT }), "GET /products": PRODUCTS });
    show("/quotes/7");
    expect(await screen.findByText("Couldn't load this.")).toBeTruthy();
    fails = false;
    press("Try again");
    expect(await titled("QT-0004")).toBeTruthy();
  });
});

describe("a new draft's page", () => {
  function newDraft(routes: Routes = {}) {
    const calls = mockApi({ "GET /products": PRODUCTS, "GET /quotes/new?deal_id=12": NEW, ...routes });
    show("/quotes/new?deal=12");
    return calls;
  }

  it("starts from the deal and the settings, with Save quote alone and nothing saved", async () => {
    const calls = newDraft();
    expect(await titled("New quote")).toBeTruthy();
    expect(headerButtons()).toEqual(["Save quote"]);
    expect(link("Renewal and upgrade").getAttribute("href")).toBe("/deals/12");
    expect(details()).toEqual(["DateNov 5, 2026"]);
    expect(panel("Details").queryByText(/^Added/)).toBeNull();
    expect((screen.getByLabelText("Valid until") as HTMLInputElement).value).toBe(SOMEDAY);
    expect(sheet().getByText("Harbor & Pine")).toBeTruthy();
    expect(sheet().getByText("Draft")).toBeTruthy();
    expect(sheet().queryByText("Number")).toBeNull();
    expect(writes(calls)).toEqual([]);
  });

  it("is created by the first save, which opens the quote under its new number", async () => {
    const calls = newDraft({ "POST /quotes": () => ({ status: 201, body: DRAFT }), "GET /quotes/7": DRAFT });
    await titled("New quote");
    fireEvent.click(button("Add product"));
    fireEvent.click(await screen.findByText(PRODUCTS[0].name, { selector: '[role="option"] span' }));
    press("Save quote");
    expect(await titled("QT-0004")).toBeTruthy();
    expect(await screen.findByText("Quote saved.")).toBeTruthy();
    expect(calls.filter((call) => call.method === "POST")).toEqual([
      {
        method: "POST",
        path: "/quotes",
        body: {
          deal_id: 12,
          valid_until: SOMEDAY,
          lines: [{ product_id: 1, description: null, quantity: 1, unit_price_cents: 48000 }],
        },
      },
    ]);
  });

  it("is created once, however quickly Save quote is pressed", async () => {
    const calls = newDraft({ "POST /quotes": () => ({ status: 201, body: DRAFT }), "GET /quotes/7": DRAFT });
    await titled("New quote");
    const release = holdSaves();
    press("Save quote");
    press("Save quote");
    release();
    await titled("QT-0004");
    expect(writes(calls)).toEqual(["POST /quotes"]);
  });

  // What the first save makes of a form with one line, a license.
  const CREATED: SavedQuote = {
    ...DRAFT,
    lines: [{ ...LICENSES, description: null, quantity: 1, unit_price_cents: 48000, amount_cents: 48000 }],
  };

  /** Types a quantity while the first save is on its way, and waits for the quote's own page to open. */
  async function typeDuringTheFirstSave() {
    const calls = newDraft({
      "POST /quotes": () => ({ status: 201, body: CREATED }),
      "GET /quotes/7": CREATED,
      "PATCH /quotes/7": () => ({ body: CREATED }),
    });
    await titled("New quote");
    fireEvent.click(button("Add product"));
    fireEvent.click(await screen.findByText(PRODUCTS[0].name, { selector: '[role="option"] span' }));
    const release = holdSaves();
    press("Save quote");
    await waitFor(() => expect(button("Save quote").disabled).toBe(true));
    const box = lineBox(1, LICENSES.name, "Quantity");
    box.focus();
    fill(box, "3");
    release();
    await titled("QT-0004");
    return calls;
  }

  it("keeps what's typed while the first save is on its way, still to be saved, in the box that had focus", async () => {
    const calls = await typeDuringTheFirstSave();
    expect(lineBox(1, LICENSES.name, "Quantity").value).toBe("3");
    await waitFor(() => expect(document.activeElement).toBe(lineBox(1, LICENSES.name, "Quantity")));

    press("Save quote");
    await waitFor(() => expect(writes(calls)).toEqual(["POST /quotes", "PATCH /quotes/7"]));
    expect((calls.find((call) => call.method === "PATCH")!.body as QuoteToSave).lines).toEqual([
      { id: 31, product_id: 1, description: null, quantity: 3, unit_price_cents: 48000 },
    ]);
  });

  it("takes what was typed during the first save once, so reading the page again doesn't bring it back", async () => {
    await typeDuringTheFirstSave();
    expect(lineBox(1, LICENSES.name, "Quantity").value).toBe("3");
    await waitFor(() => expect(screen.getByTestId("held-in-history").textContent).toBe("null"));
  });

  it("stays, with what was typed, when the first save is refused", async () => {
    const refusal = "This deal is closed, so it can't take a new quote.";
    newDraft({ "POST /quotes": () => ({ status: 409, body: { detail: refusal } }) });
    await titled("New quote");
    fill(screen.getByLabelText("Valid until"), "2099-12-24");
    press("Save quote");
    expect(await screen.findByText(refusal)).toBeTruthy();
    expect((screen.getByLabelText("Valid until") as HTMLInputElement).value).toBe("2099-12-24");
    expect(screen.getByText("New quote", { selector: "h1" })).toBeTruthy();
  });

  it("says a closed deal can't take a new quote, with a link to the deal", async () => {
    newDraft({ "GET /quotes/new?deal_id=12": { ...NEW, deal: { ...NEW.deal, open: false } } });
    expect(await screen.findByText("This deal is closed, so it can't take a new quote.")).toBeTruthy();
    expect(link("Renewal and upgrade").getAttribute("href")).toBe("/deals/12");
    expect(screen.queryByText("Save quote", { selector: "button" })).toBeNull();
    expect(form()).toBeNull();
  });

  it.each(["/quotes/new?deal=999", "/quotes/new", "/quotes/new?deal=abc"])(
    "says the deal no longer exists for %s",
    async (address) => {
      mockApi({ "GET /quotes/new?deal_id=999": () => ({ status: 404, body: { detail: "Deal not found" } }) });
      show(address);
      expect(await titled("This deal no longer exists")).toBeTruthy();
      expect(link("Back to Quotes").getAttribute("href")).toBe("/quotes");
    },
  );
});
