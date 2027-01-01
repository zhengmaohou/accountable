"""The invoices open on a day, for Aged balances (J19): issued by then, and not void, with money
still owed once the payments dated up to that day are taken off. One query, however many there are (Q1)."""

from datetime import date

from sqlalchemy import Connection, func, select

from accountable.aged import Aged, OpenItem
from accountable.crm.tables import organizations
from accountable.invoices.tables import ISSUED, invoices, payments


def _open_on(conn: Connection, day: date) -> list[OpenItem]:
    paid = (
        select(payments.c.invoice_id, func.sum(payments.c.amount_cents).label("paid"))
        .where(payments.c.paid_on <= day)
        .group_by(payments.c.invoice_id)
        .subquery()
    )
    owed = invoices.c.total_cents - func.coalesce(paid.c.paid, 0)
    rows = conn.execute(
        select(
            invoices.c.id,
            invoices.c.number,
            invoices.c.organization_id,
            organizations.c.name.label("organization"),
            invoices.c.issue_date,
            invoices.c.due_date,
            owed.label("owed"),
        )
        .join(organizations, organizations.c.id == invoices.c.organization_id)
        .outerjoin(paid, paid.c.invoice_id == invoices.c.id)
        .where(invoices.c.status == ISSUED, invoices.c.issue_date <= day, owed > 0)
    ).all()
    return [
        OpenItem(
            id=row.id,
            number=row.number,
            organization_id=row.organization_id,
            organization=row.organization,
            issued_on=row.issue_date,
            due_date=row.due_date,
            owed_cents=int(row.owed),
        )
        for row in rows
    ]


AGED = Aged(side="customers", open_on=_open_on)
