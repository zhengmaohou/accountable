import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { FormProvider } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";

import { ApiError } from "../lib/api";
import { price } from "../lib/money";
import type { Notify } from "../lib/notify";
import { queryDefaults } from "../lib/queryDefaults";
import { fill, mockApi, user } from "../test-utils";
import type { QuoteDocument, QuoteLine, QuoteToSave } from "./queries";
import { QuoteForm, quoteSchema, showQuoteSaveError, toForm, toRequest, useQuoteForm } from "./QuoteForm";

// Each line shows its amount through price, so its calls tell which lines were redrawn.
vi.mock("../lib/money", async (original) => {
  const real = await original<typeof import("../lib/money")>();
  return { ...real, price: vi.fn(real.price) };
});

const QUANTITY_MESSAGE = "Enter a whole number from 1 to 1,000,000";
const PRICE_MESSAGE = "Enter a price in dollars and cents, such as 49.50";

const PRODUCTS = [
  { id: 1, name: "Standard license, per user per year", description: "One named user.", unit_price_cents: 48000 },
  {
    id: 2,
    name: "Annual support plan",
    description: "Email and phone support.\nOn weekdays.",
    unit_price_cents: 360000,
  },
  { id: 3, name: "Extra user seat, per month", description: null, unit_price_cents: 4950 },
  { id: 4, name: "Label printer", description: "No longer sold.", unit_price_cents: 28995, active: false },
].map((product) => ({ active: true, ...product }));

function line(id: number, product: (typeof PRODUCTS)[number], quantity: number, cents: number): QuoteLine {
  return {
    id,
    product_id: product.id,
    name: product.name,
    description: product.description,
    quantity,
    unit_price_cents: cents,
    amount_cents: quantity * cents,
  };
}

const DRAFT: QuoteDocument = {
  id: 7,
  number: "QT-0004",
  status: "draft",
  deal: { id: 12, name: "Renewal and upgrade", open: true, accepted_quote: null },
  quote_date: "2026-11-05",
  valid_until: "2026-12-05",
  sent_on: null,
  decided_on: null,
  company: { name: "Plainsong Systems", address: null, email: null, phone: null },
  prepared_for: { organization: "Harbor & Pine", contact: "Sam Carter" },
  tax_label: "Sales tax",
  tax_rate: "8.875",
  lines: [line(31, PRODUCTS[0], 40, 48000), line(32, PRODUCTS[1], 1, 360000)],
  subtotal_cents: 2280000,
  tax_cents: 202350,
  total_cents: 2482350,
  created_at: "2026-11-05T14:03:00Z",
  created_by: null,
  updated_at: "2026-11-05T14:03:00Z",
  updated_by: null,
};

function Harness({ quote, onSave }: { quote: QuoteDocument; onSave: (sent: QuoteToSave) => void }) {
  const form = useQuoteForm(quote);
  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={form.handleSubmit((values) => onSave(toRequest(values)))}>
        <QuoteForm />
        <button type="submit">Save quote</button>
      </form>
    </FormProvider>
  );
}

function show(quote: QuoteDocument = DRAFT) {
  mockApi({ "GET /products": PRODUCTS });
  const onSave = vi.fn<(sent: QuoteToSave) => void>();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: queryDefaults })}>
      <Harness quote={quote} onSave={onSave} />
    </QueryClientProvider>,
  );
  return onSave;
}

/** One line's boxes, by its place from 1 and its name. */
function lineGroup(place: number, name: string) {
  return within(screen.getByRole("group", { name: `Line ${place}: ${name}` }));
}

function lineNames() {
  return screen.getAllByRole("group", { name: /^Line \d+: / }).map((group) => group.getAttribute("aria-label"));
}

function box(group: ReturnType<typeof lineGroup>, label: string) {
  return group.getByLabelText(label) as HTMLInputElement;
}

async function save() {
  await user().click(screen.getByRole("button", { name: "Save quote" }));
}

async function openAddProduct() {
  await user().click(screen.getByRole("button", { name: "Add product" }));
  return within(await screen.findByRole("listbox"));
}

describe("a draft's form", () => {
  it("shows the valid-until date and each line with its description, quantity, unit price and amount", () => {
    show();
    expect((screen.getByLabelText("Valid until") as HTMLInputElement).value).toBe("2026-12-05");
    expect(lineNames()).toEqual(["Line 1: Standard license, per user per year", "Line 2: Annual support plan"]);
    const licenses = lineGroup(1, "Standard license, per user per year");
    expect(box(licenses, "Description").value).toBe("One named user.");
    expect(box(licenses, "Quantity").value).toBe("40");
    expect(box(licenses, "Unit price").value).toBe("480.00");
    expect(licenses.getByText("$19,200.00")).toBeTruthy();
    expect(box(lineGroup(2, "Annual support plan"), "Description").value).toBe(
      "Email and phone support.\nOn weekdays.",
    );
  });

  it("has no box for a line's name, which stays the product's", () => {
    show();
    const licenses = lineGroup(1, "Standard license, per user per year");
    expect(licenses.getAllByRole("textbox").map((each) => each.getAttribute("aria-label") ?? each.id)).toHaveLength(3);
    expect(licenses.getByText("Standard license, per user per year").tagName).not.toBe("INPUT");
  });
});

