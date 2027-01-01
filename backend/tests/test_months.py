"""The months every area's charts by month show, from months.py."""

from datetime import date

from accountable.months import last_months, month_key, next_months


def test_the_last_12_months_end_with_this_one_oldest_first():
    months = last_months(date(2026, 11, 5))
    assert [month.key for month in months] == ["2025-12"] + [f"2026-{n:02d}" for n in range(1, 12)]
    assert [month.label for month in months][-3:] == ["Sep", "Oct", "Nov"]


def test_the_months_cross_the_turn_of_a_year():
    assert [(month.key, month.label) for month in last_months(date(2027, 1, 1), 3)] == [
        ("2026-11", "Nov"),
        ("2026-12", "Dec"),
        ("2027-01", "Jan"),
    ]


def test_each_day_is_in_its_own_month():
    assert [month_key(day) for day in (date(2026, 1, 1), date(2026, 1, 31), date(2026, 12, 31))] == [
        "2026-01",
        "2026-01",
        "2026-12",
    ]


def test_the_next_months_start_after_this_one_and_cross_the_turn_of_a_year():
    assert [(month.key, month.label) for month in next_months(date(2026, 10, 31))] == [
        ("2026-11", "Nov"),
        ("2026-12", "Dec"),
        ("2027-01", "Jan"),
    ]
    assert [month.key for month in next_months(date(2026, 12, 1), 2)] == ["2027-01", "2027-02"]


def test_a_month_knows_its_first_and_last_day():
    february, march = last_months(date(2028, 3, 9), 2)
    assert (february.first_day, february.last_day) == (date(2028, 2, 1), date(2028, 2, 29))
    assert (march.first_day, march.last_day) == (date(2028, 3, 1), date(2028, 3, 31))
    [december] = last_months(date(2026, 12, 31), 1)
    assert (december.first_day, december.last_day) == (date(2026, 12, 1), date(2026, 12, 31))
