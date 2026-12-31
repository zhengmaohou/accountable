import unicodedata

from sqlalchemy import BigInteger, Column, Date, ForeignKey, Index, Integer, Table, Text

from accountable import who
from accountable.crm.tables import organizations
from accountable.db import TABLE_OPTIONS, metadata
from accountable.holds import Hold

# The kinds of spending a bill is filed under, in the order every list and chart shows them (BL6).
CATEGORIES = ("software", "contractors", "travel", "office", "marketing", "other")

bills = Table(
    "bills",
    metadata,
    Column("id", Integer, primary_key=True),
    # The supplier. It has no delete rule, so the database too refuses to delete an organization that has bills (D4).
    Column("organization_id", ForeignKey(organizations.c.id), nullable=False),
    Column("number", Text, nullable=False),
    # Set from the number on every save. Its unique index, with the supplier, keeps one supplier's numbers apart (BL3).
    Column("number_key", Text, nullable=False),
    Column("bill_date", Date, nullable=False),
    Column("due_date", Date, nullable=False),
    # Whole cents. There's no column for the total: every reply adds these two, so it can't drift from them (BL5).
    Column("amount_cents", BigInteger, nullable=False),
    Column("tax_cents", BigInteger, nullable=False, default=0),
    Column("category", Text, nullable=False),
    Column("notes", Text),
    # The date it was paid, and blank while it's unpaid. Overdue is never kept: it comes from due_date and today (BL8).
    Column("paid_on", Date),
    *who.columns(),
    # It starts with the supplier, so it's the index on that foreign key too.
    Index("ix_bills_organization_id_number_key", "organization_id", "number_key", unique=True),
    **TABLE_OPTIONS,
)

# The bills area's records, which npm run seed and npm run empty count before they delete them (C4).
RECORDS = (bills,)

# A bill holds its supplier: an organization with bills can't be deleted (BL17).
HOLDS = (Hold(bills.c.organization_id, "bill"),)


def number_key(number: str) -> str:
    """The number with its case taken out in any language, as a product's name is (G2), so
    "ls-20418" clashes with "LS-20418". Worked out here rather than by either database, so both agree."""
    return unicodedata.normalize("NFC", number.casefold())
