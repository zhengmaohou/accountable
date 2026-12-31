"""The cash flow's figures from what was read, with today chosen by hand and no database (CF5 to CF12)."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

import pytest
from accountable.cash_flow import forecast, schemas
from accountable.cash_flow.forecast import Bill, Deal, Invoice, Moved, Records

TODAY = date(2026, 10, 31)
MID_MONTH = date(2026, 10, 15)


def days(count: int) -> timedelta:
    return timedelta(days=count)


def invoice(due_on: date | None = TODAY, *, id: int = 1, paid_cents: int = 0, **values: Any) -> Invoice:
    """Issued for $100.00 to organization 1, unless told otherwise."""
    row: dict[str, Any] = {
        "number": f"INV-{id:04d}",
        "status": "issued",
        "deal_name": "Annual support",
        "organization_id": 1,
        "organization": "Harbor & Pine",
        "total_cents": 10000,
        "last_paid_on": None,
        **values,
    }
    return Invoice(id=id, due_on=due_on, paid_cents=paid_cents, **row)


def paid(days_late: int, *, id: int = 90, **values: Any) -> Invoice:
    """A paid invoice whose last payment came this many days after its due date."""
    due_on = date(2026, 6, 15)
    return invoice(due_on, id=id, status="paid", paid_cents=10000, last_paid_on=due_on + days(days_late), **values)


def draft(*, id: int = 50, **values: Any) -> Invoice:
    return invoice(None, id=id, number=None, status="draft", total_cents=None, **values)


def bill(due_on: date, *, id: int = 1, cents: int = 5000) -> Bill:
    return Bill(id=id, number=f"RENT-{id}", organization="Orchard Row Properties", due_on=due_on, cents=cents)


def deal(close_date: date, *, id: int = 7, value: int = 20000, probability: int = 40) -> Deal:
    return Deal(
        id=id,
        name="Press line",
        organization="Redwood Print",
        close_date=close_date,
        value=value,
        probability=probability,
    )


@dataclass(frozen=True)
class Line:
    quantity: int
    unit_price_cents: int


def records(**values: Any) -> Records:
    """Nothing at all, with no opening balance, but for what a test gives."""
    row: dict[str, Any] = {
        "opening_balance_cents": None,
        "opening_balance_on": None,
        "payment_terms_days": 30,
        "tax_rate": 8875,
        "money_in": {},
        "money_out": {},
        "invoices": [],
        "draft_lines": {},
        "bills": [],
        "deals": [],
        **values,
    }
    return Records(**row)


def flow(today: date = TODAY, **values: Any) -> schemas.CashFlow:
    return forecast.cash_flow(records(**values), today)


def expected_dates(reply: schemas.CashFlow, group: str) -> dict[int, date]:
    """When each item of a group is expected, by its id, whichever month it's listed in."""
    return {
        item.id: item.expected_on
        for month in reply.months
        if month.expected is not None
        for item in getattr(month.expected, group)
    }


def behind(month: schemas.Month) -> schemas.Expected:
    """What's behind a month from the current one on."""
    assert month.expected is not None
    return month.expected


def figures(reply: schemas.CashFlow, name: str) -> dict[str, int | None]:
    """One of the months' figures, by month, for the months where it isn't zero."""
    return {month.key: getattr(month, name) for month in reply.months if getattr(month, name) != 0}


# Expected dates (CF7)


@pytest.mark.parametrize(
    "due_on, expected_on",
    [
        (date(2026, 11, 20), date(2026, 11, 20)),
        (date(2026, 11, 1), date(2026, 11, 1)),
        (TODAY, date(2026, 11, 1)),
        (date(2026, 10, 30), date(2026, 11, 1)),
        (date(2025, 3, 1), date(2026, 11, 1)),
    ],
    ids=["not yet due", "due tomorrow", "due today", "a day overdue", "long overdue"],
)
def test_an_invoice_and_a_bill_are_expected_when_due_and_never_before_tomorrow(due_on, expected_on):
    reply = flow(invoices=[invoice(due_on)], bills=[bill(due_on)])
    assert expected_dates(reply, "invoices") == {1: expected_on}
    assert expected_dates(reply, "bills") == {1: expected_on}


