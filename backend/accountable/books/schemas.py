"""The books' replies (J12) and the messages for the fields of its reads."""

import re
from datetime import date
from typing import Annotated

from fastapi import Query
from pydantic import AfterValidator, BaseModel

from accountable.api import CentsSum, PageOffset, UtcTime
from accountable.books import accounts
from accountable.users import Person

DATE_MESSAGE = "Enter a date, such as 2026-12-31"
MONTH_MESSAGE = "Choose a month, such as 2026-12"
RANGE_MESSAGE = "The first month can't be after the last"
TOO_MANY_MONTHS = "Choose up to 60 months"
ACCOUNT_MESSAGE = "Choose one of the books' accounts"
LIMIT_MESSAGE = "Choose a number from 1 to 500"

FIELD_MESSAGES = {
    "on": DATE_MESSAGE,
    "from": DATE_MESSAGE,
    "to": DATE_MESSAGE,
    "account": ACCOUNT_MESSAGE,
    "limit": LIMIT_MESSAGE,
}

MAX_MONTHS = 60
FIRST_MONTH = "1000-01"
DEFAULT_LIMIT = 100

_MONTH = re.compile(r"[1-9][0-9]{3}-(0[1-9]|1[0-2])")


def _month(value: str) -> str:
    if not _MONTH.fullmatch(value):
        raise ValueError(MONTH_MESSAGE)
    return value


def _accounts(values: list[str] | None) -> list[str] | None:
    """Checked as one list, so a bad one is reported beside "account" and not "account.0"."""
    if values is not None and any(value not in accounts.BY_KEY for value in values):
        raise ValueError(ACCOUNT_MESSAGE)
    return values


MonthQuery = Annotated[str, Query(), AfterValidator(_month)]
AccountsQuery = Annotated[list[str] | None, Query(), AfterValidator(_accounts)]
Limit = Annotated[int, Query(ge=1, le=500)]
Offset = PageOffset


class Balance(BaseModel):
    key: str
    name: str
    type: str
    balance_cents: CentsSum


class Balances(BaseModel):
    on: date
    accounts: list[Balance]


class MonthAccount(BaseModel):
    key: str
    debit_cents: CentsSum
    credit_cents: CentsSum
    balance_cents: CentsSum
    """At the month's end."""


class Month(BaseModel):
    month: str
    """Such as "2026-12"."""
    label: str
    year: int
    accounts: list[MonthAccount]


class Months(BaseModel):
    months: list[Month]


class Line(BaseModel):
    account: str
    debit_cents: int
    credit_cents: int


class Stop(BaseModel):
    """The balance sheet on one day (Z17)."""

    on: date
    cash_cents: CentsSum
    receivable_cents: CentsSum
    payable_cents: CentsSum
    tax_payable_cents: CentsSum
    owners_equity_cents: CentsSum
    profit_cents: CentsSum
    owned_cents: CentsSum
    owed_cents: CentsSum
    difference_cents: CentsSum
    """What's owned less the other side, so 0 when they balance."""


class BalanceSheet(BaseModel):
    stops: list[Stop]
    """Oldest first: the 11 month ends before this month, then today."""


class Entry(BaseModel):
    id: int
    entry_date: date
    kind: str
    source_id: int
    event: str
    link: str
    name: str
    """The record's name, such as "INV-0042" (Z15)."""
    reverses_id: int | None
    reversed_by_id: int | None
    created_by: Person | None
    created_at: UtcTime
    lines: list[Line]


class Entries(BaseModel):
    total: int
    entries: list[Entry]
