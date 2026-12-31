"""Works out the cash flow from what was read (CF3 to CF12): the money by month, when each
open invoice, unpaid bill, open deal and draft is expected, and the balances.

It has no database and no clock. Today is an argument, so tests can choose it.
"""

from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from typing import Any

from accountable.cash_flow import schemas
from accountable.company import tax
from accountable.crm.rules import expected_revenue
from accountable.months import Month, last_months, month_key, next_months


@dataclass(frozen=True)
class Moved:
    """The money that moved in one month, one way."""

    cents: int
    since_cents: int
    """The part of it on or after the opening balance's date, which is all that counts in the balance (CF5)."""


@dataclass(frozen=True)
class Invoice:
    """Any invoice that isn't void: a draft, one with a balance, or a paid one, which says how late its customer pays."""

    id: int
    number: str | None
    status: str
    deal_name: str
    organization_id: int | None
    organization: str | None
    due_on: date | None
    total_cents: int | None
    paid_cents: int
    last_paid_on: date | None


@dataclass(frozen=True)
class Bill:
    id: int
    number: str
    organization: str
    due_on: date
    cents: int


@dataclass(frozen=True)
class Deal:
    id: int
    name: str
    organization: str | None
    close_date: date
    value: int
    probability: int


@dataclass(frozen=True)
class Records:
    """Everything the cash flow is worked out from."""

    opening_balance_cents: int | None
    opening_balance_on: date | None
    payment_terms_days: int
    tax_rate: int
    money_in: Mapping[date, Moved]
    """By each month's first day, however long ago."""
    money_out: Mapping[date, Moved]
    invoices: Sequence[Invoice]
    draft_lines: Mapping[int, Sequence[tax.Line]]
    """By the draft's id."""
    bills: Sequence[Bill]
    """The unpaid ones."""
    deals: Sequence[Deal]
    """The open ones with no invoice to speak for them (CF12)."""


def average_days(total: int, count: int) -> int:
    """To the nearest whole day, with halves going to the later one, either side of zero (CF8)."""
    return (2 * total + count) // (2 * count)


def expected_on(day: date, days_after: int, today: date) -> date:
    """That many days after the day, and never before tomorrow (CF7).

    Worked out in day numbers and stopped at the last date there is, because a deal can close in the year 9999.
    """
    number = max(day.toordinal() + days_after, today.toordinal() + 1)
    return date.fromordinal(min(number, date.max.toordinal()))


class _DaysLate:
    """How late each customer pays, from the invoices they've paid (CF8)."""

    def __init__(self, invoices: Iterable[Invoice]) -> None:
        by_customer: dict[int | None, list[int]] = defaultdict(list)
        for invoice in invoices:
            if invoice.status == "paid" and invoice.due_on is not None and invoice.last_paid_on is not None:
                by_customer[invoice.organization_id].append((invoice.last_paid_on - invoice.due_on).days)
        everyone = [days for customer in by_customer.values() for days in customer]
        self._everyone = average_days(sum(everyone), len(everyone)) if everyone else 0
        self._customers = {
            customer: average_days(sum(days), len(days))
            for customer, days in by_customer.items()
            if customer is not None
        }

    def of(self, organization_id: int | None) -> int:
        """A customer with no history, or an invoice with no customer, takes everyone's average."""
        if organization_id is None:
            return self._everyone
        return self._customers.get(organization_id, self._everyone)


def _expected_invoices(records: Records, days_late: _DaysLate, today: date) -> list[schemas.ExpectedInvoice]:
    expected = []
    for invoice in records.invoices:
        if invoice.status != "issued" or invoice.number is None or invoice.due_on is None:
            continue
        balance = (invoice.total_cents or 0) - invoice.paid_cents
        if balance > 0:
            expected.append(
                schemas.ExpectedInvoice(
                    id=invoice.id,
                    number=invoice.number,
                    organization=invoice.organization,
                    due_on=invoice.due_on,
                    expected_on=expected_on(invoice.due_on, days_late.of(invoice.organization_id), today),
                    cents=balance,
                )
            )
    return sorted(expected, key=lambda item: (item.expected_on, item.due_on, item.id))


def _expected_bills(records: Records, today: date) -> list[schemas.ExpectedBill]:
    expected = [
        schemas.ExpectedBill(
            id=bill.id,
            number=bill.number,
            organization=bill.organization,
            due_on=bill.due_on,
            expected_on=expected_on(bill.due_on, 0, today),
            cents=bill.cents,
        )
        for bill in records.bills
    ]
    return sorted(expected, key=lambda item: (item.expected_on, item.due_on, item.id))


