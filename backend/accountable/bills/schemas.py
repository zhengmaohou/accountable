"""The bills area's request and reply models, the Money section's reply, and the messages for its fields (BL14)."""

from datetime import date
from typing import Annotated

from pydantic import MISSING, AfterValidator, BaseModel, Field, StrictInt, computed_field

from accountable import api
from accountable.bills.tables import CATEGORIES
from accountable.who import Authorship

SUPPLIER_MESSAGE = "Choose a supplier"
NUMBER_BLANK = "Enter the bill number"
NUMBER_TAKEN = "This supplier already has a bill with this number"
DUE_BEFORE_BILL = "The due date can't be before the bill date"
CATEGORY_MESSAGE = "Choose a category"
PAID_IN_FUTURE = "The date paid can't be in the future"

# For a value that's missing or of the wrong kind. PATCH can't clear the date paid: mark-unpaid does that (BL9).
FIELD_MESSAGES = {
    "organization_id": SUPPLIER_MESSAGE,
    "number": NUMBER_BLANK,
    "bill_date": "Enter the bill date",
    "due_date": "Enter the due date",
    "amount_cents": "Enter an amount in dollars and cents, such as 49.50",
    "tax_cents": "Enter the tax in dollars and cents, such as 4.95",
    "category": CATEGORY_MESSAGE,
    "paid_on": "Enter the date it was paid",
}

MAX_NUMBER_LENGTH = 50
# $1 billion. Far more than any bill, and low enough that the totals of tens of thousands
# of bills are still whole numbers of cents the browser holds exactly (BL5).
MAX_CENTS = 100_000_000_000
# How long after its bill date a bill is due, unless the bill says otherwise (BL4).
DUE_AFTER_DAYS = 30


def _number(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError(NUMBER_BLANK)
    return value


def _up_to_a_billion(what: str) -> AfterValidator:
    def check(cents: int) -> int:
        if cents > MAX_CENTS:
            raise ValueError(f"Keep the {what} to $1 billion or less")
        return cents

    return AfterValidator(check)


def _category(value: str) -> str:
    if value not in CATEGORIES:
        raise ValueError(CATEGORY_MESSAGE)
    return value


# Spaces at the ends are dropped first, so they don't count.
BillNumber = Annotated[str, AfterValidator(_number), api.at_most(MAX_NUMBER_LENGTH, "bill number")]
# Strict, so 49.5, "4950" and true are refused rather than rounded or read as numbers.
Amount = Annotated[StrictInt, Field(ge=0), _up_to_a_billion("amount")]
Tax = Annotated[StrictInt, Field(ge=0), _up_to_a_billion("tax")]
Category = Annotated[str, AfterValidator(_category)]
Notes = Annotated[api.OptionalText, api.at_most(api.MAX_NOTES, "notes")]


class BillCreate(api.Request):
    """Every bill is added unpaid, so there's no paid_on here (BL9), and no request can send the total (BL5)."""

    organization_id: api.Id
    number: BillNumber
    bill_date: date
    # Left out, it's 30 days after the bill date (BL4).
    due_date: date | MISSING = MISSING
    amount_cents: Amount
    tax_cents: Tax = 0
    category: Category
    notes: Notes = None


class BillUpdate(api.Request):
    """Any of a bill's fields. The rest keep their saved values, and the checks needing those run in the router."""

    organization_id: api.Id | MISSING = MISSING
    number: BillNumber | MISSING = MISSING
    bill_date: date | MISSING = MISSING
    due_date: date | MISSING = MISSING
    amount_cents: Amount | MISSING = MISSING
    tax_cents: Tax | MISSING = MISSING
    category: Category | MISSING = MISSING
    notes: Notes = None
    paid_on: date | MISSING = MISSING


class BillRow(BaseModel):
    id: int
    organization_id: int
    organization_name: str
    number: str
    bill_date: date
    due_date: date
    amount_cents: int
    tax_cents: int
    category: str
    notes: str | None
    paid_on: date | None

    @computed_field
    @property
    def total_cents(self) -> int:
        return self.amount_cents + self.tax_cents


class BillDetail(BillRow, Authorship):
    pass


class Figure(BaseModel):
    """One of the Money section's three figures: some bills' totals, and how many bills they are (BL21)."""

    total_cents: int
    count: int


# One month's spending (BL23): its month, such as "2026-10", its label, such as "Oct", its total_cents, and
# the cents spent under each category's own name, such as software. It's a dict, not a model with a field for
# each category, so the categories stay listed in one place.
MonthSpending = dict[str, str | int]


class Summary(BaseModel):
    """Everything in the dashboard's Money section, worked out with the backend's today (BL20)."""

    today: date
    owed: Figure
    overdue: Figure
    due_soon: Figure
    due: list[BillRow]
    """The unpaid bills due today or in the 30 days after, for the timeline (BL22)."""
    months: list[MonthSpending]
