"""A quote as its page and its PDF show it: the reply for one quote, which pdf.py draws.

This is the one place that decides between a draft's live values and a sent quote's
fixed ones. A draft shows the company's details and the tax as the settings have them
now, and who it's for as its deal has them now. Sending writes those onto the quote,
and from then on only the quote's own are shown (QT13, QT14, QT26).
"""

from collections.abc import Sequence
from datetime import date, timedelta
from typing import Any, Literal

from pydantic import BaseModel
from sqlalchemy import Connection, FromClause, Row, select

from accountable import who
from accountable.api import UtcTime
from accountable.company import tax
from accountable.company.schemas import rate_text
from accountable.company.tables import company_settings
from accountable.crm.rules import OPEN_STAGES
from accountable.crm.tables import contacts, deals, organizations
from accountable.quotes.tables import quote_lines, quotes
from accountable.users import Person

Status = Literal["draft", "sent", "accepted", "declined"]

VALID_FOR_DAYS = 30
"""A quote holds for 30 days from its date, unless that's changed while it's a draft (QT5)."""

# The columns sending fixes on a quote. Blank while it's a draft.
FIXED_BY_SENDING = (
    "company_name",
    "company_address",
    "company_email",
    "company_phone",
    "tax_label",
    "tax_rate",
    "prepared_for_organization",
    "prepared_for_contact",
)


class Company(BaseModel):
    name: str | None
    address: str | None
    email: str | None
    phone: str | None


class PreparedFor(BaseModel):
    organization: str | None
    contact: str | None


class Deal(BaseModel):
    id: int
    name: str
    open: bool
    accepted_quote: str | None
    """The number of the deal's accepted quote, which stops it accepting another (QT19)."""


class Line(BaseModel):
    id: int
    product_id: int
    name: str
    description: str | None
    quantity: int
    unit_price_cents: int
    amount_cents: int


class Document(BaseModel):
    """Every word and figure on the quote. Its id, number and who added it are blank on a
    new draft, before its first save (QT5)."""

    id: int | None
    number: str | None
    status: Status
    deal: Deal
    quote_date: date
    valid_until: date
    sent_on: date | None
    decided_on: date | None
    company: Company
    prepared_for: PreparedFor
    tax_label: str | None
    tax_rate: str
    lines: list[Line]
    subtotal_cents: int
    tax_cents: int
    total_cents: int
    created_at: UtcTime | None
    created_by: Person | None
    updated_at: UtcTime | None
    updated_by: Person | None


_NOBODY_YET = {"created_at": None, "created_by": None, "updated_at": None, "updated_by": None}

# Where a draft's values come from: the company's details and the tax from the settings'
# one row, and who it's for from its deal. Each is named after the quote's column it fills.
_LIVE = {
    "company_name": company_settings.c.company_name,
    "company_address": company_settings.c.address,
    "company_email": company_settings.c.email,
    "company_phone": company_settings.c.phone,
    "tax_label": company_settings.c.tax_label,
    "tax_rate": company_settings.c.tax_rate,
    "prepared_for_organization": organizations.c.name,
    "prepared_for_contact": contacts.c.name,
}
assert tuple(_LIVE) == FIXED_BY_SENDING

_accepted = quotes.alias("accepted")
# The deal as a quote shows it, and everything a draft follows, read with the quote in one
# query, because each query is a round trip to the shared app's database.
_about_the_deal = [
    deals.c.name.label("deal_name"),
    deals.c.stage.label("deal_stage"),
    select(_accepted.c.number)
    .where(_accepted.c.deal_id == deals.c.id, _accepted.c.status == "accepted")
    .scalar_subquery()
    .label("accepted_quote"),
    *(column.label(f"live_{name}") for name, column in _LIVE.items()),
]


def _beside_the_deal(source: FromClause) -> FromClause:
    """Joins what a deal's quotes show to a source that already has the deals."""
    return (
        source.outerjoin(organizations, deals.c.organization_id == organizations.c.id)
        .outerjoin(contacts, deals.c.main_contact_id == contacts.c.id)
        .join(company_settings, company_settings.c.id == 1)
    )


