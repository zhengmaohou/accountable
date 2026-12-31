"""What the cash flow is worked out from, in seven reads however many records there are.

It reads the bills' and the invoices' tables, which no other later area does, and never writes.
"""

from collections import defaultdict
from datetime import date
from typing import Any

from sqlalchemy import (
    BigInteger,
    Column,
    ColumnElement,
    Connection,
    Row,
    case,
    cast,
    exists,
    extract,
    func,
    literal,
    select,
)

from accountable.bills.tables import bills
from accountable.cash_flow.forecast import Bill, Deal, Invoice, Moved, Records
from accountable.company import documents
from accountable.crm.rules import OPEN_STAGES
from accountable.crm.tables import deals, organizations
from accountable.invoices.tables import invoice_lines, invoice_payments, invoices


def _by_month(
    conn: Connection, day: Column[Any], cents: ColumnElement[int], opened_on: date | None
) -> dict[date, Moved]:
    """The money that moved, by the month of its own date, with the part on or after the balance date beside it.

    Both sums come from one read. Every month there has been counts, because a balance can start long ago (CF5).
    """
    since = literal(0) if opened_on is None else case((day >= opened_on, cents), else_=0)
    dated = (
        select(
            extract("year", day).label("year"),
            extract("month", day).label("month"),
            cents.label("cents"),
            since.label("since_cents"),
        )
        .where(day.is_not(None))
        .subquery()
    )
    found = conn.execute(
        select(dated.c.year, dated.c.month, func.sum(dated.c.cents), func.sum(dated.c.since_cents)).group_by(
            dated.c.year, dated.c.month
        )
    )
    # Postgres adds 64-bit numbers up as a decimal.
    return {
        date(int(year), int(month), 1): Moved(cents=int(moved), since_cents=int(moved_since))
        for year, month, moved, moved_since in found
    }


def _invoices(conn: Connection) -> list[Invoice]:
    """Every invoice but the void ones, with what's been paid on it and when last."""
    paid = (
        select(
            invoice_payments.c.invoice_id,
            func.sum(invoice_payments.c.amount_cents).label("paid_cents"),
            func.max(invoice_payments.c.paid_on).label("last_paid_on"),
        )
        .group_by(invoice_payments.c.invoice_id)
        .subquery()
    )
    found = conn.execute(
        select(
            invoices.c.id,
            invoices.c.number,
            invoices.c.status,
            deals.c.name.label("deal_name"),
            deals.c.organization_id,
            organizations.c.name.label("organization"),
            invoices.c.due_on,
            invoices.c.total_cents,
            # Postgres adds 64-bit numbers up as a decimal, so the sum is made a whole number again.
            cast(func.coalesce(paid.c.paid_cents, 0), BigInteger).label("paid_cents"),
            paid.c.last_paid_on,
        )
        .join(deals, invoices.c.deal_id == deals.c.id)
        .outerjoin(organizations, deals.c.organization_id == organizations.c.id)
        .outerjoin(paid, paid.c.invoice_id == invoices.c.id)
        .where(invoices.c.status != "void")
    )
    return [Invoice(**row._mapping) for row in found]


def _draft_lines(conn: Connection) -> dict[int, list[Row]]:
    by_draft = defaultdict(list)
    for line in conn.execute(
        select(invoice_lines.c.invoice_id, invoice_lines.c.quantity, invoice_lines.c.unit_price_cents)
        .join(invoices, invoice_lines.c.invoice_id == invoices.c.id)
        .where(invoices.c.status == "draft")
    ):
        by_draft[line.invoice_id].append(line)
    return by_draft


def _unpaid_bills(conn: Connection) -> list[Bill]:
    found = conn.execute(
        select(
            bills.c.id,
            bills.c.number,
            organizations.c.name.label("organization"),
            bills.c.due_date.label("due_on"),
            (bills.c.amount_cents + bills.c.tax_cents).label("cents"),
        )
        .join(organizations, organizations.c.id == bills.c.organization_id)
        .where(bills.c.paid_on.is_(None))
    )
    return [Bill(**row._mapping) for row in found]


def _open_deals_with_no_invoice(conn: Connection) -> list[Deal]:
    """A deal's invoices speak for it, unless every one is void (CF12)."""
    has_an_invoice = exists().where(invoices.c.deal_id == deals.c.id, invoices.c.status != "void")
    found = conn.execute(
        select(
            deals.c.id,
            deals.c.name,
            organizations.c.name.label("organization"),
            deals.c.close_date,
            deals.c.value,
            deals.c.probability,
        )
        .outerjoin(organizations, deals.c.organization_id == organizations.c.id)
        .where(deals.c.stage.in_(OPEN_STAGES), ~has_an_invoice)
    )
    return [Deal(**row._mapping) for row in found]


def read(conn: Connection) -> Records:
    settings = documents.current_settings(conn)
    opened_on = settings.opening_balance_on
    return Records(
        opening_balance_cents=settings.opening_balance_cents,
        opening_balance_on=opened_on,
        payment_terms_days=settings.payment_terms_days,
        tax_rate=settings.tax_rate,
        money_in=_by_month(conn, invoice_payments.c.paid_on, invoice_payments.c.amount_cents, opened_on),
        money_out=_by_month(conn, bills.c.paid_on, bills.c.amount_cents + bills.c.tax_cents, opened_on),
        invoices=_invoices(conn),
        draft_lines=_draft_lines(conn),
        bills=_unpaid_bills(conn),
        deals=_open_deals_with_no_invoice(conn),
    )
