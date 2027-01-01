"""What another area may know about a quote, such as the invoices made from accepted ones (V32 to
V35, V38).

The area that keeps quotes reads them in these terms, and main.py puts its reader on the app. The
areas that make documents from a quote get it there, so they never name the area that keeps it.
"""

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import Connection


@dataclass(frozen=True)
class QuotedLine:
    product_id: int
    name: str
    description: str | None
    quantity: int
    unit_price_cents: int


@dataclass(frozen=True)
class Quoted:
    """A quote as it's saved. The tax rate and Prepared for are fixed when it's sent, or declined
    as a draft, so they're blank on a draft."""

    id: int
    number: str
    deal_id: int
    status: str
    tax_rate: int | None
    """Thousandths of a percent, as the settings keep it."""
    prepared_for_organization: str | None
    prepared_for_contact: str | None
    prepared_for_email: str | None
    lines: Sequence[QuotedLine]
    """In the order they were added."""


QuoteReader = Callable[[Connection, int], Quoted | None]
"""The quote with this id, or None if there's none."""


def app_quote_reader(request: Request) -> QuoteReader:
    """The reader main.py puts on the app. Tests can stand in for it."""
    return request.app.state.quote_reader


ReadQuote = Annotated[QuoteReader, Depends(app_quote_reader)]
