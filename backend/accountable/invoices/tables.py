from sqlalchemy import BigInteger, Column, Date, ForeignKey, Index, Integer, Table, Text

from accountable import who
from accountable.crm.tables import deals
from accountable.db import TABLE_OPTIONS, metadata
from accountable.holds import Hold
from accountable.products.tables import products

# What's kept: part paid and overdue are worked out on each read (IN2).
STATUSES = ("draft", "issued", "paid", "void")
METHODS = ("bank_transfer", "card", "check", "cash", "other")

invoices = Table(
    "invoices",
    metadata,
    Column("id", Integer, primary_key=True),
    # No delete rule: an invoice holds its deal, so the database refuses that delete too (D4, IN4).
    Column("deal_id", ForeignKey(deals.c.id), nullable=False, index=True),
    Column("status", Text, nullable=False),
    Column("bill_to", Text, nullable=False),
    # Everything from here to the sums is blank on a draft, and kept as it was at issue (IN13).
    Column("number", Text),
    Column("issued_on", Date),
    Column("due_on", Date),
    Column("company_name", Text),
    Column("company_address", Text),
    Column("company_email", Text),
    Column("company_phone", Text),
    Column("tax_label", Text),
    # Thousandths of a percent, as the settings keep it (B7).
    Column("tax_rate", Integer),
    Column("subtotal_cents", BigInteger),
    Column("tax_cents", BigInteger),
    Column("total_cents", BigInteger),
    *who.columns(),
    # Behind take_number: two invoices can never share a number, and drafts all have none (IN12).
    Index("ix_invoices_number", "number", unique=True),
    **TABLE_OPTIONS,
)

invoice_lines = Table(
    "invoice_lines",
    metadata,
    Column("id", Integer, primary_key=True),
    # Deleted with the invoice, which only a draft can be (IN11).
    Column("invoice_id", ForeignKey(invoices.c.id, ondelete="CASCADE"), nullable=False, index=True),
    # The product the line was picked from. Products are never deleted (G9).
    Column("product_id", ForeignKey(products.c.id), nullable=False, index=True),
    Column("position", Integer, nullable=False),
    Column("description", Text, nullable=False),
    Column("quantity", Integer, nullable=False),
    Column("unit_price_cents", BigInteger, nullable=False),
    **TABLE_OPTIONS,
)

# Named for its invoices, so another area's payments, such as those on bills, can have a table of their own.
invoice_payments = Table(
    "invoice_payments",
    metadata,
    Column("id", Integer, primary_key=True),
    # No delete rule: only a draft is ever deleted, and a draft has no payments.
    Column("invoice_id", ForeignKey(invoices.c.id), nullable=False, index=True),
    Column("paid_on", Date, nullable=False, index=True),
    Column("amount_cents", BigInteger, nullable=False),
    Column("method", Text, nullable=False),
    Column("reference", Text),
    *who.columns(),
    **TABLE_OPTIONS,
)

# What npm run seed and npm run empty count before they delete them (C4).
RECORDS = (invoices, invoice_payments)

# An invoice holds its deal, a draft or a void one included (IN4).
HOLDS = (Hold(invoices.c.deal_id, "invoice"),)
