import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { todayIso } from "../../lib/dates";
import { fill, holdSaves, user } from "../../test-utils";
import type { InvoiceDetail } from "../queries";
import { DANA, address, issued, pages, payment, sent, showInvoice } from "../test-utils";

const AT = "/invoices/12";
const PAPER = { pages: pages("INV-0042") };

/** An issued, paid or void invoice's page, once it's been read. */
async function open(invoice: InvoiceDetail, routes: Record<string, unknown> = {}) {
  const shown = showInvoice(AT, { "GET /invoices/12": invoice, "GET /invoices/12/preview": PAPER, ...routes });
  await screen.findByRole("heading", { level: 1, name: invoice.number ?? "" });
  return shown;
}

function panel(name: string) {
  return within(screen.getByRole("region", { name }));
}

function buttons() {
  return screen.getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent);
}

const UNPAID = issued();
const PART_PAID = issued({
  status: "part_paid",
  payments: [payment(5, 50000, { paid_on: "2026-11-12", reference: "Check 1042", method: "check" }), payment(4, 30000)],
});
const OVERDUE = issued({ status: "overdue", days_overdue: 12 });
const PAID = issued({ status: "paid", payments: [payment(5, 200000)] });
const VOID = issued({ status: "void" });

afterEach(() => {
  vi.useRealTimers();
  // The download test stands in for the browser's own URL, which the next test needs back.
  vi.unstubAllGlobals();
});

