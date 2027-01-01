import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fill, holdSaves, user } from "../test-utils";
import { PAUSE_MS } from "./usePreview";
import { DEALS, DRAFT, DRAFT_PAPER, SETTINGS, address, carried, issued, lineOf, sent, showInvoice } from "./test-utils";

const NEW = "/invoices/new";
const SAVED = "/invoices/12";
const ISSUE_WORDS =
  "It gets the next invoice number and can't be changed after. To fix a mistake later, void it and create another.";

function button(name: string) {
  return screen.getByRole("button", { name });
}

function billTo() {
  return screen.getByLabelText<HTMLTextAreaElement>("Bill to");
}

/** The option starting with these words in the list that's open. Found by its words: asking by role takes several times as long. */
function option(words: string) {
  return waitFor(() => {
    const found = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((item) =>
      item.textContent.startsWith(words),
    );
    if (!found) throw new Error(`No option starts with ${words}`);
    return found;
  });
}

/** The deal's picker, found by its id: asking for it by role and name reads the whole page each time. */
function dealPicker() {
  return document.getElementById("invoice-deal");
}

async function chooseDeal(name: string) {
  await user().click(dealPicker()!);
  await user().click(await option(name));
}

async function addLine(product: string) {
  await user().click(screen.getByText("Add line"));
  await user().click(await option(product));
}

function sums() {
  return [...screen.getByRole("region", { name: "Sums" }).querySelectorAll("div")].map((row) => row.textContent);
}

/** A new draft, once its deals and products have been read. */
async function openNew(routes: Record<string, unknown> = {}, query = "") {
  const shown = showInvoice(NEW + query, routes);
  await waitFor(() => expect(dealPicker()).toBeTruthy());
  return shown;
}

