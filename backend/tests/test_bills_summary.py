"""The dashboard's Money section, GET /api/bills/summary, against a few bills with known
answers, with today fixed at October 31, 2026 (BL20 to BL24)."""

from datetime import date, timedelta

import pytest
from accountable import db
from accountable.bills.tables import CATEGORIES
from conftest import TODAY

SUMMARY = "/api/bills/summary"
NOTHING = {"total_cents": 0, "count": 0}
THE_12_MONTHS = [
    ("2025-11", "Nov"),
    ("2025-12", "Dec"),
    ("2026-01", "Jan"),
    ("2026-02", "Feb"),
    ("2026-03", "Mar"),
    ("2026-04", "Apr"),
    ("2026-05", "May"),
    ("2026-06", "Jun"),
    ("2026-07", "Jul"),
    ("2026-08", "Aug"),
    ("2026-09", "Sep"),
    ("2026-10", "Oct"),
]


def days(count: int) -> date:
    return TODAY + timedelta(days=count)


def summary(api) -> dict:
    reply = api.get(SUMMARY)
    assert reply.status_code == 200, reply.text
    return reply.json()


def spending(api) -> dict[str, dict]:
    """Each month that has any spending, by its key, without its label."""
    return {
        month["month"]: {name: cents for name, cents in month.items() if cents and name not in ("month", "label")}
        for month in summary(api)["months"]
        if month["total_cents"]
    }


@pytest.fixture
def supplier(make) -> int:
    return make.organization("Lumen Stack")


@pytest.fixture
def on(api):
    """Moves the backend's today."""

    def move(today: date) -> None:
        api.app.dependency_overrides[db.local_today] = lambda: today

    return move


def test_with_no_bills_every_figure_is_zero_and_every_month_and_category_is_there(api):
    reply = summary(api)
    assert set(reply) == {"today", "owed", "overdue", "due_soon", "due", "months"}
    assert reply["today"] == "2026-10-31"
    assert (reply["owed"], reply["overdue"], reply["due_soon"], reply["due"]) == (NOTHING, NOTHING, NOTHING, [])
    assert reply["months"] == [
        {"month": month, "label": label, "total_cents": 0, **dict.fromkeys(CATEGORIES, 0)}
        for month, label in THE_12_MONTHS
    ]


def test_the_three_figures_turn_on_the_due_date_and_leave_paid_bills_out(api, make, supplier):
    due_today = make.bill(supplier, "TODAY", due_date=TODAY, amount_cents=10000, tax_cents=500)
    in_30_days = make.bill(supplier, "IN-30", due_date=days(30), amount_cents=20000)
    make.bill(supplier, "IN-31", due_date=days(31), amount_cents=40000)
    make.bill(supplier, "YESTERDAY", due_date=days(-1), amount_cents=80000, tax_cents=1)
    make.bill(supplier, "LONG-AGO", due_date=days(-400), amount_cents=160000)
    make.bill(supplier, "PAID-LATE", due_date=days(-5), paid_on=days(-2), amount_cents=1_000_000)
    make.bill(supplier, "PAID-EARLY", due_date=days(3), paid_on=TODAY, amount_cents=1_000_000)

    reply = summary(api)
    # A bill due today isn't overdue, and one due 31 days on counts in what we owe alone (BL21).
    assert reply["owed"] == {"total_cents": 10500 + 20000 + 40000 + 80001 + 160000, "count": 5}
    assert reply["overdue"] == {"total_cents": 80001 + 160000, "count": 2}
    assert reply["due_soon"] == {"total_cents": 10500 + 20000, "count": 2}
    assert [bill["id"] for bill in reply["due"]] == [due_today, in_30_days]
    assert reply["due"][0] == {
        "id": due_today,
        "organization_id": supplier,
        "organization_name": "Lumen Stack",
        "number": "TODAY",
        "bill_date": "2026-10-01",
        "due_date": "2026-10-31",
        "amount_cents": 10000,
        "tax_cents": 500,
        "total_cents": 10500,
        "category": "software",
        "notes": None,
        "paid_on": None,
    }


def test_the_figures_move_as_the_day_changes(api, make, supplier, on):
    make.bill(supplier, "TODAY", due_date=TODAY, amount_cents=10000)
    make.bill(supplier, "IN-30", due_date=days(30), amount_cents=20000)
    in_31_days = make.bill(supplier, "IN-31", due_date=days(31), amount_cents=40000)

    on(days(1))
    reply = summary(api)
    assert reply["today"] == "2026-11-01"
    assert reply["owed"] == {"total_cents": 70000, "count": 3}
    assert reply["overdue"] == {"total_cents": 10000, "count": 1}
    assert reply["due_soon"] == {"total_cents": 60000, "count": 2}
    assert [bill["id"] for bill in reply["due"]][-1] == in_31_days