def test_an_invoice_counts_its_balance_and_a_bill_its_total():
    reply = flow(
        invoices=[invoice(date(2026, 11, 20)), invoice(date(2026, 11, 20), id=2, paid_cents=2599)],
        bills=[bill(date(2026, 12, 11), cents=385000)],
    )
    assert figures(reply, "expected_in_cents") == {"2026-11": 10000 + 7401}
    assert figures(reply, "expected_out_cents") == {"2026-12": 385000}


def test_an_invoice_with_nothing_owed_isnt_expected():
    reply = flow(invoices=[paid(0), invoice(total_cents=0, id=2)])
    assert expected_dates(reply, "invoices") == {}


# Days late (CF8)


def test_a_customers_open_invoices_are_expected_as_late_as_their_paid_ones_were():
    late, early = {"organization_id": 1}, {"organization_id": 2}
    reply = flow(
        invoices=[
            paid(14, id=90, **late),
            paid(20, id=91, **late),
            paid(-10, id=92, **early),
            invoice(date(2026, 11, 20), id=1, **late),
            invoice(date(2026, 11, 20), id=2, **early),
        ]
    )
    assert expected_dates(reply, "invoices") == {1: date(2026, 12, 7), 2: date(2026, 11, 10)}


def test_an_early_payer_is_still_never_expected_before_tomorrow():
    reply = flow(invoices=[paid(-10), invoice(date(2026, 11, 5))])
    assert expected_dates(reply, "invoices") == {1: date(2026, 11, 1)}


def test_a_customer_with_no_paid_invoice_and_an_invoice_with_no_customer_take_everyones_average():
    """The average is over every paid invoice, not over the customers' averages: 0, 0 and 30 give 10."""
    reply = flow(
        invoices=[
            paid(0, id=90, organization_id=1),
            paid(0, id=91, organization_id=1),
            paid(30, id=92, organization_id=2),
            invoice(date(2026, 11, 10), id=1, organization_id=3),
            invoice(date(2026, 11, 10), id=2, organization_id=None, organization=None),
        ]
    )
    assert expected_dates(reply, "invoices") == {1: date(2026, 11, 20), 2: date(2026, 11, 20)}


def test_a_paid_invoice_with_no_customer_counts_in_everyones_average_alone():
    reply = flow(
        invoices=[
            paid(9, id=90, organization_id=None, organization=None),
            paid(3, id=91, organization_id=1),
            invoice(date(2026, 11, 10), id=1, organization_id=1),
            invoice(date(2026, 11, 10), id=2, organization_id=None, organization=None),
        ]
    )
    assert expected_dates(reply, "invoices") == {1: date(2026, 11, 13), 2: date(2026, 11, 16)}


def test_a_part_paid_invoice_says_nothing_yet_of_how_late_its_customer_pays():
    part_paid = invoice(date(2026, 6, 1), id=1, paid_cents=5000, last_paid_on=date(2026, 9, 1))
    reply = flow(invoices=[part_paid, invoice(date(2026, 11, 10), id=2)])
    assert expected_dates(reply, "invoices")[2] == date(2026, 11, 10)


def test_with_no_history_anywhere_an_invoice_is_expected_on_its_due_date():
    assert expected_dates(flow(invoices=[invoice(date(2026, 11, 10))]), "invoices") == {1: date(2026, 11, 10)}


@pytest.mark.parametrize(
    "total, count, average",
    [(3, 2, 2), (1, 2, 1), (-1, 2, 0), (-3, 2, -1), (4, 3, 1), (5, 3, 2), (-4, 3, -1), (-5, 3, -2), (0, 4, 0)],
)
def test_an_average_is_the_nearest_day_with_halves_going_to_the_later_one(total, count, average):
    assert forecast.average_days(total, count) == average


# The edges of the calendar (CF3, CF7)


@pytest.mark.parametrize(
    "today, tomorrow",
    [
        (date(2026, 10, 1), date(2026, 10, 2)),
        (date(2026, 10, 31), date(2026, 11, 1)),
        (date(2026, 12, 31), date(2027, 1, 1)),
        (date(2027, 2, 28), date(2027, 3, 1)),
        (date(2028, 2, 28), date(2028, 2, 29)),
        (date(2028, 2, 29), date(2028, 3, 1)),
    ],
)
def test_what_is_overdue_falls_in_tomorrows_month(today, tomorrow):
    reply = flow(today, invoices=[invoice(today - days(60))], bills=[bill(today - days(60))])
    assert expected_dates(reply, "invoices") == {1: tomorrow}
    assert expected_dates(reply, "bills") == {1: tomorrow}
    assert figures(reply, "expected_in_cents") == {f"{tomorrow:%Y-%m}": 10000}


