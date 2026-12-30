"""The bills routes and their queries (BL1 to BL24)."""

from collections.abc import Generator, Iterable, Mapping, Sequence
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from typing import Any

from fastapi import APIRouter, HTTPException
from sqlalchemy import Connection, Row, Select, delete, insert, select, update
from sqlalchemy.exc import IntegrityError

from accountable import api, db, who
from accountable.auth import CurrentUser
from accountable.bills import schemas
from accountable.bills.tables import CATEGORIES, bills, number_key
from accountable.crm.tables import organizations
from accountable.months import Month, last_months, month_key

router = APIRouter(prefix="/bills")

# How far ahead the Money section looks for bills falling due: today and the 30 days after (BL21).
DUE_SOON_DAYS = 30


def _with_supplier(*columns: Any) -> Select:
    """These columns of each bill, with its supplier's name. Every bill has a supplier, so none is left out (BL2)."""
    return select(*columns, organizations.c.name.label("organization_name")).join(
        organizations, organizations.c.id == bills.c.organization_id
    )


# What a list shows of each bill. Who added it and when is left for the bill's own page, so a list of
# 2,000 bills doesn't read columns it never shows.
_listed = _with_supplier(*(column for column in bills.c if column.name in schemas.BillRow.model_fields))
_with_names = who.with_names(_with_supplier(bills), bills)


def _get(conn: Connection, bill_id: int) -> Row:
    row = conn.execute(_with_names.where(bills.c.id == bill_id)).one_or_none()
    if row is None:
        raise HTTPException(404, "Bill not found")
    return row


def _detail(row: Row) -> schemas.BillDetail:
    return schemas.BillDetail(**{**row._mapping, **who.authorship(row)})


def _number_taken(conn: Connection, bill: Mapping[str, Any], bill_id: int | None) -> bool:
    """Whether another of the supplier's bills has the number, in any case. A bill's own
    number doesn't count, so it can change its case (BL3)."""
    query = select(bills.c.id).where(
        bills.c.organization_id == bill["organization_id"], bills.c.number_key == number_key(bill["number"])
    )
    if bill_id is not None:
        query = query.where(bills.c.id != bill_id)
    return conn.execute(query).first() is not None


def _number_problem(conn: Connection, bill: Mapping[str, Any], bill_id: int | None) -> dict[str, str]:
    """Every save checks first, inside the write lock, so the usual case never reaches the unique index."""
    return {"number": schemas.NUMBER_TAKEN} if _number_taken(conn, bill, bill_id) else {}


def _supplier_problem(conn: Connection, bill: Mapping[str, Any]) -> dict[str, str]:
    supplier = conn.execute(select(organizations.c.id).where(organizations.c.id == bill["organization_id"])).first()
    return {} if supplier else {"organization_id": schemas.SUPPLIER_MESSAGE}


def _refuse_what_breaks_the_rules(conn: Connection, bill: Mapping[str, Any], bill_id: int | None, today: date) -> None:
    """The checks on the bill as it would be after the save, which no single field can make (BL15)."""
    problems = {**_supplier_problem(conn, bill), **_number_problem(conn, bill, bill_id)}
    if bill["due_date"] is None:
        problems["due_date"] = schemas.FIELD_MESSAGES["due_date"]
    elif bill["due_date"] < bill["bill_date"]:
        problems["due_date"] = schemas.DUE_BEFORE_BILL
    if bill["paid_on"] is not None and bill["paid_on"] > today:
        problems["paid_on"] = schemas.PAID_IN_FUTURE
    if problems:
        raise api.FieldError(problems)


@contextmanager
def _numbers_kept_unique(sent: Mapping[str, Any], bill_id: int | None = None) -> Generator[None]:
    """Gives the unique index's refusal the same message as the check (BL3).

    The write lock is the app's own, so only a change from outside it, such as a second
    copy of the app, could get past the check to the index. Postgres aborts the transaction
    when the index refuses, so this reads the bill afresh, once the save has rolled back.
    A refusal for any other reason stays a crash.
    """
    try:
        yield
    except IntegrityError as refusal:
        with db.reading() as conn:
            before = {} if bill_id is None else _get(conn, bill_id)._mapping
            taken = _number_taken(conn, {**before, **sent}, bill_id)
        if not taken:
            raise
        raise api.FieldError({"number": schemas.NUMBER_TAKEN}) from refusal


@router.get("")
def list_bills(organization_id: api.Id | None = None) -> list[schemas.BillRow]:
    """Every bill, or one supplier's, by due date. The table sorts, searches and filters them itself (BL11)."""
    query = _listed.order_by(bills.c.due_date, bills.c.id)
    if organization_id is not None:
        query = query.where(bills.c.organization_id == organization_id)
    with db.reading() as conn:
        rows = conn.execute(query).all()
    return [schemas.BillRow(**row._mapping) for row in rows]


def _due_when_none_is_sent(bill_date: date) -> date | None:
    """Thirty days after the bill date (BL4). None for a bill dated in the last days there are:
    no date comes after the year 9999, so that bill is asked for its due date."""
    try:
        return bill_date + timedelta(days=schemas.DUE_AFTER_DAYS)
    except OverflowError:
        return None


