"""GET /api/cash-flow against a few records with known answers, with today fixed at October 31, 2026
(CF2 to CF12, CF16). What it works out from them is in test_cash_flow_forecast.py."""

from datetime import date, timedelta

import pytest
from accountable import db
from accountable.invoices import rules
from accountable.invoices.tables import invoices
from conftest import NOW, TODAY
from invoice_helpers import (
    BILL_TO,
    COMPANY,
    INVOICES,
    Billing,
    Picked,
    add_draft,
    issue,
    line,
    ok,
    pay,
    set_settings,
    step,
)
from sqlalchemy import update

CASH_FLOW = "/api/cash-flow"
JSON = {"content-type": "application/json"}
FIGURES = ("in_cents", "out_cents", "expected_in_cents", "expected_out_cents", "likely_cents")


@pytest.fixture
def billing(api, make) -> Billing:
    """No tax and no terms, so an invoice's total is its one line's price and it's due the day it's issued."""
    set_settings(**{**COMPANY, "tax_rate": 0, "payment_terms_days": 0})
    return Billing(make)


def owing(billing: Billing, cents: int, due_on: date, *payments: tuple[date, int]) -> int:
    """An issued invoice for this much, due on this day, with these payments."""
    with db.writing() as conn:
        lines = [Picked(billing.seat, "Seat", 1, cents)]
        invoice = rules.add_draft(conn, deal_id=billing.deal, bill_to=BILL_TO, lines=lines, user_id=None, now=NOW)
        rules.issue(conn, invoice, today=due_on, user_id=None, now=NOW)
        for paid_on, amount in payments:
            rules.record_payment(
                conn,
                invoice,
                paid_on=paid_on,
                amount_cents=amount,
                method="card",
                reference=None,
                today=TODAY,
                user_id=None,
                now=NOW,
            )
    return invoice


def paid(billing: Billing, cents: int, on: date) -> int:
    return owing(billing, cents, on, (on, cents))


def read(api) -> dict:
    return ok(api.get(CASH_FLOW))


def by_month(flow: dict, figure: str) -> dict[str, int]:
    """One figure, by month, for the months that have any."""
    return {month["key"]: month[figure] for month in flow["months"] if month[figure]}


def listed(flow: dict, group: str) -> list[int]:
    """The ids of everything in a group, whichever month it's in."""
    return [item["id"] for month in flow["months"] if month["expected"] for item in month["expected"][group]]


def test_an_empty_database_has_15_months_of_nothing_and_no_balance(api):
    flow = read(api)
    assert (flow["today"], flow["balance_cents"]) == ("2026-10-31", None)
    assert len(flow["months"]) == 15
    assert (flow["months"][0]["key"], flow["months"][-1]["key"]) == ("2025-11", "2027-01")
    for month in flow["months"]:
        assert [month[figure] for figure in FIGURES] == [0] * 5
        assert (month["balance_cents"], month["likely_balance_cents"]) == (None, None)
    nothing = {"invoices": [], "bills": [], "likely": []}
    assert [month["expected"] for month in flow["months"]] == [None] * 11 + [nothing] * 4


# What happened (CF4, CF5)


def test_each_payment_and_paid_bill_is_in_the_month_of_its_own_date_to_the_cent(api, make, billing):
    """The first and the last day of a month, across the turn of a year, and the day before the 12 months."""
    moved = [
        (1, date(2025, 10, 31)),
        (2, date(2025, 11, 1)),
        (4, date(2025, 12, 31)),
        (8, date(2026, 1, 1)),
        (16, date(2026, 2, 28)),
        (32, date(2026, 10, 1)),
        (64, TODAY),
    ]
    for cents, day in moved:
        paid(billing, cents, day)
        # Billed and due at another time, because only the date it was paid counts.
        make.bill(
            billing.organization,
            f"B-{cents}",
            bill_date=date(2025, 6, 1),
            due_date=date(2026, 6, 1),
            amount_cents=cents * 100,
            tax_cents=cents,
            paid_on=day,
        )
    flow = read(api)
    expected = {"2025-11": 2, "2025-12": 4, "2026-01": 8, "2026-02": 16, "2026-10": 96}
    assert by_month(flow, "in_cents") == expected
    assert by_month(flow, "out_cents") == {month: cents * 101 for month, cents in expected.items()}


def test_the_balance_counts_money_from_its_own_day_on_and_the_day_before_stays_in_its_bar(api, make, billing):
    set_settings(opening_balance_cents=1000, opening_balance_on=date(2026, 9, 15))
    paid(billing, 1, date(2026, 9, 14))
    paid(billing, 2, date(2026, 9, 15))
    paid(billing, 4, date(2026, 10, 5))
    make.bill(billing.organization, "BEFORE", amount_cents=100, tax_cents=10, paid_on=date(2026, 9, 14))
    make.bill(billing.organization, "ON-THE-DAY", amount_cents=200, tax_cents=20, paid_on=date(2026, 9, 15))
    flow = read(api)
    assert by_month(flow, "in_cents") == {"2026-09": 3, "2026-10": 4}
    assert by_month(flow, "out_cents") == {"2026-09": 330}
    assert by_month(flow, "balance_cents") == {
        "2026-09": 782,
        **dict.fromkeys(("2026-10", "2026-11", "2026-12", "2027-01"), 786),
    }
    assert flow["balance_cents"] == 786


