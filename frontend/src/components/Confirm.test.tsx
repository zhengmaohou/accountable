import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { user } from "../test-utils";
import { Confirm } from "./Confirm";

const WORDS =
  "It gets the next invoice number and can't be changed after. To fix a mistake later, void it and create another.";

function show(onConfirm: () => Promise<void> = vi.fn(async () => undefined), pending = false) {
  const onClose = vi.fn();
  render(
    <Confirm
      title="Issue this invoice?"
      message={WORDS}
      confirmLabel="Issue invoice"
      pending={pending}
      onConfirm={onConfirm}
      onClose={onClose}
    />,
  );
  return { onConfirm, onClose };
}

describe("a dialog that asks first", () => {
  it("says what's about to happen, with a main button and Cancel", () => {
    show();
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("Issue this invoice?");
    expect(dialog.textContent).toContain(WORDS);
    expect(screen.getByRole("button", { name: "Issue invoice" }).className).toContain("btn-primary");
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
  });

  it("goes ahead once, however quickly its button is pressed", async () => {
    let finish = () => undefined as void;
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    show(onConfirm);
    const go = screen.getByRole("button", { name: "Issue invoice" });
    fireEvent.click(go);
    fireEvent.click(go);
    expect(onConfirm).toHaveBeenCalledOnce();
    finish();
  });

  it("closes without going ahead on Cancel and on Escape", async () => {
    const { onConfirm, onClose } = show();
    await user().click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledOnce();
    await user().keyboard("{Escape}");
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("can't be pressed while its save is on its way", () => {
    show(undefined, true);
    expect((screen.getByRole("button", { name: "Issue invoice" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