def test_the_last_day_of_the_third_month_counts_and_the_day_after_doesnt():
    last_day = date(2027, 1, 31)
    reply = flow(
        invoices=[invoice(last_day, id=1), invoice(last_day + days(1), id=2)],
        bills=[bill(last_day, id=1), bill(last_day + days(1), id=2)],
        deals=[deal(last_day - days(30), id=1), deal(last_day - days(29), id=2)],
    )
    assert [set(expected_dates(reply, group)) for group in ("invoices", "bills", "likely")] == [{1}, {1}, {1}]
    assert figures(reply, "expected_in_cents") == {"2027-01": 10000}


def test_a_date_past_the_last_there_is_doesnt_stop_the_forecast():
    reply = flow(
        invoices=[paid(400), invoice(date.max)],
        bills=[bill(date.max)],
        deals=[deal(date.max)],
    )
    assert [figures(reply, name) for name in ("expected_in_cents", "expected_out_cents", "likely_cents")] == [{}] * 3
    assert forecast.expected_on(date.max, 30, TODAY) == date.max


def test_the_months_are_the_last_12_and_the_next_3_and_only_the_last_four_list_whats_expected():
    reply = flow(MID_MONTH)
    assert [month.key for month in reply.months] == (
        ["2025-11", "2025-12"] + [f"2026-{number:02d}" for number in range(1, 13)] + ["2027-01"]
    )
    assert [month.label for month in reply.months][-4:] == ["Oct", "Nov", "Dec", "Jan"]
    assert [month.expected is not None for month in reply.months] == [False] * 11 + [True] * 4
    assert reply.today == MID_MONTH


# Balances (CF5, CF6, CF9)


def moved(**by_month: Sequence[int]) -> dict[date, Moved]:
    """Each month's money, such as oct_2026=[all, since the balance date]."""
    names = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
    return {
        date(int(key[4:]), names.index(key[:3]) + 1, 1): Moved(cents=cents, since_cents=since)
        for key, (cents, since) in by_month.items()
    }


def test_the_balance_starts_from_the_opening_one_and_runs_through_the_forecast():
    reply = flow(
        opening_balance_cents=100000,
        opening_balance_on=date(2025, 11, 1),
        money_in=moved(nov_2025=[5000, 5000], sep_2026=[700, 700], oct_2026=[20, 20]),
        money_out=moved(nov_2025=[2000, 2000], oct_2026=[3, 3]),
        invoices=[invoice(date(2026, 11, 20)), invoice(date(2027, 1, 5), id=2)],
        bills=[bill(date(2026, 12, 11))],
    )
    balances = [month.balance_cents for month in reply.months]
    assert balances == [103000] * 10 + [103700, 103717, 113717, 108717, 118717]
    assert reply.balance_cents == 103717
    assert (reply.months[0].in_cents, reply.months[0].out_cents) == (5000, 2000)


def test_the_current_month_ends_at_todays_balance_and_what_is_still_expected_in_it():
    reply = flow(
        MID_MONTH,
        opening_balance_cents=100000,
        opening_balance_on=date(2025, 1, 1),
        money_in=moved(oct_2026=[20, 20]),
        invoices=[invoice(date(2026, 10, 20))],
        bills=[bill(date(2026, 10, 20))],
    )
    this_month = reply.months[11]
    assert reply.balance_cents == 100020
    assert (this_month.in_cents, this_month.expected_in_cents, this_month.expected_out_cents) == (20, 10000, 5000)
    assert this_month.balance_cents == 105020


def test_money_from_long_before_the_12_months_is_in_the_balance():
    reply = flow(
        opening_balance_cents=0,
        opening_balance_on=date(2020, 5, 1),
        money_in=moved(jun_2020=[800, 800]),
        money_out=moved(jul_2021=[50, 50]),
    )
    assert [month.balance_cents for month in reply.months] == [750] * 15