_deal = select(deals.c.id.label("deal_id"), *_about_the_deal).select_from(_beside_the_deal(deals))
_quote = who.with_names(
    select(quotes, *_about_the_deal).select_from(_beside_the_deal(quotes.join(deals, quotes.c.deal_id == deals.c.id))),
    quotes,
)


def _live(row: Row) -> dict[str, Any]:
    return {name: getattr(row, f"live_{name}") for name in FIXED_BY_SENDING}


def as_things_are_now(conn: Connection, deal_id: int) -> dict[str, Any]:
    """What a draft shows, and what sending fixes on the quote: the company's details and
    the tax from the settings, and the names of the deal's organization and main contact."""
    return _live(conn.execute(_deal.where(deals.c.id == deal_id)).one())


def tax_rate_of(quote: Any, settings_rate: int) -> int:
    """The rate a quote's tax is worked out at: its own once sent, the settings' while a draft."""
    return settings_rate if quote.status == "draft" else quote.tax_rate


def accepted_number(conn: Connection, deal_id: int) -> str | None:
    """The number of the deal's accepted quote, if it has one. The database keeps it to one."""
    return conn.scalar(select(quotes.c.number).where(quotes.c.deal_id == deal_id, quotes.c.status == "accepted"))


def read(conn: Connection, quote_id: int) -> Document | None:
    quote = conn.execute(_quote.where(quotes.c.id == quote_id)).one_or_none()
    if quote is None:
        return None
    shown = _live(quote) if quote.status == "draft" else {name: getattr(quote, name) for name in FIXED_BY_SENDING}
    lines = conn.execute(
        select(quote_lines).where(quote_lines.c.quote_id == quote_id).order_by(quote_lines.c.position)
    ).all()
    return _document(
        quote,
        shown,
        lines,
        id=quote.id,
        number=quote.number,
        status=quote.status,
        quote_date=quote.quote_date,
        valid_until=quote.valid_until,
        sent_on=quote.sent_on,
        decided_on=quote.decided_on,
        **who.authorship(quote),
    )


def for_new(conn: Connection, deal_id: int, today: date) -> Document | None:
    """What a new draft on the deal starts with, before anything is saved (QT5). None without the deal."""
    deal = conn.execute(_deal.where(deals.c.id == deal_id)).one_or_none()
    if deal is None:
        return None
    return _document(
        deal,
        _live(deal),
        [],
        id=None,
        number=None,
        status="draft",
        quote_date=today,
        valid_until=today + timedelta(days=VALID_FOR_DAYS),
        sent_on=None,
        decided_on=None,
        **_NOBODY_YET,
    )


def _document(deal: Row, shown: dict[str, Any], lines: Sequence[Row], **quote: Any) -> Document:
    """deal is any row read with _about_the_deal and the deal's id."""
    totals = tax.totals(lines, shown["tax_rate"])
    return Document(
        **quote,
        deal=Deal(
            id=deal.deal_id,
            name=deal.deal_name,
            open=deal.deal_stage in OPEN_STAGES,
            accepted_quote=deal.accepted_quote,
        ),
        company=Company(
            name=shown["company_name"],
            address=shown["company_address"],
            email=shown["company_email"],
            phone=shown["company_phone"],
        ),
        prepared_for=PreparedFor(
            organization=shown["prepared_for_organization"], contact=shown["prepared_for_contact"]
        ),
        tax_label=shown["tax_label"],
        tax_rate=rate_text(shown["tax_rate"]),
        lines=[
            Line(**line._mapping, amount_cents=tax.line_amount(line.quantity, line.unit_price_cents)) for line in lines
        ],
        subtotal_cents=totals.subtotal_cents,
        tax_cents=totals.tax_cents,
        total_cents=totals.total_cents,
    )