@router.post("", status_code=201)
def add_bill(body: schemas.BillCreate, user: CurrentUser, now: api.Now, today: api.Today) -> schemas.BillDetail:
    sent = body.model_dump()
    due = {} if "due_date" in sent else {"due_date": _due_when_none_is_sent(body.bill_date)}
    bill = {**due, **sent, "paid_on": None}
    with _numbers_kept_unique(bill), db.writing() as conn:
        _refuse_what_breaks_the_rules(conn, bill, None, today)
        new_id = conn.execute(
            insert(bills)
            .values(**bill, number_key=number_key(body.number), **who.added(user, now))
            .returning(bills.c.id)
        ).scalar_one()
        return _detail(_get(conn, new_id))


def _figure(some: Sequence[schemas.BillRow]) -> schemas.Figure:
    return schemas.Figure(total_cents=sum(bill.total_cents for bill in some), count=len(some))


def _spending(dated: Iterable[Row], months: Sequence[Month]) -> list[schemas.MonthSpending]:
    """Each month's bills by category, at their totals with tax, paid or not (BL23)."""
    by_month = {month.key: dict.fromkeys(CATEGORIES, 0) for month in months}
    for bill in dated:
        spent = by_month.get(month_key(bill.bill_date))
        # A bill dated in a month after this one isn't on the chart.
        if spent is not None:
            spent[bill.category] += bill.amount_cents + bill.tax_cents
    return [
        {"month": month.key, "label": month.label, "total_cents": sum(spent.values()), **spent}
        for month, spent in zip(months, by_month.values(), strict=True)
    ]


@router.get("/summary")
def summary(today: api.Today) -> schemas.Summary:
    """The dashboard's Money section, from two reads: the unpaid bills, and the 12 months' bills.

    The months are worked out here, not by the database, so SQLite and Postgres agree.
    """
    months = last_months(today)
    first_day = date.fromisoformat(f"{months[0].key}-01")
    with db.reading() as conn:
        unpaid = [
            schemas.BillRow(**row._mapping)
            for row in conn.execute(_listed.where(bills.c.paid_on.is_(None)).order_by(bills.c.due_date, bills.c.id))
        ]
        dated = conn.execute(
            select(bills.c.bill_date, bills.c.category, bills.c.amount_cents, bills.c.tax_cents).where(
                bills.c.bill_date >= first_day
            )
        ).all()

    # A bill due today isn't overdue yet, and is the first of the bills due (BL8).
    last_day = today + timedelta(days=DUE_SOON_DAYS)
    due = [bill for bill in unpaid if today <= bill.due_date <= last_day]
    return schemas.Summary(
        today=today,
        owed=_figure(unpaid),
        overdue=_figure([bill for bill in unpaid if bill.due_date < today]),
        due_soon=_figure(due),
        due=due,
        months=_spending(dated, months),
    )


@router.get("/{bill_id}")
def get_bill(bill_id: api.PathId) -> schemas.BillDetail:
    with db.reading() as conn:
        return _detail(_get(conn, bill_id))


def _save(conn: Connection, bill_id: int, altered: dict[str, Any], user: str, now: datetime) -> schemas.BillDetail:
    """Writes what a save alters. One that alters nothing writes nothing, so it isn't a change (U10)."""
    if altered:
        conn.execute(update(bills).where(bills.c.id == bill_id).values(**altered, **who.changed(user, now)))
    return _detail(_get(conn, bill_id))


@router.patch("/{bill_id}")
def edit_bill(
    bill_id: api.PathId, body: schemas.BillUpdate, user: CurrentUser, now: api.Now, today: api.Today
) -> schemas.BillDetail:
    """A paid_on that isn't in the future sets the date paid, which is how the Edit form changes it (BL9)."""
    sent = body.model_dump(exclude_unset=True)
    with _numbers_kept_unique(sent, bill_id), db.writing() as conn:
        before = _get(conn, bill_id)
        altered = who.alterations(sent, before)
        if altered:
            _refuse_what_breaks_the_rules(conn, {**before._mapping, **altered}, bill_id, today)
        if "number" in altered:
            altered["number_key"] = number_key(altered["number"])
        return _save(conn, bill_id, altered, user, now)


@router.delete("/{bill_id}", status_code=204)
def delete_bill(bill_id: api.PathId) -> None:
    """Any bill, paid or unpaid. Nothing hangs off a bill, and nothing holds one (BL16, BL17)."""
    with db.writing() as conn:
        _get(conn, bill_id)
        conn.execute(delete(bills).where(bills.c.id == bill_id))


def _set_date_paid(bill_id: int, paid_on: date | None, user: str, now: datetime) -> schemas.BillDetail:
    """Marking a bill what it already is alters nothing, so a paid bill keeps the date it was paid (BL10)."""
    with db.writing() as conn:
        was_paid = _get(conn, bill_id).paid_on is not None
        altered = {} if was_paid == (paid_on is not None) else {"paid_on": paid_on}
        return _save(conn, bill_id, altered, user, now)


@router.post("/{bill_id}/mark-paid")
def mark_paid(bill_id: api.PathId, user: CurrentUser, now: api.Now, today: api.Today) -> schemas.BillDetail:
    """Paid today, the backend's today (BL9)."""
    return _set_date_paid(bill_id, today, user, now)


@router.post("/{bill_id}/mark-unpaid")
def mark_unpaid(bill_id: api.PathId, user: CurrentUser, now: api.Now) -> schemas.BillDetail:
    return _set_date_paid(bill_id, None, user, now)