def test_money_from_before_the_balance_date_stays_in_its_bar_and_out_of_the_balance():
    """Opening in the middle of a month: that month has a balance, and the ones that ended before it have none."""
    reply = flow(
        opening_balance_cents=1000,
        opening_balance_on=date(2026, 8, 10),
        money_in=moved(jul_2026=[400, 0], aug_2026=[90, 30]),
        money_out=moved(aug_2026=[7, 2]),
    )
    assert figures(reply, "in_cents") == {"2026-07": 400, "2026-08": 90}
    assert figures(reply, "out_cents") == {"2026-08": 7}
    assert [month.balance_cents for month in reply.months] == [None] * 9 + [1028] * 6


@pytest.mark.parametrize(
    "opened_on, first_with_a_balance",
    [(date(2026, 8, 1), "2026-08"), (date(2026, 8, 31), "2026-08"), (date(2026, 9, 1), "2026-09")],
)
def test_a_month_that_ended_before_the_balance_date_has_none(opened_on, first_with_a_balance):
    reply = flow(opening_balance_cents=1000, opening_balance_on=opened_on)
    assert next(month.key for month in reply.months if month.balance_cents is not None) == first_with_a_balance


def test_a_balance_opened_today_shows_from_this_month():
    reply = flow(opening_balance_cents=1000, opening_balance_on=TODAY, money_in=moved(oct_2026=[70, 5]))
    assert [month.balance_cents for month in reply.months] == [None] * 11 + [1005] * 4
    assert reply.balance_cents == 1005


def test_a_balance_can_open_and_fall_below_zero():
    reply = flow(opening_balance_cents=-500, opening_balance_on=TODAY, bills=[bill(date(2026, 11, 3))])
    assert (reply.balance_cents, reply.months[-1].balance_cents) == (-500, -5500)


def test_an_opening_balance_of_nothing_is_still_a_balance():
    reply = flow(opening_balance_cents=0, opening_balance_on=date(2025, 1, 1))
    assert reply.balance_cents == 0
    assert [month.balance_cents for month in reply.months] == [0] * 15


def test_with_no_opening_balance_there_are_no_balances_and_the_rest_still_shows():
    reply = flow(
        money_in=moved(oct_2026=[70, 0]),
        invoices=[invoice(date(2026, 11, 20))],
        deals=[deal(date(2026, 11, 1))],
    )
    assert reply.balance_cents is None
    assert {month.balance_cents for month in reply.months} == {None}
    assert {month.likely_balance_cents for month in reply.months} == {None}
    assert figures(reply, "in_cents") == {"2026-10": 70}
    assert figures(reply, "expected_in_cents") == {"2026-11": 10000}
    assert figures(reply, "likely_cents") == {"2026-12": 800000}


# Likely deals and drafts (CF10 to CF12)


@pytest.mark.parametrize("terms, expected_on", [(0, date(2026, 11, 15)), (30, date(2026, 12, 15))])
def test_a_deal_is_expected_on_its_close_date_plus_the_payment_terms(terms, expected_on):
    reply = flow(payment_terms_days=terms, deals=[deal(date(2026, 11, 15))])
    assert expected_dates(reply, "likely") == {7: expected_on}


def test_a_late_deals_money_is_expected_tomorrow_at_the_earliest():
    assert expected_dates(flow(deals=[deal(date(2026, 8, 1))]), "likely") == {7: date(2026, 11, 1)}


def test_how_late_customers_pay_doesnt_move_a_deal():
    reply = flow(invoices=[paid(20)], deals=[deal(date(2026, 11, 1))])
    assert expected_dates(reply, "likely") == {7: date(2026, 12, 1)}


def test_a_deal_counts_its_value_times_its_probability_to_the_dollar_with_no_tax():
    """$1,010 at 5% is $50.50, which rounds up, as its expected revenue does."""
    reply = flow(deals=[deal(date(2026, 11, 1), value=1010, probability=5)])
    [item] = behind(reply.months[13]).likely
    assert item.kind == "deal"
    assert (item.cents, item.value, item.probability) == (5100, 1010, 5)


def test_a_deal_that_adds_nothing_isnt_listed():
    reply = flow(deals=[deal(date(2026, 11, 1), probability=0), deal(date(2026, 11, 1), id=8, value=0)])
    assert expected_dates(reply, "likely") == {}