def test_the_bills_due_come_in_due_date_order_from_every_supplier(api, make, supplier):
    other = make.organization("Signal Yard")
    later = make.bill(supplier, "LS-1", due_date=days(12))
    same_day = make.bill(other, "SY-2", due_date=days(4))
    sooner = make.bill(other, "SY-1", due_date=days(4))
    first = make.bill(supplier, "LS-2", due_date=TODAY)
    reply = summary(api)
    assert [bill["id"] for bill in reply["due"]] == [first, same_day, sooner, later]
    assert [bill["organization_name"] for bill in reply["due"]] == [
        "Lumen Stack",
        "Signal Yard",
        "Signal Yard",
        "Lumen Stack",
    ]


def billed(make, supplier: int, number: str, on_day: date, category: str, cents: int, **values) -> int:
    return make.bill(
        supplier,
        number,
        bill_date=on_day,
        due_date=on_day + timedelta(days=30),
        category=category,
        amount_cents=cents,
        **values,
    )


def test_spending_counts_each_bill_in_the_month_of_its_bill_date_at_its_total(api, make, supplier):
    billed(make, supplier, "A", date(2026, 10, 31), "software", 10000, tax_cents=888)  # Today.
    billed(make, supplier, "B", date(2026, 10, 1), "software", 5000)
    billed(make, supplier, "C", date(2026, 10, 1), "travel", 300)
    billed(make, supplier, "D", date(2026, 9, 30), "office", 70000)  # The last day of last month.
    billed(make, supplier, "E", date(2026, 1, 1), "marketing", 2000)  # Either side of the year's turn.
    billed(make, supplier, "F", date(2025, 12, 31), "contractors", 4000)
    billed(make, supplier, "G", date(2025, 11, 1), "other", 600)  # The first day of the 12 months.

    assert spending(api) == {
        "2026-10": {"total_cents": 16188, "software": 15888, "travel": 300},
        "2026-09": {"total_cents": 70000, "office": 70000},
        "2026-01": {"total_cents": 2000, "marketing": 2000},
        "2025-12": {"total_cents": 4000, "contractors": 4000},
        "2025-11": {"total_cents": 600, "other": 600},
    }


def test_a_bill_dated_before_the_12_months_or_after_this_month_isnt_in_the_spending(api, make, supplier):
    billed(make, supplier, "BEFORE", date(2025, 10, 31), "software", 111)
    billed(make, supplier, "LONG-BEFORE", date(2019, 3, 5), "software", 222)
    billed(make, supplier, "NEXT-MONTH", date(2026, 11, 1), "software", 333)
    billed(make, supplier, "NEXT-YEAR", date(2027, 10, 31), "software", 444)
    assert spending(api) == {}
    # They're still bills we owe.
    assert summary(api)["owed"] == {"total_cents": 1110, "count": 4}


def test_marking_a_bill_paid_doesnt_move_it_in_the_spending(api, make, supplier):
    """Paid or not, it counts where its bill date puts it, whenever it's due or was paid (BL23)."""
    bill = billed(make, supplier, "A", date(2026, 8, 20), "travel", 45000, tax_cents=3600)
    billed(make, supplier, "B", date(2026, 8, 2), "travel", 1000, paid_on=date(2026, 10, 9))
    expected = {"2026-08": {"total_cents": 49600, "travel": 49600}}
    assert spending(api) == expected
    assert api.post(f"/api/bills/{bill}/mark-paid", headers={"content-type": "application/json"}).status_code == 200
    assert spending(api) == expected
    assert summary(api)["owed"] == NOTHING


def test_the_12_months_follow_today_across_the_turn_of_a_year(api, make, supplier, on):
    billed(make, supplier, "A", date(2026, 2, 1), "office", 100)
    billed(make, supplier, "B", date(2026, 1, 31), "office", 200)
    billed(make, supplier, "C", date(2027, 1, 15), "office", 400)
    on(date(2027, 1, 15))
    reply = summary(api)
    assert [month["month"] for month in reply["months"]] == [
        "2026-02",
        "2026-03",
        "2026-04",
        "2026-05",
        "2026-06",
        "2026-07",
        "2026-08",
        "2026-09",
        "2026-10",
        "2026-11",
        "2026-12",
        "2027-01",
    ]
    assert (reply["months"][0]["label"], reply["months"][-1]["label"]) == ("Feb", "Jan")
    assert spending(api) == {
        "2026-02": {"total_cents": 100, "office": 100},
        "2027-01": {"total_cents": 400, "office": 400},
    }


def test_a_leap_day_counts_in_its_february(api, make, supplier, on):
    billed(make, supplier, "A", date(2028, 2, 29), "software", 2900)
    billed(make, supplier, "B", date(2028, 3, 1), "software", 100)
    on(date(2028, 3, 1))
    assert spending(api) == {
        "2028-02": {"total_cents": 2900, "software": 2900},
        "2028-03": {"total_cents": 100, "software": 100},
    }


def test_every_months_total_is_its_categories_added_up(api, make, supplier):
    for place, category in enumerate(CATEGORIES):
        billed(make, supplier, f"N-{place}", date(2026, 6, 1 + place), category, 10 ** (place + 2), tax_cents=place)
    june = next(month for month in summary(api)["months"] if month["month"] == "2026-06")
    assert [june[category] for category in CATEGORIES] == [100, 1001, 10002, 100003, 1000004, 10000005]
    assert june["total_cents"] == sum(june[category] for category in CATEGORIES) == 11111115
