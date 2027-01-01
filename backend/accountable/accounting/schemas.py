"""Accounting's query values, replies and messages."""

import re
from datetime import date
from typing import Annotated

from fastapi import Query
from pydantic import BaseModel, BeforeValidator

from accountable.aged import LateGroup
from accountable.api import CentsSum

DATE_MESSAGE = "Enter a date"
# Only a whole date, so a number isn't read as a moment in time.
DAY = re.compile(r"\d{4}-\d{2}-\d{2}")

FIELD_MESSAGES = {"side": "Choose customers or suppliers", "on": DATE_MESSAGE}


def _day(value: str | None) -> date | None:
    if value is None:
        return None
    if not DAY.fullmatch(value):
        raise ValueError(DATE_MESSAGE)
    try:
        return date.fromisoformat(value)
    except ValueError as error:
        raise ValueError(DATE_MESSAGE) from error


DayQuery = Annotated[date | None, Query(), BeforeValidator(_day)]
"""Such as 2026-11-30, read as a date. Left out, it's today."""


class Item(BaseModel):
    """One open invoice or bill, as its organization's row lists it (J13)."""

    id: int
    number: str
    issued_on: date
    due_date: date
    days_past_due: int
    part: LateGroup
    owed_cents: int


class Organization(BaseModel):
    id: int
    name: str
    parts: dict[LateGroup, CentsSum]
    total: CentsSum
    items: list[Item]
    """Earliest due first."""


class AgedBalances(BaseModel):
    on: date
    """The day the balances are as of."""
    organizations: list[Organization]
    """Whoever has the oldest money outstanding first (J11)."""
    parts: dict[LateGroup, CentsSum]
    """The totals row, part by part."""
    total: CentsSum
