"""The bills open on a day, for Aged balances (J20): dated by then, and unpaid now or paid after
that day. One query, however many there are (Q1)."""

from datetime import date

from sqlalchemy import Connection, or_, select

from accountable.aged import Aged, OpenItem
from accountable.bills.tables import bills
from accountable.crm.tables import organizations

_total = bills.c.amount_cents + bills.c.tax_cents


def _open_on(conn: Connection, day: date) -> list[OpenItem]:
    rows = conn.execute(
        select(
            bills.c.id,
            bills.c.bill_number,
            bills.c.organization_id,
            organizations.c.name.label("organization"),
            bills.c.bill_date,
            bills.c.due_date,
            _total.label("owed"),
        )
        .join(organizations, organizations.c.id == bills.c.organization_id)
        .where(bills.c.bill_date <= day, or_(bills.c.paid_on.is_(None), bills.c.paid_on > day), _total > 0)
    ).all()
    return [
        OpenItem(
            id=row.id,
            number=row.bill_number,
            organization_id=row.organization_id,
            organization=row.organization,
            issued_on=row.bill_date,
            due_date=row.due_date,
            owed_cents=int(row.owed),
        )
        for row in rows
    ]


AGED = Aged(side="suppliers", open_on=_open_on)