def test_a_balance_from_long_ago_counts_everything_since(api, billing):
    set_settings(opening_balance_cents=-500, opening_balance_on=date(2020, 1, 1))
    paid(billing, 700, date(2021, 3, 9))
    flow = read(api)
    assert [month["balance_cents"] for month in flow["months"]] == [200] * 15
    assert by_month(flow, "in_cents") == {}


def test_deleting_a_payment_and_marking_a_bill_unpaid_take_each_off(api, make, billing):
    set_settings(opening_balance_cents=0, opening_balance_on=date(2026, 1, 1))
    invoice = paid(billing, 700, TODAY)
    bill = make.bill(billing.organization, amount_cents=300, paid_on=TODAY)
    before = read(api)
    assert (by_month(before, "in_cents"), by_month(before, "out_cents")) == ({"2026-10": 700}, {"2026-10": 300})
    assert before["balance_cents"] == 400

    [payment] = ok(api.get(f"{INVOICES}/{invoice}"))["payments"]
    ok(api.delete(f"{INVOICES}/{invoice}/payments/{payment['id']}"))
    ok(api.post(f"/api/bills/{bill}/mark-unpaid", headers=JSON))
    after = read(api)
    assert (by_month(after, "in_cents"), by_month(after, "out_cents")) == ({}, {})
    assert after["balance_cents"] == 0
    # Owed again, so expected again.
    assert (listed(after, "invoices"), listed(after, "bills")) == ([invoice], [bill])


# What's expected (CF7, CF8)


def test_an_open_invoice_and_an_unpaid_bill_say_everything_their_row_shows(api, make, billing):
    """The customer paid one invoice 14 days late, so the next is expected as late."""
    owing(billing, 100, date(2026, 6, 1), (date(2026, 6, 3), 40), (date(2026, 6, 15), 60))
    invoice = owing(billing, 820000, date(2026, 10, 20), (date(2026, 10, 21), 20000))
    supplier = make.organization("Orchard Row Properties")
    bill = make.bill(
        supplier, "RENT-0412", bill_date=TODAY, due_date=date(2026, 12, 11), amount_cents=380000, tax_cents=5000
    )
    flow = read(api)
    november, december = flow["months"][12], flow["months"][13]
    assert november["expected"]["invoices"] == [
        {
            "id": invoice,
            "number": "INV-0002",
            "organization": "Harbor & Pine",
            "due_on": "2026-10-20",
            "expected_on": "2026-11-03",
            "cents": 800000,
        }
    ]
    assert december["expected"]["bills"] == [
        {
            "id": bill,
            "number": "RENT-0412",
            "organization": "Orchard Row Properties",
            "due_on": "2026-12-11",
            "expected_on": "2026-12-11",
            "cents": 385000,
        }
    ]
    assert by_month(flow, "expected_in_cents") == {"2026-11": 800000}
    assert by_month(flow, "expected_out_cents") == {"2026-12": 385000}


def test_paid_and_void_invoices_paid_bills_and_one_for_nothing_arent_expected(api, make, billing):
    paid(billing, 100, TODAY)
    ok(step(api, owing(billing, 200, TODAY), "void"))
    for_nothing = owing(billing, 300, TODAY)
    with db.writing() as conn:
        conn.execute(update(invoices).where(invoices.c.id == for_nothing).values(total_cents=0))
    make.bill(billing.organization, paid_on=TODAY)
    flow = read(api)
    assert [listed(flow, group) for group in ("invoices", "bills", "likely")] == [[], [], []]


def test_an_invoice_follows_its_deals_customer_and_may_have_none(api, make, billing):
    """How late each customer pays is kept apart, by the deal's organization as it is today (CF8)."""
    late_payer = make.organization("Brightwater Solar")
    invoice = owing(billing, 500, date(2026, 11, 10))
    other = billing.won_deal("Rollout", organization_id=late_payer)
    first_deal, billing.deal = billing.deal, other
    owing(billing, 100, date(2026, 6, 1), (date(2026, 6, 21), 100))
    billing.deal = first_deal
    paid(billing, 100, date(2026, 6, 1))

    def expected() -> tuple[str | None, str]:
        [item] = [item for month in read(api)["months"][11:] for item in month["expected"]["invoices"]]
        assert item["id"] == invoice
        return item["organization"], item["expected_on"]

    assert expected() == ("Harbor & Pine", "2026-11-10")
    ok(api.patch(f"/api/deals/{billing.deal}", json={"organization_id": late_payer}))
    # Its other paid invoice moved with the deal: 20 days late and none come to 10.
    assert expected() == ("Brightwater Solar", "2026-11-20")
    # Deleting the organization is how a deal comes to have none.
    ok(api.delete(f"/api/organizations/{late_payer}"), 204)
    assert expected() == (None, "2026-11-20")


