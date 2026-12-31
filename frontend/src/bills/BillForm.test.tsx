import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The CRM's own form, which App.tsx hands to the bills area for the supplier picker's Add.
import { OrganizationForm } from "../crm/forms/OrganizationForm";
import type { OrganizationRow } from "../crm/queries";
import { fill, holdSaves, mockApi, renderApp, type Call } from "../test-utils";
import { BillForm } from "./BillForm";
import type { Bill } from "./queries";

const SUPPLIER = "Choose a supplier";
const NUMBER_BLANK = "Enter the bill number";
const NUMBER_LONG = "Keep the bill number to 50 characters or fewer";
const TAKEN = "This supplier already has a bill with this number";
const BILL_DATE = "Enter the bill date";
const DUE_BLANK = "Enter the due date";
const DUE_EARLY = "The due date can't be before the bill date";
const AMOUNT = "Enter an amount in dollars and cents, such as 49.50";
const AMOUNT_LIMIT = "Keep the amount to $1 billion or less";
const TAX = "Enter the tax in dollars and cents, such as 4.95";
const TAX_LIMIT = "Keep the tax to $1 billion or less";
const CATEGORY = "Choose a category";
const NOTES_LONG = "Keep the notes to 10,000 characters or fewer";
const PAID_BLANK = "Enter the date it was paid";
const PAID_FUTURE = "The date paid can't be in the future";

function organization(id: number, name: string): OrganizationRow {
  return {
    id,
    name,
    website: null,
    industry: null,
    notes: null,
    contact_count: 0,
    open_deal_count: 0,
    open_value: 0,
    last_activity: null,
  };
}

const LUMEN = organization(7, "Lumen Stack");
const SIGNAL = organization(8, "Signal Yard");

const BILL: Bill = {
  id: 5,
  organization_id: 7,
  organization_name: "Lumen Stack",
  number: "LS-20418",
  bill_date: "2026-10-01",
  due_date: "2026-10-31",
  amount_cents: 125000,
  tax_cents: 11094,
  total_cents: 136094,
  category: "software",
  notes: "Annual plan,\n25 seats",
  paid_on: null,
};
const PAID: Bill = { ...BILL, paid_on: "2026-10-20" };

// Today is October 31, 2026, at noon.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 9, 31, 12, 0) });
});

afterEach(() => {
  vi.useRealTimers();
});

function box(label: string) {
  return screen.getByLabelText<HTMLInputElement>(label);
}

function invalid(label: string) {
  return box(label).getAttribute("aria-invalid") === "true";
}

function supplier() {
  return screen.getByRole("combobox", { name: "Supplier" });
}

function total() {
  return screen.getByRole("status", { name: "Total" }).textContent;
}

function writes(calls: Call[]) {
  return calls.filter((call) => call.method !== "GET").map(({ method, path, body }) => ({ method, path, body }));
}

/** A backend with two organizations, where adding one changes what the next read gets. */
function backend(routes: Record<string, unknown> = {}) {
  let held = [LUMEN, SIGNAL];
  return mockApi({
    "GET /organizations": () => ({ body: held }),
    "POST /organizations": (sent: unknown) => {
      const added = organization(9, (sent as { name: string }).name);
      held = [...held, added];
      return { status: 201, body: { ...added, contacts: [], deals: [] } };
    },
    "POST /bills": BILL,
    "PATCH /bills/5": BILL,
    ...routes,
  });
}

async function openAdd(routes: Record<string, unknown> = {}, supplierId?: number) {
  const calls = backend(routes);
  const onClose = vi.fn();
  renderApp(<BillForm supplierId={supplierId} AddSupplier={OrganizationForm} onClose={onClose} />);
  await screen.findByRole("dialog", { name: "Add bill" });
  return { calls, onClose };
}

async function openEdit(record: Bill = BILL, routes: Record<string, unknown> = {}) {
  const calls = backend(routes);
  const onClose = vi.fn();
  renderApp(<BillForm record={record} AddSupplier={OrganizationForm} onClose={onClose} />);
  await screen.findByRole("dialog", { name: "Edit bill" });
  return { calls, onClose };
}

