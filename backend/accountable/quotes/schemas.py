"""The quotes' request models and their checks, the replies that aren't the quote itself,
and the messages for their fields. document.py has the quote as its page and PDF show it."""

from collections.abc import Sequence
from datetime import date
from typing import Annotated, Any

from pydantic import MISSING, BaseModel, Field, ValidationError

from accountable import api
from accountable.company import tax
from accountable.quotes.document import Document, Status

MAX_LINES = 100

DEAL_MESSAGE = "Choose a deal"
VALID_UNTIL_MESSAGE = "Choose a valid-until date"
BEFORE_THE_QUOTES_DATE = "Choose a date on or after the quote's date"
BEFORE_TODAY = "Choose a valid-until date from today on."
LINES_MESSAGE = "Check the quote's lines"
TOO_MANY_LINES = f"Keep the quote to {MAX_LINES} lines or fewer"
PRICE_MESSAGE = "Enter a price in dollars and cents, such as 49.50"
PRODUCT_MESSAGE = "Choose a product"
ARCHIVED_PRODUCT = "This product is archived. Choose another."
NOT_THIS_QUOTES_LINE = "This line isn't on this quote"

# For a value of the wrong kind in a request to one of the quotes' routes.
FIELD_MESSAGES = {
    "deal_id": DEAL_MESSAGE,
    "organization_id": "Choose an organization",
    "valid_until": VALID_UNTIL_MESSAGE,
    "lines": LINES_MESSAGE,
}

# A line's fields, which a reply names with their line, such as lines.2.quantity.
LINE_MESSAGES = {
    "id": NOT_THIS_QUOTES_LINE,
    "product_id": PRODUCT_MESSAGE,
    "quantity": tax.QUANTITY_MESSAGE,
    "unit_price_cents": PRICE_MESSAGE,
}

Description = Annotated[api.OptionalText, api.at_most(api.MAX_NOTES, "description")]


class LineIn(api.Request):
    """A line as the form sends it: a new one names its product, and one already on the
    quote its id, with its product beside it in case a teammate has removed the line since,
    when the save puts it back as a new one (QT15). Its name and amount are never taken
    from here (QT9, QT11)."""

    id: api.Id | None = None
    product_id: api.Id | None = None
    description: Description = None
    quantity: tax.Quantity
    unit_price_cents: api.Cents


# The lines arrive whole, in order, and are checked one by one by checked_lines(), so each
# error can name its line.
SentLines = list[dict[str, Any]]


class QuoteCreate(api.Request):
    deal_id: api.Id
    valid_until: date | MISSING = MISSING
    lines: SentLines = Field(default_factory=list)


class QuoteUpdate(api.Request):
    """A draft's valid-until date, its lines, or both. What isn't sent keeps its value."""

    valid_until: date | MISSING = MISSING
    lines: SentLines | MISSING = MISSING


def checked_lines(sent: Sequence[dict[str, Any]]) -> list[LineIn]:
    """Each line checked on its own, so an error sits beside its own box, as lines.2.quantity (F2)."""
    if len(sent) > MAX_LINES:
        raise api.FieldError({"lines": TOO_MANY_LINES})
    lines: list[LineIn] = []
    fields: dict[str, str] = {}
    for place, line in enumerate(sent):
        try:
            lines.append(LineIn.model_validate(line))
        except ValidationError as error:
            in_the_line = [{**each, "loc": ("line", *each["loc"])} for each in error.errors()]
            for name, message in api.field_messages(in_the_line, LINE_MESSAGES).items():
                fields[f"lines.{place}.{name}"] = message
    if fields:
        raise api.FieldError(fields)
    return lines


class Link(BaseModel):
    id: int
    name: str


class QuoteRow(BaseModel):
    """A quote in the Quotes table and the panels, with its status as saved (QT3)."""

    id: int
    number: str
    status: Status
    deal: Link
    organization: Link | None
    quote_date: date
    valid_until: date
    subtotal_cents: int
    tax_cents: int
    total_cents: int


class AcceptChanges(BaseModel):
    """What accepting did to the deal, for the message that says so (QT18)."""

    deal_name: str
    deal_value: int
    close_date: date | None
    new_customer: str | None


class AcceptResult(BaseModel):
    quote: Document
    changes: AcceptChanges