# Likely money (CF10, CF12)


def test_the_same_money_moves_from_likely_to_expected_to_money_in(api, billing):
    set_settings(tax_rate=8875, payment_terms_days=30)
    draft = add_draft(api, billing, [line(billing.license, unit_price_cents=100000)])
    likely = read(api)
    assert by_month(likely, "likely_cents") == {"2026-11": 108875}
    assert likely["months"][12]["expected"]["likely"] == [
        {
            "kind": "draft",
            "id": draft["id"],
            "name": "Annual support",
            "organization": "Harbor & Pine",
            "expected_on": "2026-11-30",
            "cents": 108875,
        }
    ]
    assert by_month(likely, "expected_in_cents") == {}

    issue(api, draft["id"])
    expected = read(api)
    assert by_month(expected, "likely_cents") == {}
    assert by_month(expected, "expected_in_cents") == {"2026-11": 108875}

    ok(pay(api, draft["id"], 108875), 201)
    came_in = read(api)
    assert by_month(came_in, "expected_in_cents") == {}
    assert by_month(came_in, "in_cents") == {"2026-10": 108875}


def test_an_open_deal_says_everything_its_row_shows(api, make, billing):
    set_settings(payment_terms_days=30)
    deal = make.deal(
        "Press line",
        organization_id=make.organization("Redwood Print"),
        stage="proposal",
        value=20000,
        close_date=date(2026, 11, 15),
    )
    flow = read(api)
    assert flow["months"][13]["expected"]["likely"] == [
        {
            "kind": "deal",
            "id": deal,
            "name": "Press line",
            "organization": "Redwood Print",
            "close_date": "2026-11-15",
            "expected_on": "2026-12-15",
            "value": 20000,
            "probability": 40,
            "cents": 800000,
        }
    ]
    assert by_month(flow, "likely_cents") == {"2026-12": 800000}


@pytest.mark.parametrize("status, counts", [("draft", False), ("issued", False), ("void", True)])
def test_a_reopened_deals_invoices_speak_for_it_unless_every_one_is_void(api, billing, status, counts):
    """A deal moved back from Won, which is how an open deal comes to have an invoice."""
    invoice = add_draft(api, billing, [line(billing.license)])["id"]
    if status != "draft":
        issue(api, invoice)
    if status == "void":
        ok(step(api, invoice, "void"))
    ok(api.post(f"/api/deals/{billing.deal}/move", json={"stage": "negotiation", "before_deal_id": None}))
    likely = [item for month in read(api)["months"][11:] for item in month["expected"]["likely"]]
    deals = [item["id"] for item in likely if item["kind"] == "deal"]
    assert deals == ([billing.deal] if counts else [])


def test_a_won_deal_with_no_invoice_and_a_lost_one_count_nowhere(api, make, billing):
    make.deal("Lost", stage="lost", organization_id=billing.organization)
    flow = read(api)
    assert listed(flow, "likely") == []
    assert all(by_month(flow, figure) == {} for figure in FIGURES)


# The lists (CF16)


def test_every_list_is_in_order_and_adds_up_to_its_months_figure(api, make, billing):
    set_settings(payment_terms_days=30)
    for step_on in range(5):
        due = TODAY + timedelta(days=20 * step_on - 40)
        owing(billing, 1001 + step_on, due)
        make.bill(billing.organization, f"B-{step_on}", due_date=due, amount_cents=703 + step_on, tax_cents=step_on)
        make.deal(f"Deal {step_on}", close_date=due, value=1010 + step_on, stage="qualified")
        add_draft(api, billing, [line(billing.license, unit_price_cents=100 + step_on)])
    flow = read(api)
    ahead = flow["months"][11:]
    for month in ahead:
        behind = month["expected"]
        for group, figure in (
            ("invoices", "expected_in_cents"),
            ("bills", "expected_out_cents"),
            ("likely", "likely_cents"),
        ):
            assert month[figure] == sum(item["cents"] for item in behind[group])
            assert all(item["expected_on"].startswith(month["key"]) for item in behind[group])
        for group in ("invoices", "bills"):
            order = [(item["expected_on"], item["due_on"], item["id"]) for item in behind[group]]
            assert order == sorted(order)
        assert [item["expected_on"] for item in behind["likely"]] == sorted(
            item["expected_on"] for item in behind["likely"]
        )
    assert all(ahead[-3][figure] for figure in ("expected_in_cents", "expected_out_cents", "likely_cents"))
