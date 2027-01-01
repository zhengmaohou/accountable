"""What an area gives Aged balances (J16 to J30): each invoice or bill open on a day, with its
organization, dates and what was owed, and the five parts money is split into by its days past due.

Each area that is owed money, or owes it, says so as an Aged, and main.py puts every area's on
the app. The Aged balances route reads them from there, so it never names those areas, as the
delete routes never name the areas that hold a record (holds.py).
"""

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import date
from typing import Annotated, Literal

from fastapi import Depends, Request
from sqlalchemy import Connection

Side = Literal["customers", "suppliers"]
"""Who the money is between: what customers owe the business, or what it owes suppliers."""

LateGroup = Literal["not_due", "1_30", "31_60", "61_90", "over_90"]

# Each part's last day past due, in order, and over 90 days after them. Not yet due includes money due that day (J24).
_LAST_DAYS: list[tuple[LateGroup, int]] = [("not_due", 0), ("1_30", 30), ("31_60", 60), ("61_90", 90)]
PARTS: list[LateGroup] = [part for part, _ in _LAST_DAYS] + ["over_90"]


def days_past_due(due_date: date, on: date) -> int:
    """How many days the day is after the due date, so money due the day before is 1, and due that day 0."""
    return max((on - due_date).days, 0)


def late_group(due_date: date, on: date) -> LateGroup:
    """Which of the five parts money owed on a day is in, by its due date (J24, V29)."""
    late = days_past_due(due_date, on)
    for part, last_day in _LAST_DAYS:
        if late <= last_day:
            return part
    return "over_90"


@dataclass(frozen=True)
class OpenItem:
    """One invoice or bill with money owed on it on a day."""

    id: int
    number: str
    """An invoice's number, or a bill's bill number."""
    organization_id: int
    organization: str
    issued_on: date
    """An invoice's issue date, or a bill's bill date."""
    due_date: date
    owed_cents: int


@dataclass(frozen=True)
class Aged:
    """One area's side of Aged balances."""

    side: Side
    open_on: Callable[[Connection, date], Sequence[OpenItem]]
    """The items with money owed on them at the end of the given day (J19 to J22)."""


def app_aged(request: Request) -> Sequence[Aged]:
    """Every area's aged items, which main.py puts on the app. Tests can stand in for them."""
    return request.app.state.aged


AppAged = Annotated[Sequence[Aged], Depends(app_aged)]
