import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { user } from "../test-utils";
import { Confirm } from "./Confirm";

function show(onConfirm = vi.fn<() => Promise<void>>(async () => undefined), onClose = vi.fn(), pending = false) {
  render(
    <Confirm
      title="Mark QT-0004 as sent?"
      message="It can't be changed after this. To change it later, copy it to a new draft."
      confirmLabel="Mark as sent"
      pending={pending}
      onConfirm={onConfirm}
      onClose={onClose}
    />,
  );
  return { onConfirm, onClose, dialog: within(screen.getByRole("alertdialog")) };
}

describe("a dialog that asks first", () => {
  it("shows its title, its words, the main button and Cancel", () => {
    const { dialog } = show();
    expect(screen.getByRole("alertdialog", { name: "Mark QT-0004 as sent?" })).toBeTruthy();
    expect(
      dialog.getByText("It can't be changed after this. To change it later, copy it to a new draft."),
    ).toBeTruthy();
    expect(dialog.getAllByRole("button").map((button) => button.textContent)).toEqual(["Cancel", "Mark as sent"]);
  });

  it("has a main button that isn't a delete's", () => {
    const { dialog } = show();
    const main = dialog.getByRole("button", { name: "Mark as sent" });
    expect(main.className).toContain("btn-primary");
    expect(main.className).not.toContain("btn-danger");
  });

  it("goes ahead when the main button is pressed", async () => {
    const { dialog, onConfirm, onClose } = show();
    await user().click(dialog.getByRole("button", { name: "Mark as sent" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes without going ahead on Cancel and on Escape", async () => {
    const { dialog, onConfirm, onClose } = show();
    await user().click(dialog.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await user().keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("counts one press once, however quickly the button is pressed again", () => {
    // Never answered, as a save still on its way.
    const onConfirm = vi.fn<() => Promise<void>>(() => new Promise(() => undefined));
    const { dialog } = show(onConfirm);
    const main = dialog.getByRole("button", { name: "Mark as sent" });
    // Two clicks in one tick, before the page can redraw and disable the button.
    fireEvent.click(main);
    fireEvent.click(main);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("takes another press once the first has finished, such as after a refusal", async () => {
    const { dialog, onConfirm } = show();
    const main = dialog.getByRole("button", { name: "Mark as sent" });
    await user().click(main);
    await user().click(main);
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it("disables the main button while its work is on its way", () => {
    const { dialog } = show(undefined, undefined, true);
    expect((dialog.getByRole("button", { name: "Mark as sent" }) as HTMLButtonElement).disabled).toBe(true);
    expect((dialog.getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