/** The saved draft, once it's been read. */
async function openSaved(routes: Record<string, unknown> = {}) {
  const shown = showInvoice(SAVED, { "GET /invoices/12": DRAFT, ...routes });
  await screen.findByRole("group", { name: "Line 3" });
  await screen.findByRole("region", { name: "Sums" });
  return shown;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("a new invoice", () => {
  it("starts as a draft with nothing saved, and its deal to choose from the won deals", async () => {
    const { calls } = await openNew();
    expect(document.querySelector("h1")?.textContent).toBe("Draft invoice");
    expect(screen.queryByLabelText("Delete draft")).toBeNull();

    await user().click(dealPicker()!);
    await option("Annual support");
    expect([...document.querySelectorAll('[role="option"]')].map((item) => item.textContent)).toEqual([
      "Annual supportHarbor & Pine, $36,000",
      "Phone systemFernhill Veterinary, $6,000",
    ]);
    expect(calls.filter((call) => call.method !== "GET" && call.path !== "/invoices/preview")).toEqual([]);
  });

  it("fills Bill to from the deal chosen: its organization, then its main contact", async () => {
    await openNew();
    await chooseDeal("Annual support");
    expect(billTo().value).toBe("Harbor & Pine\nSam Carter");
  });

  it("fills Bill to again when another deal is chosen, with no second line for a deal with no main contact", async () => {
    await openNew({}, "?deal_id=7");
    await waitFor(() => expect(billTo().value).toBe("Harbor & Pine\nSam Carter"));
    await chooseDeal("Phone system");
    expect(billTo().value).toBe("Fernhill Veterinary");
  });

  it("leaves Bill to alone once something has been typed there", async () => {
    await openNew();
    fill(billTo(), "Someone else entirely");
    await chooseDeal("Annual support");
    expect(billTo().value).toBe("Someone else entirely");
  });

  it("has the deal already chosen, and Bill to filled, when it's started from a deal's page", async () => {
    await openNew({}, "?deal_id=7");
    await waitFor(() => expect(billTo().value).toBe("Harbor & Pine\nSam Carter"));
    expect(screen.getByRole("combobox", { name: "Deal" }).textContent).toContain("Annual support");
  });

  it("says there's nothing to invoice when no deal is won", async () => {
    showInvoice(NEW, { "GET /deals": DEALS.filter((deal) => deal.stage !== "won") });
    expect(await screen.findByText("No won deals yet. An invoice is for a won deal.")).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Deal" })).toBeNull();
  });
});

describe("the lines", () => {
  it("are picked from the active products, each with its unit price", async () => {
    await openNew();
    await user().click(button("Add line"));
    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual([
      "Standard license$480.00",
      "Annual support plan$3,600.00",
      "Extra user seat$49.50",
    ]);
  });

  it("start as the product's name, its price and a quantity of 1, each of which can be changed", async () => {
    await openNew();
    await addLine("Annual support plan");
    const line = lineOf(1);
    expect(line.getByLabelText<HTMLInputElement>("Description").value).toBe("Annual support plan");
    expect(line.getByLabelText<HTMLInputElement>("Quantity").value).toBe("1");
    expect(line.getByLabelText<HTMLInputElement>("Unit price").value).toBe("3600.00");
    expect(line.getByLabelText("Amount").textContent).toBe("$3,600.00");

    fill(line.getByLabelText("Quantity"), "3");
    fill(line.getByLabelText("Unit price"), "1,200.50");
    expect(line.getByLabelText("Amount").textContent).toBe("$3,601.50");
  });

  it("stay in the order they were added, and one product can be on several", async () => {
    // The saved draft's three lines, and one more for a product that's already on it. Each pick takes a
    // tenth of a second, so the test makes only the one it needs.
    await openSaved();
    await addLine("Standard license");
    const names = [1, 2, 3, 4].map((place) => lineOf(place).getByLabelText<HTMLInputElement>("Description").value);
    expect(names).toEqual(["Standard license", "Annual support plan", "Extra user seat", "Standard license"]);
  });

  it("each have Remove, named for what it removes", async () => {
    await openSaved();
    await user().click(button("Remove Annual support plan"));
    expect(screen.queryByRole("group", { name: "Line 3" })).toBeNull();
    expect(lineOf(2).getByLabelText<HTMLInputElement>("Description").value).toBe("Extra user seat");
  });

  it("add up beside the lines as they're typed, with the tax from the settings", async () => {
    await openSaved();
    expect(sums()).toEqual(["Subtotal$4,708.50", "Sales tax (8.875%)$417.88", "Total$5,126.38"]);

    fill(lineOf(1).getByLabelText("Quantity"), "1");
    expect(sums()).toEqual(["Subtotal$4,228.50", "Sales tax (8.875%)$375.28", "Total$4,603.78"]);
  });

  it("call a blank tax label Tax, and leave the tax out at a rate of 0%", async () => {
    await openSaved({ "GET /settings": { ...SETTINGS, tax_label: null } });
    expect(sums()[1]).toBe("Tax (8.875%)$417.88");
  });

  it("show no tax line at a rate of 0%", async () => {
    await openSaved({ "GET /settings": { ...SETTINGS, tax_rate: "0" } });
    expect(sums()).toEqual(["Subtotal$4,708.50", "Total$4,708.50"]);
  });
});

describe("the checks on a draft", () => {
  it("put each message beside its field, and send nothing", async () => {
    const { calls } = await openNew();
    await user().click(button("Save draft"));

    expect(await screen.findByText("Choose a won deal")).toBeTruthy();
    expect(screen.getByText("Enter who the invoice is for")).toBeTruthy();
    expect(screen.getByText("Add at least one line")).toBeTruthy();
    expect(sent(calls, "POST", "/invoices")).toEqual([]);
  });

  it("put a line's messages beside that line", async () => {
    const { calls } = await openSaved();
    fill(lineOf(2).getByLabelText("Description"), " ");
    fill(lineOf(2).getByLabelText("Quantity"), "0");
    fill(lineOf(3).getByLabelText("Unit price"), "four");
    await user().click(button("Save draft"));

    expect(await lineOf(2).findByText("Enter a description")).toBeTruthy();
    expect(lineOf(2).getByText("Enter a whole number from 1 to 1,000,000")).toBeTruthy();
    expect(lineOf(3).getByText("Enter a price in dollars and cents, such as 49.50")).toBeTruthy();
    expect(lineOf(1).queryByRole("alert")).toBeNull();
    expect(sent(calls, "PATCH", "/invoices/12")).toEqual([]);
  });

  it("refuse an invoice with nothing to pay", async () => {
    await openNew({}, "?deal_id=7");
    await addLine("Extra user seat");
    fill(lineOf(1).getByLabelText("Unit price"), "0");
    await user().click(button("Save draft"));
    expect(await screen.findByText("An invoice needs a total above $0.00")).toBeTruthy();
  });

  describe("about the lines as a whole", () => {
    const TOO_MUCH = "Keep the subtotal to $1 trillion or less";

    /** A draft refused for its subtotal, over by one line's quantity and price. */
    async function refusedForItsSubtotal() {
      await openSaved();
      fill(lineOf(1).getByLabelText("Quantity"), "1,000,000");
      fill(lineOf(1).getByLabelText("Unit price"), "1,000,000.01");
      fireEvent.click(button("Save draft"));
      await screen.findByText(TOO_MUCH);
    }

    it.each(["Unit price", "Quantity"])("go once a line's %s puts them right", async (label) => {
      await refusedForItsSubtotal();
      fill(lineOf(1).getByLabelText(label), "5");
      await waitFor(() => expect(screen.queryByText(TOO_MUCH)).toBeNull());
    });

    it("go once the line that put them wrong is removed", async () => {
      await refusedForItsSubtotal();
      fireEvent.click(screen.getAllByRole("button", { name: /^Remove / })[0]);
      await waitFor(() => expect(screen.queryByText(TOO_MUCH)).toBeNull());
    });

    it("come back if a price is retyped too high again, and leave a line's own message alone", async () => {
      await refusedForItsSubtotal();
      fill(lineOf(2).getByLabelText("Description"), " ");
      expect(await lineOf(2).findByText("Enter a description")).toBeTruthy();

      fill(lineOf(1).getByLabelText("Unit price"), "");
      await waitFor(() => expect(screen.queryByText(TOO_MUCH)).toBeNull());
      expect(lineOf(2).getByText("Enter a description")).toBeTruthy();

      fill(lineOf(1).getByLabelText("Unit price"), "2,000,000");
      expect(await screen.findByText(TOO_MUCH)).toBeTruthy();
      expect(lineOf(2).getByText("Enter a description")).toBeTruthy();
    });

    it("come back once the lines have been as saved for a moment, which fills the form again", async () => {
      await openSaved();
      const boxes = () => ["Quantity", "Unit price"].map((label) => lineOf(1).getByLabelText<HTMLInputElement>(label));
      const type = (values: string[]) => boxes().forEach((box, place) => fill(box, values[place]));
      const saved = boxes().map((box) => box.value);

      type(["1,000,000", "1,000,000.01"]);
      fireEvent.click(button("Save draft"));
      await screen.findByText(TOO_MUCH);
      type(saved);
      await waitFor(() => expect(screen.queryByText(TOO_MUCH)).toBeNull());
      await act(async () => {});
      type(["1,000,000", "1,000,000.01"]);
      expect(await screen.findByText(TOO_MUCH)).toBeTruthy();
    });

    it("aren't shown before a save", async () => {
      await openSaved();
      fill(lineOf(1).getByLabelText("Quantity"), "1,000,000");
      fill(lineOf(1).getByLabelText("Unit price"), "1,000,000.01");
      await act(async () => {});
      expect(screen.queryByText(TOO_MUCH)).toBeNull();
    });
  });
});

describe("saving a draft", () => {
  it("sends the deal, Bill to and the lines, never a sum, then stays on the draft's own address", async () => {
    const said = vi.spyOn(toast, "success");
    // Started from the deal's page, so the deal is chosen already: choosing one is tested above.
    const { calls } = await openNew({ "POST /invoices": DRAFT, "GET /invoices/12": DRAFT }, "?deal_id=7");
    await waitFor(() => expect(billTo().value).toBe("Harbor & Pine\nSam Carter"));
    await addLine("Extra user seat");
    fill(lineOf(1).getByLabelText("Quantity"), "2");
    fill(lineOf(1).getByLabelText("Unit price"), "$45");
    await user().click(button("Save draft"));

    await waitFor(() => expect(address()).toBe("/invoices/12"));
    expect(sent(calls, "POST", "/invoices")).toEqual([
      {
        deal_id: 7,
        bill_to: "Harbor & Pine\nSam Carter",
        lines: [{ product_id: 3, description: "Extra user seat", quantity: 2, unit_price_cents: 4500 }],
      },
    ]);
    expect(said).toHaveBeenCalledWith("Draft saved.");
    expect(await screen.findByRole("link", { name: "Annual support" })).toBeTruthy();
  });

  it("saves a saved draft's Bill to and lines to its own address, with the deal as a link, not a picker", async () => {
    const { calls } = await openSaved({ "PATCH /invoices/12": DRAFT });
    expect(screen.getByRole("link", { name: "Annual support" }).getAttribute("href")).toBe("/deals/7");
    expect(screen.queryByRole("combobox", { name: "Deal" })).toBeNull();

    fill(billTo(), "Harbor & Pine\n48 Orchard Row");
    await user().click(button("Save draft"));

    await waitFor(() => expect(sent(calls, "PATCH", "/invoices/12")).toHaveLength(1));
    const [body] = sent(calls, "PATCH", "/invoices/12") as Record<string, unknown>[];
    expect(body.bill_to).toBe("Harbor & Pine\n48 Orchard Row");
    expect(Object.keys(body).sort()).toEqual(["bill_to", "lines"]);
    expect(address()).toBe(SAVED);
  });

  it("saves once, however quickly Save draft is pressed", async () => {
    const { calls } = await openSaved({ "PATCH /invoices/12": DRAFT });
    const release = holdSaves();
    fireEvent.click(button("Save draft"));
    fireEvent.click(button("Save draft"));
    await act(async () => release());
    await waitFor(() => expect(sent(calls, "PATCH", "/invoices/12")).toHaveLength(1));
  });

  it("saves on Enter in a one-line box, and never issues", async () => {
    const { calls } = await openSaved({ "PATCH /invoices/12": DRAFT });
    await user().type(lineOf(1).getByLabelText("Quantity"), "{Enter}");
    await waitFor(() => expect(sent(calls, "PATCH", "/invoices/12")).toHaveLength(1));
    expect(sent(calls, "POST", "/invoices/12/issue")).toEqual([]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("puts the backend's message for a line beside that line", async () => {
    const archived = "This product is archived. Choose an active one";
    await openSaved({
      "PATCH /invoices/12": () => ({
        status: 422,
        body: { detail: "Check the form.", fields: { "lines.1.product_id": archived, bill_to: "Too long" } },
      }),
    });
    await user().click(button("Save draft"));
    expect(await lineOf(2).findByText(archived)).toBeTruthy();
    expect(screen.getByText("Too long")).toBeTruthy();
  });

  it.each([
    [500, "Something went wrong."],
    [409, "This invoice has been issued, so it can't be changed. To fix a mistake, void it and create another."],
    [404, "Invoice not found"],
  ])("keeps what was typed when the save gets a %i, and says why", async (status, detail) => {
    const failed = vi.spyOn(toast, "error");
    await openSaved({ "PATCH /invoices/12": () => ({ status, body: { detail } }) });
    fill(billTo(), "Typed and not to be lost");
    await user().click(button("Save draft"));

    await waitFor(() => expect(failed).toHaveBeenCalledWith(detail));
    expect(billTo().value).toBe("Typed and not to be lost");
    expect(address()).toBe(SAVED);
  });
});

describe("issuing", () => {
  const ISSUED = issued({ number: "INV-0042" });

  it("asks first, in the spec's words, and issues once it's confirmed", async () => {
    const said = vi.spyOn(toast, "success");
    const { calls } = await openSaved({ "POST /invoices/12/issue": ISSUED });
    await user().click(button("Issue invoice"));

    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByText("Issue this invoice?")).toBeTruthy();
    expect(dialog.getByText(ISSUE_WORDS)).toBeTruthy();
    expect(sent(calls, "POST", "/invoices/12/issue")).toEqual([]);

    await user().click(dialog.getByRole("button", { name: "Issue invoice" }));
    await waitFor(() => expect(said).toHaveBeenCalledWith("Invoice INV-0042 issued."));
    expect(sent(calls, "POST", "/invoices/12/issue")).toHaveLength(1);
    expect(sent(calls, "PATCH", "/invoices/12")).toEqual([]); // Nothing had changed, so nothing was saved.
  });

  it("saves what's typed first, and only then asks", async () => {
    const { calls } = await openSaved({ "PATCH /invoices/12": DRAFT, "POST /invoices/12/issue": ISSUED });
    fill(lineOf(1).getByLabelText("Quantity"), "5");
    await user().click(button("Issue invoice"));

    await screen.findByRole("alertdialog");
    const [saved] = sent(calls, "PATCH", "/invoices/12") as { lines: { quantity: number }[] }[];
    expect(saved.lines[0].quantity).toBe(5);
  });

  it("stops at a save that fails, and asks nothing", async () => {
    const { calls } = await openSaved({
      "PATCH /invoices/12": () => ({ status: 500, body: { detail: "Something went wrong." } }),
    });
    fill(billTo(), "Changed");
    await user().click(button("Issue invoice"));
    await waitFor(() => expect(sent(calls, "PATCH", "/invoices/12")).toHaveLength(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(sent(calls, "POST", "/invoices/12/issue")).toEqual([]);
  });

  it("stops at a draft that breaks a rule, with its message", async () => {
    await openSaved();
    fill(billTo(), "");
    await user().click(button("Issue invoice"));
    expect(await screen.findByText("Enter who the invoice is for")).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("saves a new draft, then asks about it at its own address", async () => {
    const { calls } = await openNew({ "POST /invoices": DRAFT, "GET /invoices/12": DRAFT }, "?deal_id=7");
    await waitFor(() => expect(billTo().value).not.toBe(""));
    await addLine("Extra user seat");
    await user().click(button("Issue invoice"));

    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    expect(address()).toBe("/invoices/12");
    expect(sent(calls, "POST", "/invoices")).toHaveLength(1);
    // The address no longer carries the question, so a refresh after Cancel doesn't ask again.
    await waitFor(() => expect(carried()).toBeNull());
  });

  it("says why when the backend refuses, such as with no company name saved", async () => {
    const failed = vi.spyOn(toast, "error");
    const refusal = "Enter the company name in Company settings before issuing an invoice.";
    await openSaved({ "POST /invoices/12/issue": () => ({ status: 409, body: { detail: refusal } }) });
    await user().click(button("Issue invoice"));
    await user().click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Issue invoice" }));
    await waitFor(() => expect(failed).toHaveBeenCalledWith(refusal));
    expect(screen.getByRole("heading", { level: 1, name: "Draft invoice" })).toBeTruthy();
  });
});

describe("deleting a draft", () => {
  it("asks first, naming the deal, then goes back to Invoices and says so", async () => {
    const said = vi.spyOn(toast, "success");
    const { calls } = await openSaved({ "DELETE /invoices/12": () => ({ status: 204, body: null }) });
    await user().click(button("Delete draft"));

    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByText("Delete this draft invoice for Annual support?")).toBeTruthy();
    expect(dialog.getByText("This can't be undone.")).toBeTruthy();
    await user().click(dialog.getByRole("button", { name: "Delete draft" }));

    await waitFor(() => expect(address()).toBe("/invoices"));
    expect(sent(calls, "DELETE", "/invoices/12")).toHaveLength(1);
    expect(said).toHaveBeenCalledWith("Draft deleted.");
  });
});

describe("the preview beside the form", () => {
  function previews(calls: { method: string; path: string; body: unknown }[]) {
    return sent(calls, "POST", "/invoices/preview") as { bill_to: string; lines: unknown[] }[];
  }

  it("is the paper as it would be if issued today, asked for from what's typed", async () => {
    const { calls } = await openSaved();
    const paper = within(screen.getByRole("region", { name: "Preview" }));
    await waitFor(() => expect(paper.getByLabelText("Draft invoice, page 1 of 1")).toBeTruthy());
    expect(previews(calls)[0]).toEqual({
      bill_to: "Harbor & Pine\nSam Carter",
      lines: [
        { description: "Standard license", quantity: 2, unit_price_cents: 48000 },
        { description: "Annual support plan", quantity: 1, unit_price_cents: 360000 },
        { description: "Extra user seat", quantity: 3, unit_price_cents: 4950 },
      ],
    });
  });

  it("follows what's typed once typing pauses, and asks nothing while a rule is broken", async () => {
    const { calls } = await openSaved();
    await waitFor(() => expect(previews(calls)).toHaveLength(1));
    // A clock only the test moves, so a slow computer can't run the pause down by itself.
    vi.useFakeTimers();

    fill(billTo(), "");
    await act(() => vi.advanceTimersByTimeAsync(PAUSE_MS * 2));
    expect(previews(calls)).toHaveLength(1);
    expect(screen.getByLabelText("Draft invoice, page 1 of 1")).toBeTruthy(); // The last pages stay.

    fill(billTo(), "Juniper Health");
    await act(() => vi.advanceTimersByTimeAsync(PAUSE_MS - 20));
    expect(previews(calls)).toHaveLength(1);
    await act(() => vi.advanceTimersByTimeAsync(40));
    expect(previews(calls)[1].bill_to).toBe("Juniper Health");
  });

  it("says when it can't be read, and offers to try again", async () => {
    let broken = true;
    const { calls } = await openSaved({
      "POST /invoices/preview": () =>
        broken ? { status: 500, body: { detail: "Something went wrong." } } : { body: DRAFT_PAPER },
    });
    const preview = within(screen.getByRole("region", { name: "Preview" }));
    expect(await preview.findByText("Couldn't load the preview.")).toBeTruthy();

    broken = false;
    await user().click(preview.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(preview.getByLabelText("Draft invoice, page 1 of 1")).toBeTruthy());
    expect(previews(calls)).toHaveLength(2);
    expect(preview.queryByText("Couldn't load the preview.")).toBeNull();
  });
});

// What a teammate does to the same draft meanwhile (IN12).
describe("a draft a teammate changes meanwhile", () => {
  const THEIRS = { ...DRAFT, bill_to: "Harbor & Pine\nAccounts payable", updated_at: "2026-10-31T16:30:00Z" };

  /** The saved draft, whose next read gives what a teammate has since saved. */
  async function openThenChanged(routes: Record<string, unknown> = {}) {
    let reads = 0;
    const shown = await openSaved({
      "GET /invoices/12": () => ({ body: (reads += 1) === 1 ? DRAFT : THEIRS }),
      ...routes,
    });
    return shown;
  }

  it("shows their save when it's read again, if nothing has been typed", async () => {
    const { client } = await openThenChanged();
    await client.refetchQueries();
    await waitFor(() => expect(billTo().value).toBe(THEIRS.bill_to));
  });

  it("keeps what's been typed when their save is read", async () => {
    const { client } = await openThenChanged();
    fill(billTo(), "Typed and not saved yet");
    await client.refetchQueries();
    expect(billTo().value).toBe("Typed and not saved yet");
  });

  it("is read again before Issue asks, and shown in place of asking, so nobody issues what they haven't seen", async () => {
    const said = vi.spyOn(toast, "error");
    const { calls } = await openThenChanged({ "POST /invoices/12/issue": issued() });

    await user().click(button("Issue invoice"));

    await waitFor(() => expect(billTo().value).toBe(THEIRS.bill_to));
    expect(said).toHaveBeenCalledWith("This draft has changed since you opened it. Check it, then issue it.");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(sent(calls, "POST", "/invoices/12/issue")).toEqual([]);

    // Now that it's showing, Issue asks as usual.
    await user().click(button("Issue invoice"));
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
  });

  it("doesn't ask if it can't be read again, and says why", async () => {
    const said = vi.spyOn(toast, "error");
    let reads = 0;
    await openSaved({
      "GET /invoices/12": () =>
        (reads += 1) === 1 ? { body: DRAFT } : { status: 500, body: { detail: "Something went wrong." } },
    });
    await user().click(button("Issue invoice"));
    await waitFor(() => expect(said).toHaveBeenCalledWith("Something went wrong."));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("typing while a save is on its way", () => {
  it("stays in the form, still to be saved, when the save comes back", async () => {
    const said = vi.spyOn(toast, "success");
    const { calls } = await openSaved({ "PATCH /invoices/12": DRAFT });
    fill(lineOf(1).getByLabelText("Quantity"), "5");
    const release = holdSaves();
    await user().click(button("Save draft"));
    await waitFor(() => expect(button("Save draft")).toHaveProperty("disabled", true));
    fill(billTo(), "Typed while it saved");
    release();

    await waitFor(() => expect(said).toHaveBeenCalledWith("Draft saved."));
    expect(billTo().value).toBe("Typed while it saved");
    // It's still to be saved, so the next save sends it.
    await user().click(button("Save draft"));
    await waitFor(() => expect(sent(calls, "PATCH", "/invoices/12")).toHaveLength(2));
    expect((sent(calls, "PATCH", "/invoices/12")[1] as { bill_to: string }).bill_to).toBe("Typed while it saved");
  });

  /** Presses Save draft on the saved draft with a change in it, and holds the save's reply back. */
  async function saveHeldBack() {
    const shown = await openSaved({ "PATCH /invoices/12": DRAFT });
    fill(lineOf(1).getByLabelText("Quantity"), "5");
    const release = holdSaves();
    await user().click(button("Save draft"));
    await waitFor(() => expect(button("Save draft")).toHaveProperty("disabled", true));
    return { ...shown, release };
  }

  const lineGroups = () =>
    screen.getAllByRole("group").filter((group) => /^Line \d+$/.test(group.getAttribute("aria-label") ?? ""));
  const savesSent = (calls: Parameters<typeof sent>[0]) =>
    sent(calls, "PATCH", "/invoices/12") as { lines: { description: string }[] }[];

  it("stays in a line too, which the form keeps as a row in a list", async () => {
    const { calls, release } = await saveHeldBack();
    fill(lineOf(1).getByLabelText("Description"), "Typed while it saved");
    release();

    await waitFor(() => expect(button("Save draft")).toHaveProperty("disabled", false));
    expect(lineOf(1).getByLabelText<HTMLInputElement>("Description").value).toBe("Typed while it saved");
    await user().click(button("Save draft"));
    await waitFor(() => expect(savesSent(calls)).toHaveLength(2));
    expect(savesSent(calls)[1].lines[0].description).toBe("Typed while it saved");
  });

  it("keeps a line removed meanwhile off the page and out of the next save", async () => {
    const { calls, release } = await saveHeldBack();
    await user().click(button("Remove Extra user seat"));
    release();

    await waitFor(() => expect(button("Save draft")).toHaveProperty("disabled", false));
    expect(lineGroups()).toHaveLength(2);
    await user().click(button("Save draft"));
    await waitFor(() => expect(savesSent(calls)).toHaveLength(2));
    expect(savesSent(calls)[1].lines.map((line) => line.description)).toEqual([
      "Standard license",
      "Annual support plan",
    ]);
  });

  it("keeps a line added meanwhile on the page, with its card", async () => {
    const { release } = await saveHeldBack();
    await addLine("Extra user seat");
    release();

    await waitFor(() => expect(button("Save draft")).toHaveProperty("disabled", false));
    expect(lineGroups()).toHaveLength(4);
    expect(lineOf(4).getByLabelText<HTMLInputElement>("Description").value).toBe("Extra user seat");
  });

  it("takes a line typed and a line added meanwhile along with a new draft's first save", async () => {
    await openNew({ "POST /invoices": DRAFT, "GET /invoices/12": DRAFT }, "?deal_id=7");
    await waitFor(() => expect(billTo().value).not.toBe(""));
    await addLine("Extra user seat");
    const release = holdSaves();
    await user().click(button("Save draft"));
    await waitFor(() => expect(button("Save draft")).toHaveProperty("disabled", true));
    fill(lineOf(1).getByLabelText("Description"), "Typed while it saved");
    await addLine("Standard license");
    release();

    // The draft's own page has a card for each line that was on screen, not the three the save's reply has.
    await waitFor(() => expect(address()).toBe("/invoices/12"));
    await waitFor(() => expect(lineGroups()).toHaveLength(2));
    const shown = [1, 2].map((place) => lineOf(place).getByLabelText<HTMLInputElement>("Description").value);
    expect(shown).toEqual(["Typed while it saved", "Standard license"]);
  });

  it("keeps a change that's typed back again meanwhile, which leaves the form as it was before", async () => {
    // The save and every read after it answer with a quantity of 5, as the backend would.
    const saved = {
      ...DRAFT,
      lines: [{ ...DRAFT.lines[0], quantity: 5 }, ...DRAFT.lines.slice(1)],
      updated_at: "2026-10-31T17:00:00Z",
    };
    let reads = 0;
    const { calls } = await openSaved({
      "GET /invoices/12": () => ({ body: (reads += 1) === 1 ? DRAFT : saved }),
      "PATCH /invoices/12": saved,
    });
    const quantity = () => lineOf(1).getByLabelText<HTMLInputElement>("Quantity");
    fill(quantity(), "5");
    const release = holdSaves();
    await user().click(button("Save draft"));
    await waitFor(() => expect(button("Save draft")).toHaveProperty("disabled", true));
    fill(quantity(), "2");
    release();

    await waitFor(() => expect(button("Save draft")).toHaveProperty("disabled", false));
    expect(quantity().value).toBe("2");
    // It's still to be saved, so the next save sends it.
    await user().click(button("Save draft"));
    await waitFor(() => expect(sent(calls, "PATCH", "/invoices/12")).toHaveLength(2));
    expect((sent(calls, "PATCH", "/invoices/12")[1] as { lines: { quantity: number }[] }).lines[0].quantity).toBe(2);
  });

  it("is taken along when a new draft's first save moves the page to the draft's own address", async () => {
    await openNew({ "POST /invoices": DRAFT, "GET /invoices/12": DRAFT }, "?deal_id=7");
    await waitFor(() => expect(billTo().value).not.toBe(""));
    await addLine("Extra user seat");
    const release = holdSaves();
    await user().click(button("Save draft"));
    await waitFor(() => expect(button("Save draft")).toHaveProperty("disabled", true));
    fill(billTo(), "Typed while it saved");
    release();

    await waitFor(() => expect(address()).toBe("/invoices/12"));
    await waitFor(() => expect(billTo().value).toBe("Typed while it saved"));
    await waitFor(() => expect(carried()).toBeNull());
  });

  it("stops Issue from asking about a draft that's no longer what's on screen", async () => {
    await openSaved({ "PATCH /invoices/12": DRAFT });
    fill(lineOf(1).getByLabelText("Quantity"), "5");
    const release = holdSaves();
    await user().click(button("Issue invoice"));
    await waitFor(() => expect(button("Save draft")).toHaveProperty("disabled", true));
    fill(billTo(), "Typed while it saved");
    release();

    await waitFor(() => expect(button("Save draft")).toHaveProperty("disabled", false));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(billTo().value).toBe("Typed while it saved");
  });
});

describe("a failed read of a draft that's already showing", () => {
  it("says so above the form, which keeps what it has, and can try again", async () => {
    let reads = 0;
    const { client } = await openSaved({
      "GET /invoices/12": () =>
        (reads += 1) === 2 ? { status: 500, body: { detail: "Something went wrong." } } : { body: DRAFT },
    });
    await client.refetchQueries();

    await user().click(await screen.findByRole("button", { name: "Try again" }));
    expect(billTo().value).toBe(DRAFT.bill_to);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Try again" })).toBeNull());
  });
});

describe("a save that works, when the read after it fails", () => {
  it("leaves what was saved in the form, not what it held before", async () => {
    let reads = 0;
    const saved = { ...DRAFT, bill_to: "Saved by this save", updated_at: "2026-10-31T17:00:00Z" };
    await openSaved({
      "GET /invoices/12": () =>
        (reads += 1) === 1 ? { body: DRAFT } : { status: 500, body: { detail: "Something went wrong." } },
      "PATCH /invoices/12": saved,
    });
    fill(billTo(), "Saved by this save");
    await user().click(button("Save draft"));

    await waitFor(() => expect(button("Save draft")).toHaveProperty("disabled", false));
    await screen.findByRole("button", { name: "Try again" });
    expect(billTo().value).toBe("Saved by this save");
  });
});

describe("a draft left open past midnight", () => {
  it("keeps what's typed while it's read again for the new day", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(2026, 9, 31, 23, 59, 30) });
    const { calls } = await openSaved();
    fill(billTo(), "Typed before midnight");

    await act(() => vi.advanceTimersByTimeAsync(61_000));

    await waitFor(() => expect(calls.filter((call) => call.path === "/invoices/12")).toHaveLength(2));
    expect(billTo().value).toBe("Typed before midnight");
  });

  it("keeps what's typed if that read fails, as it does on a laptop that wakes before its network", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(2026, 9, 31, 23, 59, 30) });
    let reads = 0;
    await openSaved({
      "GET /invoices/12": () =>
        (reads += 1) === 1 ? { body: DRAFT } : { status: 500, body: { detail: "Something went wrong." } },
    });
    fill(billTo(), "Typed before midnight");

    await act(() => vi.advanceTimersByTimeAsync(61_000));

    await screen.findByRole("button", { name: "Try again" });
    expect(billTo().value).toBe("Typed before midnight");
  });
});