describe("Add product", () => {
  it("lists the active products only, each with its unit price", async () => {
    show();
    const list = await openAddProduct();
    expect(list.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Annual support plan$3,600.00",
      "Extra user seat, per month$49.50",
      "Standard license, per user per year$480.00",
    ]);
    expect(list.queryByText("Label printer")).toBeNull();
  });

  it("narrows the list as you type, and says when nothing matches", async () => {
    show();
    const list = await openAddProduct();
    fill(screen.getByPlaceholderText("Search products"), "SEAT");
    expect(list.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Extra user seat, per month$49.50",
    ]);
    fill(screen.getByPlaceholderText("Search products"), "SEATzzz");
    expect(list.queryAllByRole("option")).toEqual([]);
    expect(list.getByText("No products match.")).toBeTruthy();
  });

  it("adds the product chosen as a new line at the end, with its description, its price and a quantity of 1", async () => {
    const onSave = show();
    const list = await openAddProduct();
    await user().click(list.getByRole("option", { name: /Annual support plan/ }));

    expect(lineNames()).toEqual([
      "Line 1: Standard license, per user per year",
      "Line 2: Annual support plan",
      "Line 3: Annual support plan",
    ]);
    const added = lineGroup(3, "Annual support plan");
    expect(box(added, "Description").value).toBe("Email and phone support.\nOn weekdays.");
    expect(box(added, "Quantity").value).toBe("1");
    expect(box(added, "Unit price").value).toBe("3600.00");
    expect(added.getByText("$3,600.00")).toBeTruthy();
    expect(screen.queryByRole("listbox")).toBeNull();

    await save();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0].lines[2]).toEqual({
      product_id: 2,
      description: "Email and phone support.\nOn weekdays.",
      quantity: 1,
      unit_price_cents: 360000,
    });
  });

  it("gives a product with no description a line with none", async () => {
    show();
    await user().click((await openAddProduct()).getByRole("option", { name: /Extra user seat/ }));
    expect(box(lineGroup(3, "Extra user seat, per month"), "Description").value).toBe("");
  });
});

describe("changing a line", () => {
  it("works its amount out again as the quantity and the unit price are typed", () => {
    show();
    const licenses = lineGroup(1, "Standard license, per user per year");
    fill(box(licenses, "Quantity"), "1,000");
    expect(licenses.getByText("$480,000.00")).toBeTruthy();
    fill(box(licenses, "Unit price"), "$449.5");
    expect(licenses.getByText("$449,500.00")).toBeTruthy();
  });

  it("shows no amount worth having while a box can't be read", () => {
    show();
    const licenses = lineGroup(1, "Standard license, per user per year");
    fill(box(licenses, "Quantity"), "lots");
    expect(licenses.getByText("$0.00")).toBeTruthy();
  });

  it("removes a line with the button named after it, leaving the rest in order", async () => {
    const onSave = show();
    await user().click(screen.getByRole("button", { name: "Remove Standard license, per user per year" }));
    expect(lineNames()).toEqual(["Line 1: Annual support plan"]);
    await save();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0].lines.map((each) => each.id)).toEqual([32]);
  });

  it("sends a saved line by its id, with its product and what's in its boxes, read as numbers", async () => {
    const onSave = show();
    const licenses = lineGroup(1, "Standard license, per user per year");
    fill(box(licenses, "Description"), "  ");
    fill(box(licenses, "Quantity"), "1,250");
    fill(box(licenses, "Unit price"), "$1,250.5");
    fill(screen.getByLabelText("Valid until"), "2026-12-24");
    await save();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toEqual({
      valid_until: "2026-12-24",
      lines: [
        { id: 31, product_id: 1, description: null, quantity: 1250, unit_price_cents: 125050 },
        {
          id: 32,
          product_id: 2,
          description: "Email and phone support.\nOn weekdays.",
          quantity: 1,
          unit_price_cents: 360000,
        },
      ],
    });
  });
});