describe("an issued invoice's page", () => {
  it("is titled with its number and status, and has no form at all", async () => {
    await open(UNPAID);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("INV-0042");
    expect(screen.getByText("Issued")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    for (const draftOnly of ["Save draft", "Issue invoice", "Delete draft", "Add line"]) {
      expect(screen.queryByRole("button", { name: draftOnly })).toBeNull();
    }
  });

  it("shows its paper, as the backend lays it out", async () => {
    const { calls } = await open(UNPAID);
    const paper = await panel("Invoice").findByLabelText("Invoice INV-0042, page 1 of 1");
    expect(paper.textContent).toBe("INV-0042");
    expect(sent(calls, "GET", "/invoices/12/preview")).toHaveLength(1);
  });

  it("says so if its paper can't be read, and can try again", async () => {
    let broken = true;
    await open(UNPAID, {
      "GET /invoices/12/preview": () =>
        broken ? { status: 500, body: { detail: "Something went wrong." } } : { body: PAPER },
    });
    await panel("Invoice").findByRole("button", { name: "Try again" });
    broken = false;
    await user().click(panel("Invoice").getByRole("button", { name: "Try again" }));
    expect(await panel("Invoice").findByLabelText("Invoice INV-0042, page 1 of 1")).toBeTruthy();
  });

  it("links to its deal and its organization, and says who added and last changed it", async () => {
    await open({ ...UNPAID, updated_at: "2026-11-12T15:20:00Z", updated_by: DANA });
    const details = panel("Details");
    expect(details.getByRole("link", { name: "Annual support" }).getAttribute("href")).toBe("/deals/7");
    expect(details.getByRole("link", { name: "Harbor & Pine" }).getAttribute("href")).toBe("/organizations/107");
    expect(details.getByText(/^Added by Alex Rivera on/).textContent).toBe("Added by Alex Rivera on Oct 31, 2026");
    expect(details.getByText(/^Last changed by Dana Whitfield on/)).toBeTruthy();
  });

  it("shows None for the organization once its deal has none", async () => {
    await open({ ...UNPAID, organization: null });
    expect(panel("Details").getByText("None")).toBeTruthy();
  });
});

describe("what each status offers (IN14 to IN18)", () => {
  it.each([
    ["issued, with nothing paid", UNPAID, ["Download PDF", "Void invoice", "Record payment"]],
    [
      "part paid",
      PART_PAID,
      ["Download PDF", "Record payment", "Delete payment of $500.00", "Delete payment of $300.00"],
    ],
    ["overdue, with nothing paid", OVERDUE, ["Download PDF", "Void invoice", "Record payment"]],
    // An overdue invoice with a payment can't be voided either, though its chip doesn't say Part paid (IN15).
    [
      "overdue, with a payment",
      issued({ status: "overdue", days_overdue: 12, payments: [payment(4, 30000)] }),
      ["Download PDF", "Record payment", "Delete payment of $300.00"],
    ],
    ["paid", PAID, ["Download PDF", "Delete payment of $2,000.00"]],
    ["void", VOID, ["Download PDF"]],
  ])("an invoice that's %s", async (_status, invoice, offered) => {
    await open(invoice);
    expect(buttons()).toEqual(offered);
  });
});

describe("the balance", () => {
  function bar() {
    return panel("Balance").getByRole("progressbar", { name: "Paid" });
  }

  it("shows what's still owed, a bar of how much is paid, and the due date", async () => {
    await open(PART_PAID);
    const said = panel("Balance");
    expect(said.getByText(/still owed/).textContent).toBe("$1,200.00 still owed");
    expect(said.getByText(/paid of/).textContent).toBe("$800.00 paid of $2,000.00");
    expect(said.getByText(/^Due/).textContent).toBe("Due Nov 30, 2026");
    expect(bar().getAttribute("aria-valuenow")).toBe("40");
    expect((bar().firstElementChild as HTMLElement).style.width).toBe("40%");
    expect(said.queryByText(/overdue/)).toBeNull();
  });

  it("has an empty bar with nothing paid", async () => {
    await open(UNPAID);
    expect(panel("Balance").getByText(/still owed/).textContent).toBe("$2,000.00 still owed");
    expect(panel("Balance").getByText(/paid of/).textContent).toBe("$0.00 paid of $2,000.00");
    expect(bar().getAttribute("aria-valuenow")).toBe("0");
  });

  it("says how late an overdue invoice is, as the backend counts it", async () => {
    await open(OVERDUE);
    expect(panel("Balance").getByText("12 days overdue").className).toContain("text-raspberry-text");
  });

  it("says 1 day overdue for one day", async () => {
    await open({ ...OVERDUE, days_overdue: 1 });
    expect(panel("Balance").getByText("1 day overdue")).toBeTruthy();
  });

  it("says Paid in full, with a full bar, once paid", async () => {
    await open(PAID);
    expect(panel("Balance").getByText("Paid in full")).toBeTruthy();
    expect(panel("Balance").getByText(/paid of/).textContent).toBe("$2,000.00 paid of $2,000.00");
    expect(bar().getAttribute("aria-valuenow")).toBe("100");
  });

  it("has no bar on a void invoice, which owes nothing", async () => {
    await open(VOID);
    expect(panel("Balance").queryByRole("progressbar")).toBeNull();
    expect(panel("Balance").getByText("Void. It owes nothing.")).toBeTruthy();
  });
});

describe("the payments", () => {
  it("are listed as recorded, each with its date, method, reference, amount and who recorded it", async () => {
    await open(PART_PAID);
    const rows = panel("Payments").getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      "Nov 12, 2026Check$500.00Check 1042, recorded by Dana Whitfield",
      "Nov 12, 2026Bank transfer$300.00Recorded by Dana Whitfield",
    ]);
  });

  it("say so when there are none", async () => {
    await open(UNPAID);
    expect(panel("Payments").getByText("No payments yet.")).toBeTruthy();
  });

  it("can't be recorded on a paid or a void invoice", async () => {
    await open(VOID);
    expect(panel("Payments").queryByRole("button", { name: "Record payment" })).toBeNull();
    expect(panel("Payments").getByText("No payments yet.")).toBeTruthy();
  });
});

