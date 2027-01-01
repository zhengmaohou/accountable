"""The accounting replies, for Aged balances (J16 to J30) and the books' reads (J9 to J12), and the
messages and checks for their query parameters."""

import re
from datetime import date
from typing import Annotated, Literal

from fastapi import Query
from pydantic import AfterValidator, BaseModel, BeforeValidator

from accountable import books
from accountable.aged import LateGroup
from accountable.api import CentsSum, UtcTime
from accountable.users import Person

DATE_MESSAGE = "Choose a date, such as 2026-12-31"
# For a value Aged balances' own check refuses.
DAY_MESSAGE = "Enter a date"
MONTH_MESSAGE = "Choose a month, such as 2026-12"
ACCOUNT_MESSAGE = "Choose an account from the chart"
FIELD_MESSAGES = {
    "on": DATE_MESSAGE,
    "from": DATE_MESSAGE,
    "to": DATE_MESSAGE,
    "account": ACCOUNT_MESSAGE,
    "side": "Choose customers or suppliers",
}
MONTHS_BACKWARDS = "Choose a last month that isn't before the first"
TOO_MANY_MONTHS = "Choose 120 months or fewer"

# Only a whole date, so a number isn't read as a moment in time.
DAY = re.compile(r"\d{4}-\d{2}-\d{2}")
# There's no year 0.
_MONTH = re.compile(r"(?!0000)[0-9]{4}-(0[1-9]|1[0-2])")


def _day(value: str | None) -> date | None:
    if value is None:
        return None
    if not DAY.fullmatch(value):
        raise ValueError(DAY_MESSAGE)
    try:
        return date.fromisoformat(value)
    except ValueError as error:
        raise ValueError(DAY_MESSAGE) from error


DayQuery = Annotated[date | None, Query(), BeforeValidator(_day)]
"""Such as 2026-11-30, read as a date. Left out, it's today."""


def _month(value: str | None) -> str | None:
    if value is not None and not _MONTH.fullmatch(value):
        raise ValueError(MONTH_MESSAGE)
    return value


def _account(value: str | None) -> str | None:
    if value is not None and value not in books.ACCOUNT_KEYS:
        raise ValueError(ACCOUNT_MESSAGE)
    return value


# Such as 2026-12.
MonthQuery = Annotated[str | None, AfterValidator(_month)]
AccountQuery = Annotated[str | None, Query(), AfterValidator(_account)]
FirstMonth = Annotated[MonthQuery, Query(alias="from")]
FirstDay = Annotated[date | None, Query(alias="from")]


class Balance(BaseModel):
    account: str
    name: str
    kind: str
    balance_cents: CentsSum
    """Above zero on the account's own side, and below zero on the other, such as an overdrawn Cash."""


class Balances(BaseModel):
    on: date
    accounts: list[Balance]
    """Every account, in the chart's order."""


class AccountMonth(BaseModel):
    account: str
    debit_cents: CentsSum
    credit_cents: CentsSum
    balance_cents: CentsSum
    """At the month's end."""


class Month(BaseModel):
    month: str
    """Such as "2026-12"."""
    accounts: list[AccountMonth]


class Months(BaseModel):
    months: list[Month]
    """Oldest first."""


class EntryLine(BaseModel):
    account: str
    debit_cents: int
    credit_cents: int


class Record(BaseModel):
    """What the entry's figure comes from, to link to: a payment's is its invoice, and a bill's
    payment's is its bill. The settings have no id."""

    type: Literal["invoice", "bill", "settings"]
    id: int | None


class Entry(BaseModel):
    id: int
    entry_date: date
    kind: str
    event: str
    label: str
    lines: list[EntryLine]
    reverses_id: int | None
    reversed_by_id: int | None
    record: Record
    created_by: Person | None
    created_at: UtcTime


class Entries(BaseModel):
    entries: list[Entry]
    """In date order, then the order posted."""


class Item(BaseModel):
    """One open invoice or bill, as its organization's row lists it (J28)."""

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
    """Whoever has the oldest money outstanding first (J26)."""
    parts: dict[LateGroup, CentsSum]
    """The totals row, part by part."""
    total: CentsSum
