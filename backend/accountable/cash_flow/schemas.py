"""The cash flow's one reply: 15 months of money, with what's behind the last four (CF2, CF3, CF16)."""

from datetime import date
from typing import Literal

from pydantic import BaseModel


class ExpectedItem(BaseModel):
    """One thing that's expected, on one day."""

    id: int
    organization: str | None
    expected_on: date
    cents: int


class ExpectedInvoice(ExpectedItem):
    """An issued invoice, at its balance."""

    number: str
    due_on: date


class ExpectedBill(ExpectedItem):
    """An unpaid bill, at its total with tax."""

    number: str
    due_on: date


class LikelyDeal(ExpectedItem):
    """An open deal, at its value times its probability."""

    kind: Literal["deal"] = "deal"
    name: str
    close_date: date
    value: int
    """Whole dollars, as a deal keeps it."""
    probability: int


class LikelyDraft(ExpectedItem):
    """A draft invoice, at its total with tax, called by its deal's name."""

    kind: Literal["draft"] = "draft"
    name: str


class Expected(BaseModel):
    """The items behind a month's expected figures, each list by expected date, then due date, then id."""

    invoices: list[ExpectedInvoice]
    bills: list[ExpectedBill]
    likely: list[LikelyDeal | LikelyDraft]


class Month(BaseModel):
    key: str
    label: str
    in_cents: int
    out_cents: int
    expected_in_cents: int = 0
    expected_out_cents: int = 0
    likely_cents: int = 0
    balance_cents: int | None
    """At the month's end, so it's a forecast from the current month on. None where there's no balance (CF5, CF6)."""
    likely_balance_cents: int | None = None
    """The balance with all the likely money expected by then. None in the finished months too."""
    expected: Expected | None = None
    """None for a month that has finished."""


class CashFlow(BaseModel):
    today: date
    balance_cents: int | None
    """Today's, or None with no opening balance."""
    months: list[Month]
    """The last 12, ending with this one, then the three forecast months."""
