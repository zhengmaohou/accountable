import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";

import { holdSaves, mockApi, renderApp, type Call } from "../test-utils";
import { DeleteBill } from "./DeleteBill";
import type { Bill } from "./queries";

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
  notes: null,
  paid_on: null,
};

function open(routes: Record<string, unknown> = { "DELETE /bills/5": () => ({ status: 204, body: null }) }) {
  const calls = mockApi(routes);
  const onClose = vi.fn();
  const onDeleted = vi.fn();
  renderApp(<DeleteBill bill={BILL} onClose={onClose} onDeleted={onDeleted} />);
  return { calls, onClose, onDeleted, dialog: within(screen.getByRole("alertdialog")) };
}

function deletes(calls: Call[]) {
  return calls.filter((call) => call.method === "DELETE").map((call) => call.path);
}

describe("deleting a bill", () => {
  it("asks first, naming the bill by its number and supplier, and says it can't be undone", () => {
    const { dialog, calls } = open();
    expect(screen.getByRole("alertdialog", { name: "Delete bill LS-20418 from Lumen Stack?" })).toBeTruthy();
    expect(
      dialog.getByText("It will leave its supplier's page and the dashboard's figures. This can't be undone."),
    ).toBeTruthy();
    expect(dialog.getAllByRole("button").map((button) => button.textContent)).toEqual(["Cancel", "Delete bill"]);
    // Nothing hangs off a bill, so there's nothing to count first, and nothing is read.
    expect(calls).toEqual([]);
  });

  it("deletes it once however quickly it's pressed, says so, closes and tells the page", async () => {
    const said = vi.spyOn(toast, "success");
    const { dialog, calls, onClose, onDeleted } = open();
    const release = holdSaves();
    const confirm = dialog.getByRole("button", { name: "Delete bill" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    release();

    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(deletes(calls)).toEqual(["/bills/5"]);
    expect(said).toHaveBeenCalledWith("Bill deleted.");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("deletes nothing when it's cancelled", () => {
    const { dialog, calls, onClose, onDeleted } = open();
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onDeleted).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });

  it("stays open and says so if the delete fails", async () => {
    const failure = vi.spyOn(toast, "error");
    const { dialog, onClose, onDeleted } = open({
      "DELETE /bills/5": () => ({ status: 500, body: { detail: "Something went wrong." } }),
    });
    fireEvent.click(dialog.getByRole("button", { name: "Delete bill" }));

    await waitFor(() => expect(failure).toHaveBeenCalledWith("Something went wrong."));
    expect(onClose).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });
});