// Presses go straight to the element. Moving a pointer to it first, as user() does, takes several times as long.
async function chooseSupplier(name: string) {
  fireEvent.click(supplier());
  fireEvent.click(await screen.findByRole("option", { name }));
}

/** Everything a bill needs but its supplier, which a test picks or is given. */
function fillIn(values: Record<string, string> = {}) {
  const typed = { "Bill number": "LS-20418", Amount: "1,250", Category: "software", ...values };
  for (const [label, value] of Object.entries(typed)) fill(box(label), value);
}

async function save() {
  fireEvent.click(screen.getByRole("button", { name: "Save bill" }));
}

describe("adding a bill", () => {
  it("starts with today as the bill date, the due date 30 days on, and nothing else chosen", async () => {
    await openAdd();
    expect(supplier().textContent).toContain("Choose a supplier");
    expect([box("Bill number").value, box("Bill date").value, box("Due date").value]).toEqual([
      "",
      "2026-10-31",
      "2026-11-30",
    ]);
    expect([box("Amount").value, box("Tax").value, box("Category").value, box("Notes").value]).toEqual([
      "",
      "",
      "",
      "",
    ]);
    expect(total()).toBe("");
    expect(screen.queryByLabelText("Date paid")).toBeNull();
    expect(box("Notes").tagName).toBe("TEXTAREA");
  });

  it("offers the six categories in order, after a blank choice", async () => {
    await openAdd();
    expect(
      within(box("Category"))
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Choose a category", "Software", "Contractors", "Travel", "Office", "Marketing", "Other"]);
  });

  it("sends the supplier, the dates and the money in whole cents, then closes and says so", async () => {
    const saved = vi.spyOn(toast, "success");
    const { calls, onClose } = await openAdd();
    await chooseSupplier("Lumen Stack");
    fillIn({ Tax: "110.94", Notes: "Annual plan,\n25 seats" });
    await save();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(writes(calls)).toEqual([
      {
        method: "POST",
        path: "/bills",
        body: {
          organization_id: 7,
          number: "LS-20418",
          bill_date: "2026-10-31",
          due_date: "2026-11-30",
          amount_cents: 125000,
          tax_cents: 11094,
          category: "software",
          notes: "Annual plan,\n25 seats",
        },
      },
    ]);
    expect(saved).toHaveBeenCalledWith("Bill saved.");
  });

  it("saves a blank Tax box as no tax, and blank notes as none", async () => {
    const { calls, onClose } = await openAdd({}, 7);
    fillIn({ Amount: "0.29" });
    await save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(writes(calls)[0].body).toMatchObject({ amount_cents: 29, tax_cents: 0, notes: null });
  });

  it("fills in the supplier when it's opened from an organization's panel", async () => {
    const { calls, onClose } = await openAdd({}, 8);
    expect(supplier().textContent).toContain("Signal Yard");
    fillIn();
    await save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(writes(calls)[0].body).toMatchObject({ organization_id: 8 });
  });

  it("keeps the due date 30 days after the bill date until the due date is typed over", async () => {
    await openAdd();
    fill(box("Bill date"), "2027-01-31");
    expect(box("Due date").value).toBe("2027-03-02");

    fill(box("Due date"), "2027-02-15");
    fill(box("Bill date"), "2027-02-01");
    expect(box("Due date").value).toBe("2027-02-15");
  });

  it("shows the total as the amount and the tax are typed, and nothing until the amount can be read", async () => {
    await openAdd();
    fill(box("Amount"), "1,250");
    expect(total()).toBe("$1,250.00");
    fill(box("Tax"), "110.94");
    expect(total()).toBe("$1,360.94");
    fill(box("Tax"), "0.29");
    expect(total()).toBe("$1,250.29");

    fill(box("Tax"), "lots");
    expect(total()).toBe("");
    fill(box("Tax"), "");
    fill(box("Amount"), "12a");
    expect(total()).toBe("");
  });
});

describe("a supplier added from the picker", () => {
  it("is added in a second dialog with the CRM's form, then chosen, with what was typed kept", async () => {
    const { calls, onClose } = await openAdd();
    fillIn({ Notes: "First bill" });
    fireEvent.click(supplier());
    fill(screen.getByPlaceholderText("Search suppliers"), "Tern & Co");
    expect(screen.getByText("No suppliers match.")).toBeTruthy();
    fireEvent.click(await screen.findByRole("option", { name: 'Add "Tern & Co"' }));

    const adding = within(await screen.findByRole("dialog", { name: "Add organization" }));
    expect((adding.getByLabelText("Name") as HTMLInputElement).value).toBe("Tern & Co");
    fireEvent.click(adding.getByRole("button", { name: "Save organization" }));

    await waitFor(() => expect(supplier().textContent).toContain("Tern & Co"));
    expect(screen.queryByRole("dialog", { name: "Add organization" })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect([box("Bill number").value, box("Notes").value]).toEqual(["LS-20418", "First bill"]);

    await save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(writes(calls).map((call) => call.path)).toEqual(["/organizations", "/bills"]);
    expect(writes(calls)[1].body).toMatchObject({ organization_id: 9, number: "LS-20418" });
  });
});

describe("what the bill form refuses before it sends anything", () => {
  it("needs a supplier, a bill number, an amount and a category, each with its message beside it", async () => {
    const { calls } = await openAdd();
    await save();

    expect(await screen.findByText(SUPPLIER, { selector: "[role=alert]" })).toBeTruthy();
    expect(screen.getByText(NUMBER_BLANK)).toBeTruthy();
    expect(screen.getByText(AMOUNT)).toBeTruthy();
    expect(screen.getByText(CATEGORY, { selector: "[role=alert]" })).toBeTruthy();
    expect(supplier().getAttribute("aria-invalid")).toBe("true");
    expect(["Bill number", "Amount", "Category"].map(invalid)).toEqual([true, true, true]);
    expect(["Bill date", "Due date", "Tax", "Notes"].map(invalid)).toEqual([false, false, false, false]);
    expect(writes(calls)).toEqual([]);
  });

  it.each([
    ["Bill number", "x".repeat(51), NUMBER_LONG],
    ["Bill number", "   ", NUMBER_BLANK],
    ["Bill date", "", BILL_DATE],
    ["Due date", "", DUE_BLANK],
    ["Due date", "2026-10-30", DUE_EARLY],
    ["Amount", "49.505", AMOUNT],
    ["Amount", "-1", AMOUNT],
    ["Amount", "1,000,000,000.01", AMOUNT_LIMIT],
    ["Tax", "4.955", TAX],
    ["Tax", "a little", TAX],
    ["Tax", "2000000000", TAX_LIMIT],
    ["Notes", "x".repeat(10_001), NOTES_LONG],
  ])("stops %s of %j with its message beside the box", async (label, typed, message) => {
    const { calls } = await openAdd({}, 7);
    fillIn({ [label]: typed });
    await save();

    expect(await screen.findByText(message)).toBeTruthy();
    expect(invalid(label)).toBe(true);
    expect(writes(calls)).toEqual([]);
  });

  it.each([
    ["Bill number", "x".repeat(50)],
    ["Due date", "2026-10-31"], // The bill date itself.
    ["Amount", "1,000,000,000"],
    ["Tax", "1000000000.00"],
    ["Notes", "x".repeat(10_000)],
  ])("lets %s of %j through, at the limit", async (label, typed) => {
    const { calls, onClose } = await openAdd({}, 7);
    fillIn({ [label]: typed });
    await save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(writes(calls)).toHaveLength(1);
  });
});

describe("a message that weighs two boxes", () => {
  it.each([
    ["Add", () => openAdd({}, 7)],
    ["Edit", () => openEdit()],
  ])("goes from the due date once the bill date is put right, in the %s form", async (_, open) => {
    await open();
    fillIn({ "Bill date": "2026-10-20", "Due date": "2026-10-10" });
    await save();
    expect(await screen.findByText(DUE_EARLY)).toBeTruthy();

    fill(box("Bill date"), "2026-10-15");
    await act(async () => {});
    expect(screen.getByText(DUE_EARLY)).toBeTruthy();

    fill(box("Bill date"), "2026-10-01");
    await waitFor(() => expect(screen.queryByText(DUE_EARLY)).toBeNull());
    expect(box("Due date").value).toBe("2026-10-10");
  });

  it("goes from the bill number once another supplier is chosen, as each has numbers of its own", async () => {
    const taken = { status: 422, body: { detail: "Check the form.", fields: { number: TAKEN } } };
    await openAdd({ "POST /bills": () => taken }, 7);
    fillIn();
    await save();
    expect(await screen.findByText(TAKEN)).toBeTruthy();

    // The same supplier again changes nothing, so the number is still taken.
    await chooseSupplier("Lumen Stack");
    await act(async () => {});
    expect(screen.getByText(TAKEN)).toBeTruthy();

    await chooseSupplier("Signal Yard");
    await waitFor(() => expect(screen.queryByText(TAKEN)).toBeNull());
  });

  it("comes back if the bill date is cleared and then typed too late again", async () => {
    await openEdit();
    fillIn({ "Bill date": "2026-10-20", "Due date": "2026-10-10" });
    await save();
    expect(await screen.findByText(DUE_EARLY)).toBeTruthy();

    fill(box("Bill date"), "");
    await waitFor(() => expect(screen.queryByText(DUE_EARLY)).toBeNull());
    fill(box("Bill date"), "2026-10-15");
    expect(await screen.findByText(DUE_EARLY)).toBeTruthy();
  });

  it("isn't shown early: a bill date typed past the due date says nothing until the next save", async () => {
    await openAdd({}, 7);
    fill(box("Due date"), "2026-10-31");
    await save();
    expect(await screen.findByText(NUMBER_BLANK)).toBeTruthy();

    fill(box("Bill date"), "2026-11-15");
    await act(async () => {});
    expect(invalid("Due date")).toBe(false);
  });
});

describe("what only the backend can refuse", () => {
  function refusing(fields: Record<string, string>) {
    return () => ({ status: 422, body: { detail: "Check the form.", fields } });
  }

  it("shows a number the supplier already has beside the bill number, and stays open", async () => {
    const { onClose } = await openAdd({ "POST /bills": refusing({ number: TAKEN }) }, 7);
    fillIn();
    await save();

    expect(await screen.findByText(TAKEN)).toBeTruthy();
    expect(invalid("Bill number")).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    expect(box("Amount").value).toBe("1,250");
  });

  it("shows the API's message for any field beside that field, as the fields share the API's names", async () => {
    const fields = {
      organization_id: SUPPLIER,
      bill_date: BILL_DATE,
      due_date: DUE_EARLY,
      amount_cents: AMOUNT_LIMIT,
      tax_cents: TAX_LIMIT,
      category: CATEGORY,
      notes: NOTES_LONG,
      paid_on: PAID_FUTURE,
    };
    await openEdit(PAID, { "PATCH /bills/5": refusing(fields) });
    await save();

    for (const message of Object.values(fields)) {
      expect(await screen.findByText(message, { selector: "[role=alert]" })).toBeTruthy();
    }
    expect(supplier().getAttribute("aria-invalid")).toBe("true");
    expect(["Bill date", "Due date", "Amount", "Tax", "Category", "Date paid"].map(invalid)).toEqual(
      Array.from({ length: 6 }, () => true),
    );
  });
});

describe("editing a bill", () => {
  it("starts from the bill, with its money to two figures after the point and its total", async () => {
    await openEdit();
    expect(supplier().textContent).toContain("Lumen Stack");
    expect(
      ["Bill number", "Bill date", "Due date", "Amount", "Tax", "Category", "Notes"].map((label) => box(label).value),
    ).toEqual(["LS-20418", "2026-10-01", "2026-10-31", "1250.00", "110.94", "software", "Annual plan,\n25 seats"]);
    expect(total()).toBe("$1,360.94");
    expect(screen.queryByLabelText("Date paid")).toBeNull();
  });

  it("shows no tax as 0.00", async () => {
    await openEdit({ ...BILL, tax_cents: 0, total_cents: 125000 });
    expect(box("Tax").value).toBe("0.00");
    expect(total()).toBe("$1,250.00");
  });

  it("leaves the due date as it was saved, whatever happens to the bill date", async () => {
    await openEdit();
    fill(box("Bill date"), "2026-09-01");
    expect(box("Due date").value).toBe("2026-10-31");
  });

  it("sends every field with what's changed, and no date paid for an unpaid bill", async () => {
    const { calls, onClose } = await openEdit();
    await chooseSupplier("Signal Yard");
    fill(box("Amount"), "1,300");
    fill(box("Tax"), "");
    fill(box("Category"), "marketing");
    fill(box("Notes"), "");
    await save();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(writes(calls)).toEqual([
      {
        method: "PATCH",
        path: "/bills/5",
        body: {
          organization_id: 8,
          number: "LS-20418",
          bill_date: "2026-10-01",
          due_date: "2026-10-31",
          amount_cents: 130000,
          tax_cents: 0,
          category: "marketing",
          notes: null,
        },
      },
    ]);
  });
});

describe("the date paid", () => {
  it("is in the Edit form of a paid bill only, starting from the date saved, and is sent", async () => {
    const { calls, onClose } = await openEdit(PAID);
    expect(box("Date paid").value).toBe("2026-10-20");
    // Before the bill date is fine, because some bills are paid ahead.
    fill(box("Date paid"), "2026-09-28");
    await save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(writes(calls)[0].body).toMatchObject({ paid_on: "2026-09-28" });
  });

  it("can be today", async () => {
    const { onClose } = await openEdit(PAID);
    fill(box("Date paid"), "2026-10-31");
    await save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it.each([
    ["", PAID_BLANK],
    ["2026-11-01", PAID_FUTURE],
  ])("can't be %j", async (typed, message) => {
    const { calls } = await openEdit(PAID);
    fill(box("Date paid"), typed);
    await save();
    expect(await screen.findByText(message)).toBeTruthy();
    expect(invalid("Date paid")).toBe(true);
    expect(writes(calls)).toEqual([]);
  });
});

describe("saving a bill", () => {
  it("sends once, however quickly Save is pressed", async () => {
    const { calls, onClose } = await openAdd({}, 7);
    fillIn();
    const release = holdSaves();
    // Two presses in one tick, before the page can redraw and disable the button.
    const form = screen.getByRole("button", { name: "Save bill" }).closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    release();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(writes(calls)).toHaveLength(1);
  });

  it("stays open with what was typed if the save fails, and says so", async () => {
    const failure = vi.spyOn(toast, "error");
    const { onClose } = await openAdd(
      { "POST /bills": () => ({ status: 500, body: { detail: "Something went wrong." } }) },
      7,
    );
    fillIn({ Tax: "110.94", Notes: "Annual plan" });
    await save();

    await waitFor(() => expect(failure).toHaveBeenCalledWith("Something went wrong."));
    expect(onClose).not.toHaveBeenCalled();
    expect(["Bill number", "Amount", "Tax", "Notes"].map((label) => box(label).value)).toEqual([
      "LS-20418",
      "1,250",
      "110.94",
      "Annual plan",
    ]);
  });

  it("closes and says so if the suppliers can't be read, rather than opening with an empty picker", async () => {
    const failure = vi.spyOn(toast, "error");
    mockApi({ "GET /organizations": () => ({ status: 500, body: { detail: "Something went wrong." } }) });
    const onClose = vi.fn();
    renderApp(<BillForm AddSupplier={OrganizationForm} onClose={onClose} />);

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(failure).toHaveBeenCalledWith("Couldn't open the form. Try again.", expect.anything());
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
