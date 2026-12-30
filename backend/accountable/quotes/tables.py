"""The quotes area's tables: a quote on its deal, and its lines from the price list (QT1)."""

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Table,
    Text,
    column,
)

from accountable import who
from accountable.crm.tables import deals
from accountable.db import TABLE_OPTIONS, metadata, utc_now
from accountable.holds import Hold
from accountable.products.tables import products

# Statuses only move forward: a draft is sent, and a sent quote is accepted or declined (QT2).
# Expired is how a sent quote shows once its valid-until date has passed, and is never saved (QT3).
STATUSES = ("draft", "sent", "accepted", "declined")

_accepted = column("status") == "accepted"

quotes = Table(
    "quotes",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("number", Text, nullable=False),
    # No delete rule, so the database refuses to delete a deal with quotes, as the route does (QT23).
    Column("deal_id", ForeignKey(deals.c.id), nullable=False, index=True),
    Column("status", Text, nullable=False),
    Column("quote_date", Date, nullable=False),
    Column("valid_until", Date, nullable=False),
    # Worked out from the lines at every save of them, never taken from the request (QT11).
    Column("subtotal_cents", BigInteger, nullable=False),
    # Blank while a draft, which shows the settings and the deal as they are now. Sending
    # fixes them here, and nothing else writes them (QT13, QT14, QT26).
    Column("company_name", Text),
    Column("company_address", Text),
    Column("company_email", Text),
    Column("company_phone", Text),
    Column("tax_label", Text),
    # Thousandths of a percent, as the company settings keep it.
    Column("tax_rate", Integer),
    Column("prepared_for_organization", Text),
    Column("prepared_for_contact", Text),
    Column("sent_on", Date),
    Column("decided_on", Date),
    *who.columns(),
    CheckConstraint(column("status").in_(STATUSES), name="status"),
    # A deal has at most one accepted quote, whatever two requests at once try (QT19).
    Index("ix_quotes_one_accepted", "deal_id", unique=True, sqlite_where=_accepted, postgresql_where=_accepted),
    **TABLE_OPTIONS,
)

# A line keeps the product's name as it was when the line was added, and its own description
# and price, so a later change to the product never changes a quote (QT9). Its amount is
# worked out, never saved.
quote_lines = Table(
    "quote_lines",
    metadata,
    Column("id", Integer, primary_key=True),
    # Deleted with its quote, which only seed and empty do (QT22).
    Column("quote_id", ForeignKey(quotes.c.id, ondelete="CASCADE"), nullable=False, index=True),
    Column("position", Integer, nullable=False),
    # Products are archived, never deleted, so this needs no delete rule.
    Column("product_id", ForeignKey(products.c.id), nullable=False, index=True),
    Column("name", Text, nullable=False),
    Column("description", Text),
    Column("quantity", Integer, nullable=False),
    Column("unit_price_cents", BigInteger, nullable=False),
    Column("created_at", DateTime, nullable=False, default=utc_now),
    Column("updated_at", DateTime, nullable=False, default=utc_now, onupdate=utc_now),
    Index("ix_quote_lines_quote_id_position", "quote_id", "position"),
    **TABLE_OPTIONS,
)

# The quotes area's records, which npm run seed and npm run empty count before they delete them (C4).
# Lines go with their quotes, so they aren't counted on their own.
RECORDS = (quotes,)

# A quote holds its deal, so a deal with quotes can't be deleted (D4, QT23). It doesn't hold
# the deal's organization.
HOLDS = (Hold(quotes.c.deal_id, "quote"),)
