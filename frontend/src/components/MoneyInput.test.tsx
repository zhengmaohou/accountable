import { render, screen } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it } from "vitest";

import { user } from "../test-utils";
import { MoneyInput } from "./MoneyInput";

describe("MoneyInput", () => {
  it("is a box for an amount, with a $ that screen readers skip", () => {
    render(<MoneyInput aria-label="Unit price" />);
    const box = screen.getByRole("textbox", { name: "Unit price" });
    expect(box.getAttribute("inputmode")).toBe("decimal");
    expect(box.parentElement?.textContent).toBe("$");
    expect(screen.getByText("$").getAttribute("aria-hidden")).toBe("true");
  });

  it("keeps what's typed as typed, for the form to read as cents", async () => {
    render(<MoneyInput aria-label="Amount" />);
    const box = screen.getByRole<HTMLInputElement>("textbox", { name: "Amount" });
    await user().type(box, "1,250.5");
    expect(box.value).toBe("1,250.5");
  });

  it("hands the box itself what a form gives it, its ref included", () => {
    const ref = createRef<HTMLInputElement>();
    render(<MoneyInput ref={ref} id="bill-amount" name="amount_cents" aria-invalid defaultValue="49.50" />);
    expect(ref.current).toBe(document.getElementById("bill-amount"));
    expect(ref.current?.name).toBe("amount_cents");
    expect(ref.current?.getAttribute("aria-invalid")).toBe("true");
    expect(ref.current?.value).toBe("49.50");
  });
});
