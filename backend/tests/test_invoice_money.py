"""The dashboard's Money section, from GET /api/invoices/money (IN29 to IN32): what customers owe,
how late it is, and the payments received in each of the last 12 months."""

from datetime import date, timedelta

import pytest
from accountable import db
from accountable.invoices import rules
from conftest import NOW, TODAY
from invoice_helpers import BILL_TO, COMPANY, INVOICES, Billing, Picked, ok, set_settings
from sqlalchemy import Connection

MONEY = f"{INVOICES}/money"
BLOCKS = ["not_due", "1_30", "31_60", "61_90", "over_90"]


@pytest.fixture
def billing(api, make) -> Billing:
    # No tax and no terms, so an invoice's total is its one line's price and it's due the day it's issued.
    set_settings(**{**COMPANY, "tax_rate": 0, "payment_terms_days": 0})
    return Billing(make)


def owing(
    conn: Connection, billing: Billing, cents: int, days_late: int = 0, paid: int = 0, status: str = "issued"
) -> int:
    """An invoice for this much, due so many days before today, with this much of it paid."""
    due = TODAY - timedelta(days=days_late)
    lines = [Picked(billing.seat, "Seat", 1, cents)]
    invoice = rules.add_draft(conn, deal_id=billing.deal, bill_to=BILL_TO, lines=lines, user_id=None, now=NOW)
    if status == "draft":
        return invoice
    rules.issue(conn, invoice, today=due, user_id=None, now=NOW)
    if paid:
        pay(conn, invoice, paid, due)
    if status == "void":
        rules.void(conn, invoice, user_id=None, now=NOW)
    return invoice


def pay(conn: Connection, invoice: int, cents: int, day: date) -> int:
    return rules.record_payment(
        conn,
        invoice,
        paid_on=day,
        amount_cents=cents,
        method="card",
        reference=None,
        today=TODAY,
        user_id=None,
        now=NOW,
    )


def late(money: dict) -> dict[str, tuple[int, int]]:
    assert [block["block"] for block in money["late"]] == BLOCKS
    return {block["block"]: (block["cents"], block["count"]) for block in money["late"]}


def test_with_no_invoices_nothing_is_owed_and_every_block_and_month_is_there_at_zero(api, billing):
    money = ok(api.get(MONEY))
    assert (money["owed_cents"], money["overdue_cents"], money["overdue_count"]) == (0, 0, 0)
    assert late(money) == dict.fromkeys(BLOCKS, (0, 0))
    assert [month["cents"] for month in money["months"]] == [0] * 12


def test_each_blocks_edges(api, billing):
    with db.writing() as conn:
        for cents, days_late in [(1, 0), (2, 1), (4, 30), (8, 31), (16, 60), (32, 61), (64, 90), (128, 91), (256, 400)]:
            owing(conn, billing, cents, days_late)
        owing(conn, billing, 512, -1)  # Due tomorrow.

    money = ok(api.get(MONEY))

    assert late(money) == {
        "not_due": (1 + 512, 2),  # Due today isn't late.
        "1_30": (2 + 4, 2),
        "31_60": (8 + 16, 2),
        "61_90": (32 + 64, 2),
        "over_90": (128 + 256, 2),
    }
    assert money["owed_cents"] == 1023
    assert (money["overdue_cents"], money["overdue_count"]) == (1023 - 513, 8)


def test_only_what_is_still_owed_on_issued_invoices_counts(api, billing):
    with db.writing() as conn:
        owing(conn, billing, 10000, status="draft")
        owing(conn, billing, 20000, days_late=5, status="void")
        owing(conn, billing, 30000, days_late=5, paid=30000)  # Paid in full.
        owing(conn, billing, 40000, days_late=5, paid=15000)
        owing(conn, billing, 50000, paid=100)

    money = ok(api.get(MONEY))

    assert late(money) == {**dict.fromkeys(BLOCKS, (0, 0)), "not_due": (49900, 1), "1_30": (25000, 1)}
    assert (money["owed_cents"], money["overdue_cents"], money["overdue_count"]) == (74900, 25000, 1)


def test_the_blocks_follow_the_day(api, billing, local_app):
    with db.writing() as conn:
        owing(conn, billing, 700)
    assert late(ok(api.get(MONEY)))["not_due"] == (700, 1)

    for day, block in [(1, "1_30"), (30, "1_30"), (31, "31_60"), (91, "over_90")]:
        local_app.dependency_overrides[db.local_today] = lambda day=day: TODAY + timedelta(days=day)
        assert late(ok(api.get(MONEY)))[block] == (700, 1), day


def test_payments_are_added_up_by_month_over_the_last_twelve_across_the_turn_of_a_year(api, billing):
    with db.writing() as conn:
        invoice = owing(conn, billing, 1_000_000)
        for day, cents in [
            (date(2025, 10, 31), 1),  # The day before the twelve months begin.
            (date(2025, 11, 1), 2),
            (date(2025, 12, 31), 4),
            (date(2026, 1, 1), 8),
            (date(2026, 1, 31), 16),
            (date(2026, 10, 1), 32),
            (date(2026, 10, 31), 64),
        ]:
            pay(conn, invoice, cents, day)

    months = ok(api.get(MONEY))["months"]

    assert [(month["key"], month["label"]) for month in months] == [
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
    assert [month["cents"] for month in months] == [2, 4, 24, 0, 0, 0, 0, 0, 0, 0, 0, 96]


def test_payments_on_any_invoice_count_by_their_own_date_a_paid_one_included(api, billing):
    with db.writing() as conn:
        owing(conn, billing, 5000, days_late=40, paid=5000)  # Paid 40 days ago, in September.
        pay(conn, owing(conn, billing, 9000), 300, TODAY)

    months = ok(api.get(MONEY))["months"]
    assert (months[-2]["cents"], months[-1]["cents"]) == (5000, 300)


def test_a_deleted_payment_comes_off_the_chart_and_goes_back_on_what_is_owed(api, billing):
    with db.writing() as conn:
        invoice = owing(conn, billing, 9000)
        payment = pay(conn, invoice, 4000, TODAY)
    assert (ok(api.get(MONEY))["owed_cents"], ok(api.get(MONEY))["months"][-1]["cents"]) == (5000, 4000)

    ok(api.delete(f"{INVOICES}/{invoice}/payments/{payment}"))

    money = ok(api.get(MONEY))
    assert (money["owed_cents"], money["months"][-1]["cents"]) == (9000, 0)


def test_the_figures_arrive_in_one_reply_with_nothing_else(api, billing):
    assert set(ok(api.get(MONEY))) == {"owed_cents", "overdue_cents", "overdue_count", "late", "months"}


def test_money_is_a_word_of_its_own_never_an_invoices_id(api, billing):
    with db.writing() as conn:
        owing(conn, billing, 700)
    assert ok(api.get(MONEY))["owed_cents"] == 700