describe("recording a payment", () => {
  function box(label: string) {
    return within(screen.getByRole("dialog")).getByLabelText<HTMLInputElement>(label);
  }

  async function openDialog(invoice = PART_PAID, routes: Record<string, unknown> = {}) {
    const shown = await open(invoice, routes);
    await user().click(panel("Payments").getByRole("button", { name: "Record payment" }));
    await screen.findByRole("dialog");
    return shown;
  }

  async function record() {
    await user().click(within(screen.getByRole("dialog")).getByRole("button", { name: "Record payment" }));
  }

  it("starts as today, the whole balance, by bank transfer, with no reference", async () => {
    await openDialog();
    expect(within(screen.getByRole("dialog")).getByText("Record payment", { selector: "h2" })).toBeTruthy();
    expect([box("Date").value, box("Amount").value, box("Method").value, box("Reference").value]).toEqual([
      todayIso(),
      "1200.00",
      "bank_transfer",
      "",
    ]);
    const methods = [...box("Method").querySelectorAll("option")].map((option) => option.textContent);
    expect(methods).toEqual(["Bank transfer", "Card", "Check", "Cash", "Other"]);
  });

  it("sends the date, the amount in whole cents, the method and the reference, and says so", async () => {
    const said = vi.spyOn(toast, "success");
    const { calls } = await openDialog(PART_PAID, { "POST /invoices/12/payments": PAID });
    fill(box("Date"), "2020-01-15");
    fill(box("Amount"), "$1,000.50");
    fill(box("Method"), "card");
    fill(box("Reference"), "  Card ending 4242 ");
    await record();

    await waitFor(() => expect(said).toHaveBeenCalledWith("Payment recorded."));
    expect(sent(calls, "POST", "/invoices/12/payments")).toEqual([
      { paid_on: "2020-01-15", amount_cents: 100050, method: "card", reference: "Card ending 4242" },
    ]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sends no reference when it's left blank", async () => {
    const { calls } = await openDialog(PART_PAID, { "POST /invoices/12/payments": PAID });
    await record();
    await waitFor(() => expect(sent(calls, "POST", "/invoices/12/payments")).toHaveLength(1));
    expect(sent(calls, "POST", "/invoices/12/payments")[0]).toMatchObject({ amount_cents: 120000, reference: null });
  });

  it.each([
    ["Date", "", "Enter a date"],
    ["Date", "2999-01-01", "A payment can't be dated in the future"],
    ["Amount", "lots", "Enter an amount in dollars and cents, such as 49.50"],
    ["Amount", "", "Enter an amount in dollars and cents, such as 49.50"],
    ["Amount", "0", "Enter an amount above $0.00"],
    ["Amount", "1200.01", "That's more than the $1,200.00 still owed"],
    ["Reference", "x".repeat(201), "Keep the reference to 200 characters or fewer"],
  ])("refuses %s of %j with its message, and sends nothing", async (label, typed, message) => {
    const { calls } = await openDialog();
    fill(box(label), typed);
    await record();
    expect(await within(screen.getByRole("dialog")).findByText(message)).toBeTruthy();
    expect(sent(calls, "POST", "/invoices/12/payments")).toEqual([]);
  });

  it("puts the backend's message beside its box, such as when a teammate's payment got there first", async () => {
    const refusal = "That's more than the $200.00 still owed";
    await openDialog(PART_PAID, {
      "POST /invoices/12/payments": () => ({
        status: 422,
        body: { detail: "Check the form.", fields: { amount_cents: refusal } },
      }),
    });
    await record();
    expect(await within(screen.getByRole("dialog")).findByText(refusal)).toBeTruthy();
    expect(box("Amount").value).toBe("1200.00");
  });

  it("says why when the invoice can no longer take a payment, and keeps what was typed", async () => {
    const failed = vi.spyOn(toast, "error");
    await openDialog(PART_PAID, {
      "POST /invoices/12/payments": () => ({ status: 409, body: { detail: "This invoice has nothing left to pay." } }),
    });
    fill(box("Reference"), "Typed");
    await record();
    await waitFor(() => expect(failed).toHaveBeenCalledWith("This invoice has nothing left to pay."));
    expect(box("Reference").value).toBe("Typed");
  });

  it("is recorded once, however quickly its button is pressed", async () => {
    const { calls } = await openDialog(PART_PAID, { "POST /invoices/12/payments": PAID });
    const release = holdSaves();
    const go = within(screen.getByRole("dialog")).getByRole("button", { name: "Record payment" });
    fireEvent.click(go);
    fireEvent.click(go);
    await act(async () => release());
    await waitFor(() => expect(sent(calls, "POST", "/invoices/12/payments")).toHaveLength(1));
  });
});

describe("deleting a payment", () => {
  it("asks first, saying what the balance goes back up to, then says so", async () => {
    const said = vi.spyOn(toast, "success");
    const { calls } = await open(PART_PAID, { "DELETE /invoices/12/payments/5": UNPAID });
    await user().click(screen.getByRole("button", { name: "Delete payment of $500.00" }));

    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByText("Delete this payment of $500.00?")).toBeTruthy();
    expect(dialog.getByText("The balance goes back up to $1,700.00. This can't be undone.")).toBeTruthy();
    expect(sent(calls, "DELETE", "/invoices/12/payments/5")).toEqual([]);

    await user().click(dialog.getByRole("button", { name: "Delete payment" }));
    await waitFor(() => expect(said).toHaveBeenCalledWith("Payment deleted."));
    expect(sent(calls, "DELETE", "/invoices/12/payments/5")).toHaveLength(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("voiding", () => {
  it("asks first, in the spec's words, then says so", async () => {
    const said = vi.spyOn(toast, "success");
    const { calls } = await open(UNPAID, { "POST /invoices/12/void": VOID });
    await user().click(screen.getByRole("button", { name: "Void invoice" }));

    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByText("Void INV-0042?")).toBeTruthy();
    expect(dialog.getByText("It keeps its number and owes nothing. This can't be undone.")).toBeTruthy();
    expect(dialog.getByRole("button", { name: "Void invoice" }).className).toContain("btn-danger");

    await user().click(dialog.getByRole("button", { name: "Void invoice" }));
    await waitFor(() => expect(said).toHaveBeenCalledWith("Invoice voided."));
    expect(sent(calls, "POST", "/invoices/12/void")).toHaveLength(1);
  });

  it("says why when the backend refuses, such as once a teammate has recorded a payment", async () => {
    const failed = vi.spyOn(toast, "error");
    const refusal = "This invoice has payments, so it can't be voided.";
    await open(UNPAID, { "POST /invoices/12/void": () => ({ status: 409, body: { detail: refusal } }) });
    await user().click(screen.getByRole("button", { name: "Void invoice" }));
    await user().click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Void invoice" }));
    await waitFor(() => expect(failed).toHaveBeenCalledWith(refusal));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("Download PDF", () => {
  it("saves the PDF, made at that moment, under the invoice's number", async () => {
    vi.stubGlobal("URL", { ...URL, createObjectURL: () => "blob:the-pdf", revokeObjectURL: () => undefined });
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
    const { calls } = await open(PAID, { "GET /invoices/12/pdf": "%PDF" });

    await user().click(screen.getByRole("button", { name: "Download PDF" }));

    await waitFor(() => expect(saved).toEqual(["INV-0042.pdf"]));
    expect(sent(calls, "GET", "/invoices/12/pdf")).toHaveLength(1);
  });

  it("says so when it can't be made", async () => {
    const failed = vi.spyOn(toast, "error");
    await open(PAID, { "GET /invoices/12/pdf": () => ({ status: 500, body: { detail: "Something went wrong." } }) });
    await user().click(screen.getByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(failed).toHaveBeenCalledWith("Something went wrong."));
  });
});

describe("an invoice that isn't there", () => {
  it.each(["/invoices/999", "/invoices/abc", "/invoices/0", "/invoices/1.5"])(
    "says so at %s, with a way back",
    async (at) => {
      showInvoice(at, { "GET /invoices/999": () => ({ status: 404, body: { detail: "Invoice not found" } }) });
      expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("This invoice no longer exists");
      await user().click(screen.getByRole("link", { name: "Back to Invoices" }));
      expect(address()).toBe("/invoices");
    },
  );

  it("says a failed read failed, rather than that the invoice is gone", async () => {
    showInvoice(AT, { "GET /invoices/12": () => ({ status: 500, body: { detail: "Something went wrong." } }) });
    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByText("This invoice no longer exists")).toBeNull();
  });
});

describe("when the day changes", () => {
  it("reads the invoice and its paper again, so it turns overdue with nobody touching it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(2026, 10, 30, 23, 59, 30) });
    let invoice = UNPAID;
    const { calls } = await open(UNPAID, { "GET /invoices/12": () => ({ body: invoice }) });
    await panel("Invoice").findByLabelText("Invoice INV-0042, page 1 of 1");
    const before = sent(calls, "GET", "/invoices/12").length;

    invoice = { ...OVERDUE, days_overdue: 1 };
    await act(() => vi.advanceTimersByTimeAsync(61_000));

    expect(await panel("Balance").findByText("1 day overdue")).toBeTruthy();
    expect(sent(calls, "GET", "/invoices/12").length).toBe(before + 1);
    expect(sent(calls, "GET", "/invoices/12/preview")).toHaveLength(2);
  });
});