def test_a_draft_counts_its_total_with_tax_as_if_issued_today():
    """Two at $100.00 and one at $0.50 with 8.875% tax, 30 days from today and as late as its customer pays."""
    lines = [Line(2, 10000), Line(1, 50)]
    reply = flow(invoices=[paid(5), draft()], draft_lines={50: lines})
    [item] = behind(reply.months[13]).likely
    assert (item.kind, item.id, item.name, item.organization) == ("draft", 50, "Annual support", "Harbor & Pine")
    assert item.cents == 20050 + 1779
    assert item.expected_on == date(2026, 12, 5)


def test_a_draft_for_an_early_payer_is_expected_tomorrow_at_the_earliest():
    reply = flow(payment_terms_days=0, invoices=[paid(-10), draft()], draft_lines={50: [Line(1, 100)]})
    assert expected_dates(reply, "likely") == {50: date(2026, 11, 1)}


def test_likely_money_widens_the_band_and_never_touches_the_forecast():
    forecast_alone: dict[str, Any] = {
        "opening_balance_cents": 100000,
        "opening_balance_on": date(2025, 1, 1),
        "money_in": moved(oct_2026=[20, 20]),
        "invoices": [invoice(date(2026, 11, 20))],
        "bills": [bill(date(2026, 12, 11))],
    }
    without = flow(MID_MONTH, **forecast_alone)
    likely = {
        "invoices": [*forecast_alone["invoices"], draft()],
        "draft_lines": {50: [Line(1, 1000)]},
        "deals": [deal(date(2026, 9, 1), id=1, value=100, probability=50), deal(date(2026, 12, 20), id=2)],
        "tax_rate": 0,
    }
    reply = flow(MID_MONTH, **{**forecast_alone, **likely})

    untouched = ("in_cents", "out_cents", "expected_in_cents", "expected_out_cents", "balance_cents")
    for name in untouched:
        assert [getattr(month, name) for month in reply.months] == [getattr(month, name) for month in without.months]
    assert reply.balance_cents == without.balance_cents
    assert [month.likely_cents for month in reply.months] == [0] * 11 + [5000, 1000, 0, 800000]
    assert [month.likely_balance_cents for month in reply.months] == [
        *[None] * 11,
        100020 + 5000,
        110020 + 6000,
        105020 + 6000,
        105020 + 806000,
    ]
    assert [month.likely_balance_cents for month in without.months][11:] == [100020, 110020, 105020, 105020]


# The lists (CF16)


def test_each_list_is_by_expected_date_then_due_date_then_id():
    reply = flow(
        invoices=[
            paid(0),
            invoice(date(2026, 11, 20), id=4),
            invoice(date(2026, 9, 5), id=3),
            invoice(date(2026, 9, 5), id=2),
            invoice(date(2026, 8, 1), id=5),
        ],
        bills=[bill(date(2026, 11, 20), id=4), bill(date(2026, 9, 5), id=3), bill(date(2026, 8, 1), id=5)],
        deals=[deal(date(2026, 9, 25), id=4), deal(date(2026, 9, 5), id=3), deal(date(2026, 8, 1), id=5)],
    )
    november = behind(reply.months[12])
    assert [item.id for item in november.invoices] == [5, 2, 3, 4]
    assert [item.id for item in november.bills] == [5, 3, 4]
    assert [item.id for item in november.likely] == [5, 3, 4]


def test_each_months_figures_are_the_sums_of_its_own_lists():
    reply = flow(
        MID_MONTH,
        invoices=[invoice(TODAY + days(9 * number), id=number + 1, total_cents=1001 * number) for number in range(12)],
        bills=[bill(TODAY + days(8 * number), id=number + 1, cents=703 * number) for number in range(12)],
        deals=[deal(TODAY + days(7 * number), id=number + 1, value=11 * number) for number in range(12)],
    )
    for month in reply.months[11:]:
        assert month.expected_in_cents == sum(item.cents for item in behind(month).invoices)
        assert month.expected_out_cents == sum(item.cents for item in behind(month).bills)
        assert month.likely_cents == sum(item.cents for item in behind(month).likely)
    assert all(month.expected_in_cents and month.expected_out_cents for month in reply.months[12:])
