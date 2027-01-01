"""The accounting replies (J9 to J12), and the messages and checks for their query parameters."""

import re
from datetime import date
from typing import Annotated, Literal

from fastapi import Query
from pydantic import AfterValidator, BaseModel

from accountable import books
from accountable.api import CentsSum, UtcTime
from accountable.users import Person

DATE_MESSAGE = "Choose a date, such as 2026-12-31"
MONTH_MESSAGE = "Choose a month, such as 2026-12"
ACCOUNT_MESSAGE = "Choose an account from the chart"
FIELD_MESSAGES = {"on": DATE_MESSAGE, "from": DATE_MESSAGE, "to": DATE_MESSAGE, "account": ACCOUNT_MESSAGE}
MONTHS_BACKWARDS = "Choose a last month that isn't before the first"
TOO_MANY_MONTHS = "Choose 120 months or fewer"

# There's no year 0.
_MONTH = re.compile(r"(?!0000)[0-9]{4}-(0[1-9]|1[0-2])")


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