def _likely_deals(records: Records, today: date) -> list[schemas.LikelyDeal]:
    """A deal at 0%, or worth nothing, adds nothing and isn't listed (CF12)."""
    likely = [
        schemas.LikelyDeal(
            id=deal.id,
            name=deal.name,
            organization=deal.organization,
            close_date=deal.close_date,
            expected_on=expected_on(deal.close_date, records.payment_terms_days, today),
            value=deal.value,
            probability=deal.probability,
            cents=expected_revenue(deal.value, deal.probability) * 100,
        )
        for deal in records.deals
    ]
    return sorted((item for item in likely if item.cents), key=lambda item: (item.close_date, item.id))


def _likely_drafts(records: Records, days_late: _DaysLate, today: date) -> list[schemas.LikelyDraft]:
    """Each as if it were issued today (CF10)."""
    return [
        schemas.LikelyDraft(
            id=invoice.id,
            name=invoice.deal_name,
            organization=invoice.organization,
            expected_on=expected_on(today, records.payment_terms_days + days_late.of(invoice.organization_id), today),
            cents=tax.totals(records.draft_lines.get(invoice.id, ()), records.tax_rate).total_cents,
        )
        for invoice in sorted(records.invoices, key=lambda invoice: invoice.id)
        if invoice.status == "draft"
    ]


def _within[Item: schemas.ExpectedItem](month: Month, items: Iterable[Item]) -> list[Item]:
    return [item for item in items if month_key(item.expected_on) == month.key]


def _total(items: Iterable[schemas.ExpectedItem]) -> int:
    return sum(item.cents for item in items)


def _expected_in(months: Iterable[Month], records: Records, today: date) -> list[schemas.Expected]:
    """What's expected in each of these months. Anything expected after them is on none of them (CF7)."""
    days_late = _DaysLate(records.invoices)
    invoices = _expected_invoices(records, days_late, today)
    bills = _expected_bills(records, today)
    # On one day, the deals come first, by close date: a draft has no date of its own to put it among them.
    likely = [*_likely_deals(records, today), *_likely_drafts(records, days_late, today)]
    likely.sort(key=lambda item: item.expected_on)
    return [
        schemas.Expected(invoices=_within(month, invoices), bills=_within(month, bills), likely=_within(month, likely))
        for month in months
    ]


def _balance_at_the_end_of(day: date, records: Records) -> int | None:
    """What has happened by then, from the opening balance on, with nothing expected in it (CF5)."""
    opening, opened_on = records.opening_balance_cents, records.opening_balance_on
    if opening is None or opened_on is None or day < opened_on:
        return None

    def since_opening(money: Mapping[date, Moved]) -> int:
        return sum(moved.since_cents for first_day, moved in money.items() if first_day <= day)

    return opening + since_opening(records.money_in) - since_opening(records.money_out)


def _what_moved(month: Month, records: Records) -> dict[str, Any]:
    """The start of a month's row: its name, and the money that has come in and gone out."""
    nothing = Moved(cents=0, since_cents=0)
    return {
        "key": month.key,
        "label": month.label,
        "in_cents": records.money_in.get(month.first_day, nothing).cents,
        "out_cents": records.money_out.get(month.first_day, nothing).cents,
    }


def _finished_months(records: Records, today: date) -> list[schemas.Month]:
    return [
        schemas.Month(**_what_moved(month, records), balance_cents=_balance_at_the_end_of(month.last_day, records))
        for month in last_months(today)[:-1]
    ]


def _months_ahead(records: Records, today: date) -> list[schemas.Month]:
    """This month and the three after it, each balance running on from the one before (CF9, CF11)."""
    months = [*last_months(today, 1), *next_months(today)]
    balance = _balance_at_the_end_of(today, records)
    likely_balance = balance
    rows = []
    for month, expected in zip(months, _expected_in(months, records, today), strict=True):
        # The sums of the very items listed, so what a dialog lists always comes to what the chart shows (CF16).
        money_in, money_out, likely = _total(expected.invoices), _total(expected.bills), _total(expected.likely)
        if balance is not None and likely_balance is not None:
            balance += money_in - money_out
            likely_balance += money_in - money_out + likely
        rows.append(
            schemas.Month(
                **_what_moved(month, records),
                expected_in_cents=money_in,
                expected_out_cents=money_out,
                likely_cents=likely,
                balance_cents=balance,
                likely_balance_cents=likely_balance,
                expected=expected,
            )
        )
    return rows


def cash_flow(records: Records, today: date) -> schemas.CashFlow:
    return schemas.CashFlow(
        today=today,
        balance_cents=_balance_at_the_end_of(today, records),
        months=[*_finished_months(records, today), *_months_ahead(records, today)],
    )
