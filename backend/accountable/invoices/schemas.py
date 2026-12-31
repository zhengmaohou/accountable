"""The invoices' request and reply models, and the messages for their fields (IN8, IN16).

Requests send lines and never sums: api.Request ignores any field a model doesn't name,
so an amount, a total or a balance in a request is dropped before anything reads it (IN9).
"""

from datetime import date
from typing import Annotated, Any, Literal

from pydantic import MISSING, AfterValidator, BaseModel, BeforeValidator, StrictInt

from accountable import api, who
from accountable.company import schemas as company_schemas
from accountable.company import tax
from accountable.users import Person

MAX_BILL_TO = 500
MAX_BILL_TO_LINES = 8
MAX_LINES = 100

DEAL_MESSAGE = "Choose a won deal"
BILL_TO_BLANK = "Enter who the invoice is for"
BILL_TO_LONG = "Keep Bill to to 8 lines and 500 characters"
NO_LINES = "Add at least one line"
TOO_MANY_LINES = "Keep an invoice to 100 lines or fewer"
DESCRIPTION_BLANK = "Enter a description"
DESCRIPTION_LONG = "Keep the description to one line of 200 characters or fewer"
PRICE_MESSAGE = "Enter a price in dollars and cents, such as 49.50"
NOTHING_TO_PAY = "An invoice needs a total above $0.00"
PRODUCT_MESSAGE = "Choose a product from the price list"
ARCHIVED_MESSAGE = "This product is archived. Choose an active one"

DATE_BLANK = "Enter a date"
DATE_FUTURE = "A payment can't be dated in the future"
AMOUNT_MESSAGE = "Enter an amount in dollars and cents, such as 49.50"
AMOUNT_ZERO = "Enter an amount above $0.00"
METHOD_MESSAGE = "Choose how it was paid"

# For a value of the wrong kind, or one left out. A line's fields are looked up by their own names.
FIELD_MESSAGES = {
    "deal_id": DEAL_MESSAGE,
    "bill_to": BILL_TO_BLANK,
    "lines": NO_LINES,
    "product_id": PRODUCT_MESSAGE,
    "description": DESCRIPTION_BLANK,
    "quantity": tax.QUANTITY_MESSAGE,
    "unit_price_cents": PRICE_MESSAGE,
    "paid_on": DATE_BLANK,
    "amount_cents": AMOUNT_MESSAGE,
    "method": METHOD_MESSAGE,
    "design": company_schemas.DESIGN_MESSAGE,
    "accent_color": company_schemas.ACCENT_COLOR_MESSAGE,
}


def money(cents: int) -> str:
    """ "$1,200.00", for the messages that name an amount."""
    return f"${cents // 100:,}.{cents % 100:02d}"


def too_much(balance_cents: int) -> str:
    return f"That's more than the {money(balance_cents)} still owed"


def _bill_to(value: str) -> str:
    """Free text over a few lines, as it will print: line endings made the same, and no space around it."""
    value = value.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not value:
        raise ValueError(BILL_TO_BLANK)
    if len(value) > MAX_BILL_TO or value.count("\n") >= MAX_BILL_TO_LINES:
        raise ValueError(BILL_TO_LONG)
    return value


def _description(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError(DESCRIPTION_BLANK)
    if len(value) > api.MAX_LINE or "\n" in value or "\r" in value:
        raise ValueError(DESCRIPTION_LONG)
    return value


def _some_lines(value: Any) -> Any:
    """Counted before any line is read, so a request of a million lines costs nothing."""
    if not isinstance(value, list) or not value:
        raise ValueError(NO_LINES)
    if len(value) > MAX_LINES:
        raise ValueError(TOO_MANY_LINES)
    return value


def _more_than_nothing(value: int) -> int:
    if value <= 0:
        raise ValueError(AMOUNT_ZERO)
    return value


BillTo = Annotated[str, AfterValidator(_bill_to)]
Description = Annotated[str, AfterValidator(_description)]
Method = Literal["bank_transfer", "card", "check", "cash", "other"]
# Strict, so 49.5, "4950" and true are refused rather than rounded or read as numbers.
Amount = Annotated[StrictInt, AfterValidator(_more_than_nothing)]
Reference = Annotated[api.OptionalText, api.at_most(api.MAX_LINE, "reference")]


class TypedLine(api.Request):
    """A line as the form has it, which is all the preview needs."""

    description: Description
    quantity: tax.Quantity
    unit_price_cents: api.Cents


class LineIn(TypedLine):
    """A line to save, with the product it was picked from (IN7)."""

    product_id: api.Id


class InvoiceCreate(api.Request):
    deal_id: api.Id
    bill_to: BillTo
    lines: Annotated[list[LineIn], BeforeValidator(_some_lines)]


class InvoiceUpdate(api.Request):
    """A draft's Bill to, its lines, or both. Lines sent replace the lot. The deal is fixed once saved (IN3)."""

    bill_to: BillTo | MISSING = MISSING
    lines: Annotated[list[LineIn], BeforeValidator(_some_lines)] | MISSING = MISSING


class DraftPreview(api.Request):
    """A draft as typed, to lay out and save nothing (IN20)."""

    bill_to: BillTo
    lines: Annotated[list[TypedLine], BeforeValidator(_some_lines)]


class SamplePreview(api.Request):
    """The look as chosen on the Company settings page, before anything is saved (IN33)."""

    design: company_schemas.Design
    accent_color: company_schemas.AccentColor
    logo: bool = False


class PaymentCreate(api.Request):
    paid_on: date
    amount_cents: Amount
    method: Method
    reference: Reference = None


ShownAs = Literal["draft", "issued", "part_paid", "overdue", "paid", "void"]


class Named(BaseModel):
    id: int
    name: str


class InvoiceRow(BaseModel):
    """An invoice in a list. Its status is what it shows as, worked out from the backend's own today (IN2)."""

    id: int
    number: str | None
    status: ShownAs
    deal: Named
    organization: Named | None
    issued_on: date | None
    due_on: date | None
    total_cents: int
    paid_cents: int
    # Blank on a draft and a void invoice, which owe nothing, and 0 on a paid one (IN25).
    balance_cents: int | None


class Line(BaseModel):
    id: int
    product_id: int
    description: str
    quantity: int
    unit_price_cents: int
    amount_cents: int


class Payment(BaseModel):
    id: int
    paid_on: date
    amount_cents: int
    method: Method
    reference: str | None
    created_at: api.UtcTime
    created_by: Person | None


class InvoiceDetail(InvoiceRow, who.Authorship):
    bill_to: str
    lines: list[Line]
    subtotal_cents: int
    tax_cents: int
    tax_label: str | None
    tax_rate: str
    days_overdue: int | None
    payments: list[Payment]


class Paper(BaseModel):
    """An invoice's paper as pages of items, each with its place in points (IN20)."""

    pages: list[dict[str, Any]]


class DraftPaper(Paper):
    subtotal_cents: int
    tax_cents: int
    total_cents: int


class LateBlock(BaseModel):
    block: Literal["not_due", "1_30", "31_60", "61_90", "over_90"]
    cents: int
    count: int


class MonthPaid(BaseModel):
    key: str
    label: str
    cents: int


class Money(BaseModel):
    """The dashboard's Money section, in one reply (IN29 to IN31)."""

    owed_cents: int
    overdue_cents: int
    overdue_count: int
    late: list[LateBlock]
    months: list[MonthPaid]
