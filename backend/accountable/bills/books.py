"""What bills and their payments post to the books (J3, J5)."""

from collections.abc import Mapping
from dataclasses import replace
from datetime import date, datetime
from typing import Any

from sqlalchemy import Connection

from accountable import books

# A bill as the app reads it, with its supplier's name as supplier_name.
Bill = Mapping[str, Any]


def _entry(
    bill: Bill, kind: str, event: str, on: date, lines: tuple[books.Line, ...], user: str | None, now: datetime
) -> books.Entry:
    return books.Entry(
        kind=kind,
        record_id=bill["id"],
        event=event,
        entry_date=on,
        label=f"Bill {bill['bill_number']}, {bill['supplier_name']}",
        lines=lines,
        created_by=user,
        created_at=now,
    )


def _total(bill: Bill) -> int:
    # Tax is part of the expense, since Accountable doesn't claim it back.
    return bill["amount_cents"] + bill["tax_cents"]


def added(bill: Bill, user: str | None, now: datetime) -> books.Entry:
    lines = (
        books.debit(books.expense_account(bill["category"]), _total(bill)),
        books.credit(books.PAYABLE, _total(bill)),
    )
    return _entry(bill, books.BILL, "added", bill["bill_date"], lines, user, now)


def paid(bill: Bill, user: str | None, now: datetime) -> books.Entry | None:
    """None for an unpaid bill."""
    if bill["paid_on"] is None:
        return None
    lines = (books.debit(books.PAYABLE, _total(bill)), books.credit(books.CASH, _total(bill)))
    return _entry(bill, books.BILL_PAYMENT, "paid", bill["paid_on"], lines, user, now)


def post_new(conn: Connection, bill: Bill, user: str | None, now: datetime) -> None:
    entries = [added(bill, user, now), paid(bill, user, now)]
    books.post(conn, [entry for entry in entries if entry is not None])


def _replace(conn: Connection, before: books.Entry, after: books.Entry) -> None:
    """Cancels the old entry and posts the new one, if what an entry holds has changed (J5)."""
    if before.holds == after.holds:
        return
    books.reverse(conn, before.kind, before.record_id, "changed", after.created_by, after.created_at)
    books.post(conn, [replace(after, event="changed")])


def repost(conn: Connection, before: Bill, after: Bill, user: str | None, now: datetime) -> None:
    """The entries for a save, from the bill as it was and as it is now."""
    _replace(conn, added(before, user, now), added(after, user, now))
    paid_before, paid_after = paid(before, user, now), paid(after, user, now)
    if paid_before is not None and paid_after is not None:
        _replace(conn, paid_before, paid_after)
    elif paid_after is not None:
        books.post(conn, [paid_after])
    elif paid_before is not None:
        books.reverse(conn, books.BILL_PAYMENT, before["id"], "unpaid", user, now)


def reverse_all(conn: Connection, bill_id: int, user: str | None, now: datetime) -> None:
    """For a bill being deleted: its entry, and its payment's if it's paid."""
    books.reverse(conn, books.BILL, bill_id, "deleted", user, now)
    books.reverse(conn, books.BILL_PAYMENT, bill_id, "deleted", user, now)
