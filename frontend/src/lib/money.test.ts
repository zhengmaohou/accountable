import { describe, expect, it } from "vitest";

import { MAX_CENTS, money, parsePrice, parseSignedPrice, price, priceText, shortMoney } from "./money";

describe("money", () => {
  it("shows whole dollars with the currency and separators", () => {
    expect(money(48000)).toBe("$48,000");
    expect(money(1240000)).toBe("$1,240,000");
  });

  it("shows zero with its currency", () => {
    expect(money(0)).toBe("$0");
  });

  it("handles large values", () => {
    expect(money(12500000)).toBe("$12,500,000");
  });
});

describe("shortMoney", () => {
  it("shortens thousands", () => {
    expect(shortMoney(40000)).toBe("$40k");
    expect(shortMoney(100000)).toBe("$100k");
    expect(shortMoney(12500)).toBe("$12.5k");
  });

  it("shortens millions", () => {
    expect(shortMoney(1200000)).toBe("$1.2M");
    expect(shortMoney(2000000)).toBe("$2M");
  });

  it("leaves small values and zero alone, with the currency", () => {
    expect(shortMoney(0)).toBe("$0");
    expect(shortMoney(950)).toBe("$950");
  });

  it("gives cents both their digits", () => {
    expect(shortMoney(0.25)).toBe("$0.25");
    expect(shortMoney(0.5)).toBe("$0.50");
    expect(shortMoney(-2.5)).toBe("-$2.50");
  });
});

describe("price", () => {
  it.each([
    [0, "$0.00"],
    [7, "$0.07"],
    [4950, "$49.50"],
    [125000, "$1,250.00"],
    [114999, "$1,149.99"],
    [MAX_CENTS, "$1,000,000,000,000.00"],
  ])("shows %i cents as %s", (cents, shown) => {
    expect(price(cents)).toBe(shown);
  });
});

describe("priceText", () => {
  it("shows two figures after the point and no commas, for editing", () => {
    expect(priceText(125000)).toBe("1250.00");
    expect(priceText(4950)).toBe("49.50");
    expect(priceText(7)).toBe("0.07");
    expect(priceText(MAX_CENTS)).toBe("1000000000000.00");
  });
});

describe("parsePrice", () => {
  it.each(["49.50", "49.5", "$49.50", " 49.50 ", "$49.5"])("reads %j as 4950 cents", (text) => {
    expect(parsePrice(text)).toBe(4950);
  });

  it.each([
    ["1,250", 125000],
    ["$1,250.00", 125000],
    ["1250", 125000],
    ["49", 4900],
    ["0.29", 29],
    ["1.10", 110],
    [".5", 50],
    ["0", 0],
    ["1,000,000,000,000.00", MAX_CENTS],
  ])("reads %j as %i cents, by its digits", (text, cents) => {
    expect(parsePrice(text)).toBe(cents);
  });

  it.each(["49.505", "-1", "12a", "1,25", "12,3456", "", "   ", "$", ".", "49.", "4 9", "$$49", "1000000000000.01"])(
    "refuses %j",
    (text) => {
      expect(parsePrice(text)).toBeNull();
    },
  );

  it("gives back the same cents from what priceText shows", () => {
    const samples = [...Array.from({ length: 10_001 }, (_, cents) => cents), 114999, 900_719_925, MAX_CENTS];
    for (const cents of samples) expect(parsePrice(priceText(cents))).toBe(cents);
  });
});

describe("money below zero", () => {
  it.each([
    [-125000, "-$1,250.00", "-1250.00"],
    [-5, "-$0.05", "-0.05"],
    [-100, "-$1.00", "-1.00"],
  ])("puts the minus first: %i cents is %s, and %s for editing", (cents, shown, typed) => {
    expect(price(cents)).toBe(shown);
    expect(priceText(cents)).toBe(typed);
  });

  it.each([
    [-20000, "-$20k"],
    [-1500000, "-$1.5M"],
    [-250, "-$250"],
  ])("puts the minus first on an axis: %i is %s", (dollars, shown) => {
    expect(shortMoney(dollars)).toBe(shown);
  });
});

describe("parseSignedPrice", () => {
  it.each([
    ["-1250", -125000],
    ["-$1,250.00", -125000],
    ["$-1,250.00", -125000],
    [" -0.05 ", -5],
    ["$1,250.00", 125000],
    ["0", 0],
  ])("reads %j as %i cents, with the minus before or after the $", (typed, cents) => {
    expect(parseSignedPrice(typed)).toBe(cents);
  });

  it("reads a typed -0 as plain zero", () => {
    expect(Object.is(parseSignedPrice("-0"), 0)).toBe(true);
  });

  it.each(["--5", "-", "-$-5", "5-", "", "lots", "49.505"])("can't read %j", (typed) => {
    expect(parseSignedPrice(typed)).toBeNull();
  });

  it("leaves parsePrice refusing a minus, so no other box takes one", () => {
    expect(parsePrice("-5")).toBeNull();
    expect(parsePrice("$-5")).toBeNull();
  });
});