describe("the form's checks", () => {
  it.each(["0", "", "1.5", "1,000,001", "abc"])("show the quantity's message beside its box for %j", async (typed) => {
    const onSave = show();
    const support = lineGroup(2, "Annual support plan");
    fill(box(support, "Quantity"), typed);
    await save();
    expect((await support.findByRole("alert")).textContent).toBe(QUANTITY_MESSAGE);
    expect(box(support, "Quantity").getAttribute("aria-invalid")).toBe("true");
    expect(lineGroup(1, "Standard license, per user per year").queryByRole("alert")).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });

  it.each(["", "abc", "1.234", "-5"])("show the unit price's message beside its box for %j", async (typed) => {
    const onSave = show();
    const support = lineGroup(2, "Annual support plan");
    fill(box(support, "Unit price"), typed);
    await save();
    expect((await support.findByRole("alert")).textContent).toBe(PRICE_MESSAGE);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("show a description's message under it once it's past 10,000 characters", async () => {
    const onSave = show();
    const support = lineGroup(2, "Annual support plan");
    fill(box(support, "Description"), "x".repeat(10_001));
    await save();
    expect((await support.findByRole("alert")).textContent).toBe("Keep the description to 10,000 characters or fewer");
    expect(onSave).not.toHaveBeenCalled();
  });

  it("want a valid-until date, on or after the quote's date", async () => {
    const onSave = show();
    const date = screen.getByLabelText("Valid until");
    fill(date, "");
    await save();
    expect(await screen.findByText("Choose a valid-until date")).toBeTruthy();
    fill(date, "2026-11-04");
    await save();
    expect(await screen.findByText("Choose a date on or after the quote's date")).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
    fill(date, "2026-11-05");
    await save();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  });

  it("say so under the lines when the subtotal is past $1 trillion", async () => {
    const onSave = show();
    fill(box(lineGroup(1, "Standard license, per user per year"), "Quantity"), "1,000,000");
    fill(box(lineGroup(1, "Standard license, per user per year"), "Unit price"), "1,000,000.01");
    await save();
    expect(await screen.findByText("Keep the subtotal to $1 trillion or less")).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  describe("about the lines as a whole", () => {
    const TOO_MUCH = "Keep the subtotal to $1 trillion or less";
    const first = () => lineGroup(1, "Standard license, per user per year");

    function makeTooMuch() {
      fill(box(first(), "Quantity"), "1,000,000");
      fill(box(first(), "Unit price"), "1,000,000.01");
    }

    async function refusedForItsSubtotal() {
      show();
      makeTooMuch();
      await save();
      await screen.findByText(TOO_MUCH);
    }

    it.each(["Unit price", "Quantity"])("go once a line's %s puts them right", async (label) => {
      await refusedForItsSubtotal();
      fill(box(first(), label), "5");
      await waitFor(() => expect(screen.queryByText(TOO_MUCH)).toBeNull());
    });

    it("go once the line that put them wrong is removed", async () => {
      await refusedForItsSubtotal();
      await user().click(screen.getByRole("button", { name: "Remove Standard license, per user per year" }));
      await waitFor(() => expect(screen.queryByText(TOO_MUCH)).toBeNull());
    });

    it("come back if a price is retyped too high again, and leave a line's own message alone", async () => {
      await refusedForItsSubtotal();
      fill(box(first(), "Unit price"), "");
      await waitFor(() => expect(screen.queryByText(TOO_MUCH)).toBeNull());
      expect(await screen.findByText(PRICE_MESSAGE)).toBeTruthy();

      fill(box(first(), "Unit price"), "2,000,000");
      expect(await screen.findByText(TOO_MUCH)).toBeTruthy();
      expect(screen.queryByText(PRICE_MESSAGE)).toBeNull();
    });

    it("redraw no other line on a key that leaves them as they were (Q1)", async () => {
      await refusedForItsSubtotal();
      /** Types a price in the first line, and says whether the second was redrawn. */
      const redrawsTheOther = async (typed: string) => {
        await act(async () => {});
        vi.mocked(price).mockClear();
        fill(box(first(), "Unit price"), typed);
        await act(async () => {});
        expect(price).toHaveBeenCalled();
        return vi.mocked(price).mock.calls.some(([cents]) => cents === 360000);
      };

      expect(await redrawsTheOther("2,000,000")).toBe(false);
      expect(screen.getByText(TOO_MUCH)).toBeTruthy();
      await redrawsTheOther("5");
      expect(screen.queryByText(TOO_MUCH)).toBeNull();
      expect(await redrawsTheOther("6")).toBe(false);
    });

    it("aren't shown before a save", async () => {
      show();
      makeTooMuch();
      await act(async () => {});
      expect(screen.queryByText(TOO_MUCH)).toBeNull();
    });
  });

  const values = (lines: number, cents = "1.00") => ({
    valid_until: "2026-12-05",
    lines: Array.from({ length: lines }, (_, place) => ({
      key: `added-${place}`,
      line_id: null,
      product_id: 1,
      name: "Standard license, per user per year",
      description: "",
      quantity: "1",
      unit_price_cents: cents,
    })),
  });

  function messages(given: ReturnType<typeof values>) {
    const result = quoteSchema("2026-11-05").safeParse(given);
    return result.success ? [] : result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  }

  it("take 100 lines and no more", () => {
    expect(messages(values(100))).toEqual([]);
    expect(messages(values(101))).toEqual(["lines: Keep the quote to 100 lines or fewer"]);
  });

  it("take a subtotal of exactly $1 trillion and no more", () => {
    expect(messages(values(100, "10,000,000,000.00"))).toEqual([]);
    const over = values(100, "10,000,000,000.00");
    over.lines[0].unit_price_cents = "10,000,000,000.01";
    expect(messages(over)).toEqual(["lines: Keep the subtotal to $1 trillion or less"]);
  });
});

describe("a save the backend refuses", () => {
  /** The form, with a button that hands it the backend's refusal of the draft as the form was filled with it. */
  function Refused({ error, notify }: { error: ApiError; notify: Notify }) {
    const form = useQuoteForm(DRAFT);
    return (
      <FormProvider {...form}>
        <QuoteForm />
        <button type="button" onClick={() => showQuoteSaveError(error, form, notify, toForm(DRAFT))}>
          Refuse
        </button>
      </FormProvider>
    );
  }

  function refused(fields: Record<string, string>) {
    const notify = { success: vi.fn(), error: vi.fn() };
    mockApi({ "GET /products": PRODUCTS });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: queryDefaults })}>
        <Refused error={new ApiError("fields", "Check the form.", fields)} notify={notify} />
      </QueryClientProvider>,
    );
    return notify;
  }

  it("puts each message beside its box, a line's beside that line's", async () => {
    const notify = refused({
      valid_until: "Choose a valid-until date from today on.",
      "lines.1.quantity": QUANTITY_MESSAGE,
      "lines.0.product_id": "This product is archived. Choose another.",
      lines: "Keep the subtotal to $1 trillion or less",
    });
    await user().click(screen.getByRole("button", { name: "Refuse" }));
    expect(await screen.findByText("Choose a valid-until date from today on.")).toBeTruthy();
    expect(lineGroup(2, "Annual support plan").getByRole("alert").textContent).toBe(QUANTITY_MESSAGE);
    expect(lineGroup(1, "Standard license, per user per year").getByRole("alert").textContent).toBe(
      "This product is archived. Choose another.",
    );
    expect(screen.getByText("Keep the subtotal to $1 trillion or less")).toBeTruthy();
    expect(notify.error).not.toHaveBeenCalled();
  });

  it("puts a line's message beside the line it was sent for, wherever that line is by now", async () => {
    const notify = refused({ "lines.1.quantity": QUANTITY_MESSAGE });
    // The first line goes while the save is on its way, so the second is now the first.
    await user().click(screen.getByRole("button", { name: "Remove Standard license, per user per year" }));
    await user().click(screen.getByRole("button", { name: "Refuse" }));
    expect((await lineGroup(1, "Annual support plan").findByRole("alert")).textContent).toBe(QUANTITY_MESSAGE);
    expect(notify.error).not.toHaveBeenCalled();
  });

  it("shows a message with the line's name, and nothing under another line, when its own line has been removed", async () => {
    const archived = "This product is archived. Choose another.";
    const notify = refused({ "lines.0.product_id": archived });
    await user().click(screen.getByRole("button", { name: "Remove Standard license, per user per year" }));
    await user().click(screen.getByRole("button", { name: "Refuse" }));
    expect(notify.error.mock.calls.map(([message]) => message)).toEqual([
      `Standard license, per user per year: ${archived}`,
    ]);
    expect(lineGroup(1, "Annual support plan").queryByRole("alert")).toBeNull();
  });

  it("shows a message for anything with no box here, such as a line that's gone", async () => {
    const notify = refused({ "lines.7.quantity": QUANTITY_MESSAGE, deal_id: "Choose a deal" });
    await user().click(screen.getByRole("button", { name: "Refuse" }));
    expect(notify.error.mock.calls.map(([message]) => message)).toEqual([QUANTITY_MESSAGE, "Choose a deal"]);
  });

  it("shows any other failure's own words", () => {
    const notify = { success: vi.fn(), error: vi.fn() };
    const form = { setError: vi.fn(), getValues: () => toForm(DRAFT) };
    const sent = toForm(DRAFT);
    showQuoteSaveError(new ApiError("server", "QT-0004 has been sent, so it can't be changed."), form, notify, sent);
    showQuoteSaveError("not an error", form, notify, sent);
    expect(notify.error.mock.calls.map(([message]) => message)).toEqual([
      "QT-0004 has been sent, so it can't be changed.",
      "Something went wrong.",
    ]);
    expect(form.setError).not.toHaveBeenCalled();
  });
});
