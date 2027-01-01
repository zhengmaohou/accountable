"""What the opening balance posts to the books (J3, J5)."""

from collections.abc import Mapping
from dataclasses import replace
from datetime import datetime
from typing import Any

from sqlalchemy import Connection

from accountable import books

SETTINGS_ID = 1
LABEL = "Opening balance"


def opening(settings: Mapping[str, Any], user: str | None, now: datetime) -> books.Entry | None:
    """None without an opening balance. One below zero, for an overdrawn account, is the other way round (J4)."""
    cents, on = settings["opening_balance_cents"], settings["opening_balance_on"]
    if on is None:
        return None
    lines = (books.debit(books.CASH, abs(cents)), books.credit(books.OWNERS_EQUITY, abs(cents)))
    if cents < 0:
        lines = tuple(line.swapped() for line in lines)
    return books.Entry(
        kind=books.OPENING_BALANCE,
        record_id=SETTINGS_ID,
        event="set",
        entry_date=on,
        label=LABEL,
        lines=lines,
        created_by=user,
        created_at=now,
    )


def post_opening(conn: Connection, settings: Mapping[str, Any], user: str | None, now: datetime) -> None:
    entry = opening(settings, user, now)
    if entry is not None:
        books.post(conn, [entry])


def repost(
    conn: Connection, before: Mapping[str, Any], after: Mapping[str, Any], user: str | None, now: datetime
) -> None:
    """The entries for a save of the settings, from how they were and how they are now."""
    old, new = opening(before, user, now), opening(after, user, now)
    if old is None:
        post_opening(conn, after, user, now)
    elif new is None:
        books.reverse(conn, books.OPENING_BALANCE, SETTINGS_ID, "removed", user, now)
    elif old.holds != new.holds:
        books.reverse(conn, books.OPENING_BALANCE, SETTINGS_ID, "changed", user, now)
        books.post(conn, [replace(new, event="changed")])
