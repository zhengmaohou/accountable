from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    Table,
    Text,
    column,
)

from accountable.db import TABLE_OPTIONS, metadata, utc_now
from accountable.users import users

# One row, with id 1, added by the migration. Each setting's default lives in the
# table itself, so that row, and the clearing steps' DEFAULT, take them from here (B13).
company_settings = Table(
    "company_settings",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("company_name", Text),
    Column("address", Text),
    Column("email", Text),
    Column("phone", Text),
    Column("tax_label", Text, server_default="Sales tax"),
    # Thousandths of a percent, so 8.875% is 8875 and never a binary fraction (B7).
    Column("tax_rate", Integer, nullable=False, server_default="0"),
    Column("payment_terms_days", Integer, nullable=False, server_default="30"),
    Column("quote_prefix", Text, nullable=False, server_default="QT-"),
    Column("invoice_prefix", Text, nullable=False, server_default="INV-"),
    # How the company's quotes and invoices look (B18): one of three designs, an accent color and a logo.
    Column("design", Text, nullable=False, server_default="classic"),
    Column("accent_color", Text, nullable=False, server_default="#073B4C"),
    # The PNG or JPEG as it was uploaded (B20). No ordinary read of the settings selects it.
    Column("logo", LargeBinary),
    Column("logo_type", Text),
    # Kept when the logo is saved, so the settings' reply can say which logo it is without reading the bytes.
    Column("logo_fingerprint", Text),
    # Where the cash balance starts from (B22): the cash in whole cents at the start of the day. Both or neither.
    Column("opening_balance_cents", BigInteger),
    Column("opening_balance_on", Date),
    Column("created_at", DateTime, nullable=False, default=utc_now),
    Column("updated_at", DateTime, nullable=False, default=utc_now),
    # Blank until someone saves them, and again after the clearing steps (B9).
    Column("updated_by", ForeignKey(users.c.id), index=True),
    CheckConstraint(column("id") == 1, name="one_row"),
    **TABLE_OPTIONS,
)

# How many numbers each kind of document has taken, so the next is one more (B15). A kind's
# row is added when it takes its first number. npm run seed and npm run empty delete the
# rows, as they delete the documents, so each count starts again at 1 (C4).
number_counters = Table(
    "number_counters",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("kind", Text, nullable=False),
    Column("last_number", Integer, nullable=False),
    Column("created_at", DateTime, nullable=False, default=utc_now),
    Column("updated_at", DateTime, nullable=False, default=utc_now, onupdate=utc_now),
    Index("ix_number_counters_kind", "kind", unique=True),
    **TABLE_OPTIONS,
)
