"""The months that every area's charts by month show: the last 12, ending with this one, and
the ones the cash flow forecasts after it."""

from calendar import monthrange
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date

COUNT = 12
LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


@dataclass(frozen=True)
class Month:
    key: str
    """Such as "2026-10", which month_key() gives any day in it."""
    label: str
    """Such as "Oct"."""

    @property
    def first_day(self) -> date:
        return date.fromisoformat(f"{self.key}-01")

    @property
    def last_day(self) -> date:
        first = self.first_day
        return first.replace(day=monthrange(first.year, first.month)[1])


def month_key(day: date) -> str:
    return f"{day.year}-{day.month:02d}"


def _from_today(today: date, steps: Iterable[int]) -> list[Month]:
    """The month each number of steps from today's, back below zero and on above it, across the turn of a year."""
    index = today.year * 12 + today.month - 1
    months = []
    for step in steps:
        year, month = divmod(index + step, 12)
        months.append(Month(key=f"{year}-{month + 1:02d}", label=LABELS[month]))
    return months


def last_months(today: date, count: int = COUNT) -> list[Month]:
    """Oldest first, ending with today's month."""
    return _from_today(today, range(1 - count, 1))


def next_months(today: date, count: int = 3) -> list[Month]:
    """Soonest first, starting with the month after today's."""
    return _from_today(today, range(1, count + 1))
