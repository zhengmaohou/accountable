import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { user } from "../test-utils";
import { RecordHeader, type HeaderAction } from "./RecordLayout";

function buttons() {
  return screen.getAllByRole<HTMLButtonElement>("button").map((button) => button.textContent);
}

function marking(changes: Partial<HeaderAction> = {}): HeaderAction {
  return { label: "Mark paid", icon: <span aria-hidden="true" />, onClick: vi.fn(), ...changes };
}

describe("a record page's header", () => {
  it("has Edit and Delete", async () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    render(<RecordHeader title="Harbor & Pine" onEdit={onEdit} onDelete={onDelete} />);
    expect(buttons()).toEqual(["Edit", "Delete"]);
    await user().click(screen.getByRole("button", { name: "Edit" }));
    await user().click(screen.getByRole("button", { name: "Delete" }));
    expect([onEdit.mock.calls.length, onDelete.mock.calls.length]).toEqual([1, 1]);
  });

  it("puts a button of the area's own before them", async () => {
    const extra = marking();
    render(<RecordHeader title="Bill LS-20418" extra={extra} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(buttons()).toEqual(["Mark paid", "Edit", "Delete"]);
    await user().click(screen.getByRole("button", { name: "Mark paid" }));
    expect(extra.onClick).toHaveBeenCalledOnce();
  });

  it("holds that button back while what it does is on its way", () => {
    render(
      <RecordHeader title="Bill LS-20418" extra={marking({ pending: true })} onEdit={vi.fn()} onDelete={vi.fn()} />,
    );
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Mark paid" }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Edit" }).disabled).toBe(false);
  });

  it("takes another button in place of Delete as well", () => {
    const archive = marking({ label: "Archive" });
    render(<RecordHeader title="Pro license" extra={marking()} onEdit={vi.fn()} action={archive} />);
    expect(buttons()).toEqual(["Mark paid", "Edit", "Archive"]);
  });
});
