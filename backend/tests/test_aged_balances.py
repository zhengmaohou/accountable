"""Aged balances (J16 to J30), with today fixed at Oct 31, 2026."""

from datetime import date, timedelta
from typing import Any

import pytest
from accountable import aged, cli, db
from conftest import TODAY, Make

URL = "/api/accounting/aged-balances"
SIDES = ["customers", "suppliers"]
PAST = date(2026, 8, 15)
# Days past the due date on the chosen day, and the part that puts it in (J24).
BOUNDARIES = [
    (-1, "not_due"),
    (0, "not_due"),
    (1, "1_30"),
    (30, "1_30"),
    (31, "31_60"),
    (60, "31_60"),
    (61, "61_90"),
    (90, "61_90"),
    (91, "over_90"),
]


class Records:
    """Issued invoices and bills put straight in the database, each on a customer or supplier of its own
    unless one is given."""

    def __init__(self, make: Make):
        self.make = make
        self.count = 0

    def invoice(
        self,
        total: int = 10000,
        *,
        due: date = TODAY,
        issued: date | None = None,
        organization: int | None = None,
        paid: dict[date, int] | None = None,
        status: str = "issued",
    ) -> int:
        self.count += 1
        customer = self.make.organization(f"Customer {self.count}") if organization is None else organization
        invoice = self.make.invoice(
            self.make.deal(organization_id=customer),
            status=status,
            organization_id=customer,
            number=f"INV-{self.count:04d}",
            issue_date=issued or due - timedelta(days=30),
            due_date=due,
            total_cents=total,
        )
        for day, cents in (paid or {}).items():
            self.make.payment(invoice, cents, paid_on=day)
        return invoice

    def bill(
        self,
        total: int = 10000,
        *,
        due: date = TODAY,
        billed: date | None = None,
        organization: int | None = None,
        paid_on: date | None = None,
    ) -> int:
        self.count += 1
        return self.make.bill(
            organization,
            f"B-{self.count}",
            bill_date=billed or due - timedelta(days=30),
            due_date=due,
            amount_cents=total,
            paid_on=paid_on,
        )


@pytest.fixture
def records(make) -> Records:
    return Records(make)


def balances(api, side: str, on: date | None = None) -> dict[str, Any]:
    reply = api.get(URL, params={"side": side, **({"on": on.isoformat()} if on else {})})
    assert reply.status_code == 200, reply.text
    return reply.json()


def items(reply: dict[str, Any]) -> list[dict[str, Any]]:
    return [item for organization in reply["organizations"] for item in organization["items"]]


def owed_ids(reply: dict[str, Any]) -> set[int]:
    return {item["id"] for item in items(reply)}


def only(amount: int, part: str) -> dict[str, str]:
    return {key: str(amount if key == part else 0) for key in aged.PARTS}


# The five parts


@pytest.mark.parametrize("on", [TODAY, PAST], ids=["today", "an earlier day"])
@pytest.mark.parametrize("side", SIDES)
def test_each_invoice_and_bill_lands_in_the_part_for_its_days_past_due(api, records, side, on):
    add = records.invoice if side == "customers" else records.bill
    # A different amount each, so a part can't hold another one's money unnoticed.
    ids = [add(1000 + late, due=on - timedelta(days=late)) for late, _ in BOUNDARIES]

    reply = balances(api, side, on)

    found = {item["id"]: item for item in items(reply)}
    for record, (late, part) in zip(ids, BOUNDARIES, strict=True):
        assert (found[record]["part"], found[record]["days_past_due"]) == (part, max(late, 0))
    for organization in reply["organizations"]:
        [item] = organization["items"]
        assert organization["parts"] == only(item["owed_cents"], item["part"])
    assert reply["on"] == on.isoformat()


# What counts on a day


def test_a_payment_counts_when_dated_on_or_before_the_chosen_day(api, records):
    paid = {PAST - timedelta(days=1): 100, PAST: 200, PAST + timedelta(days=1): 400}
    records.invoice(10000, due=PAST, paid=paid)

    assert balances(api, "customers", PAST)["total"] == "9700"
    assert balances(api, "customers")["total"] == "9300"


def test_a_bill_paid_by_the_chosen_day_is_no_longer_owed(api, records):
    records.bill(due=PAST, paid_on=PAST - timedelta(days=1))
    records.bill(due=PAST, paid_on=PAST)
    later = records.bill(due=PAST, paid_on=PAST + timedelta(days=1))
    unpaid = records.bill(due=PAST)

    assert owed_ids(balances(api, "suppliers", PAST)) == {later, unpaid}
    assert owed_ids(balances(api, "suppliers")) == {unpaid}


@pytest.mark.parametrize("side", SIDES)
def test_an_invoice_issued_or_a_bill_dated_after_the_chosen_day_isnt_owed_yet(api, records, side):
    due = PAST + timedelta(days=30)
    if side == "customers":
        before, on, after = (records.invoice(due=due, issued=PAST + timedelta(days=d)) for d in (-1, 0, 1))
    else:
        before, on, after = (records.bill(due=due, billed=PAST + timedelta(days=d)) for d in (-1, 0, 1))

    assert owed_ids(balances(api, side, PAST)) == {before, on}
    assert after in owed_ids(balances(api, side))


def test_drafts_and_void_invoices_never_count(api, records):
    records.invoice(status="draft", due=PAST)
    records.invoice(status="void", due=PAST)

    for on in (None, PAST, PAST - timedelta(days=40)):
        assert balances(api, "customers", on)["organizations"] == []


def test_part_payments_reduce_whats_owed_and_the_fully_paid_are_left_out(api, records, make):
    customer = make.organization("Harbor & Pine")
    part_paid = records.invoice(10000, organization=customer, paid={PAST: 2500})
    records.invoice(10000, organization=customer, paid={PAST: 10000})
    records.invoice(10000, paid={PAST: 4000, TODAY: 6000})
    records.bill(0)

    [owing] = balances(api, "customers")["organizations"]

    assert (owing["id"], owing["total"]) == (customer, "7500")
    assert [(item["id"], item["owed_cents"]) for item in owing["items"]] == [(part_paid, 7500)]
    assert balances(api, "suppliers")["organizations"] == []


def test_an_organization_on_both_sides_isnt_netted_off(api, records, make):
    both = make.organization("Harbor & Pine")
    records.invoice(9000, organization=both)
    records.bill(4000, organization=both)

    for side, total in (("customers", "9000"), ("suppliers", "4000")):
        [organization] = balances(api, side)["organizations"]
        assert (organization["name"], organization["total"]) == ("Harbor & Pine", total)


def test_each_item_carries_its_number_and_dates(api, records):
    records.invoice(due=date(2026, 8, 31), issued=date(2026, 8, 1))

    [item] = items(balances(api, "customers"))

    assert item["number"] == "INV-0001"
    assert (item["issued_on"], item["due_date"], item["days_past_due"]) == ("2026-08-01", "2026-08-31", 61)


# Totals


@pytest.mark.parametrize("side", SIDES)
def test_the_parts_add_up_to_each_total_and_the_totals_to_the_organizations_past_2_53(api, records, make, side):
    add = records.invoice if side == "customers" else records.bill
    first, second = make.organization("First"), make.organization("Second")
    huge = 2**53 - 1
    add(huge, organization=first, due=TODAY)
    add(huge, organization=first, due=TODAY - timedelta(days=45))
    add(2, organization=second, due=TODAY - timedelta(days=45))

    reply = balances(api, side)

    for organization in reply["organizations"]:
        assert sum(map(int, organization["parts"].values())) == int(organization["total"])
    assert reply["parts"] == {**only(huge, "not_due"), "31_60": str(huge + 2)}
    assert reply["total"] == str(2 * huge + 2)


def test_the_totals_are_what_the_records_say_on_a_past_day(api, records):
    records.invoice(50000, due=date(2026, 7, 1), paid={date(2026, 7, 20): 10000, date(2026, 9, 1): 40000})
    records.invoice(7000, due=date(2026, 9, 1), issued=date(2026, 8, 1))
    records.invoice(900, due=date(2026, 10, 1), issued=date(2026, 9, 1))
    records.bill(30000, due=date(2026, 8, 1), paid_on=date(2026, 9, 2))
    records.bill(5000, due=date(2026, 9, 10), billed=date(2026, 8, 11))
    records.bill(600, due=date(2026, 8, 1), paid_on=date(2026, 8, 2))

    assert balances(api, "customers", PAST)["total"] == str(50000 - 10000 + 7000)
    assert balances(api, "suppliers", PAST)["total"] == str(30000 + 5000)


def test_today_equals_the_dashboards_figures_less_bills_dated_after_today(api, records):
    records.invoice(50000, due=TODAY - timedelta(days=100), paid={PAST: 10000})
    records.invoice(7000, due=TODAY + timedelta(days=20), issued=TODAY)
    records.invoice(900, status="draft")
    records.bill(30000, due=TODAY - timedelta(days=5))
    records.bill(5000, billed=TODAY, due=TODAY + timedelta(days=30))
    records.bill(800, billed=TODAY + timedelta(days=1), due=TODAY + timedelta(days=31))

    owed_to_us = api.get("/api/invoices/money").json()["owed"]["cents"]
    we_owe = api.get("/api/bills/dashboard").json()["owed"]["total_cents"]

    assert balances(api, "customers")["total"] == str(owed_to_us) == "47000"
    assert balances(api, "suppliers")["total"] == str(int(we_owe) - 800) == "35000"


# Order


@pytest.mark.parametrize("side", SIDES)
def test_the_oldest_money_comes_first_then_the_larger_total_then_the_name(api, records, make, side):
    add = records.invoice if side == "customers" else records.bill
    old, older = TODAY - timedelta(days=40), TODAY - timedelta(days=80)
    for name, total, due in [
        ("cedar", 500, old),
        ("Birch", 500, old),
        ("Alder", 500, old),
        ("Elm", 900, old),
        ("Oak", 100, older),
    ]:
        add(total, organization=make.organization(name), due=due)
    # Newer money adds to Alder's total, but leaves its oldest due date where it was.
    alder = next(o["id"] for o in balances(api, side)["organizations"] if o["name"] == "Alder")
    add(100, organization=alder, due=TODAY)

    names = [organization["name"] for organization in balances(api, side)["organizations"]]

    assert names == ["Oak", "Elm", "Alder", "Birch", "cedar"]


def test_an_organizations_items_are_listed_earliest_due_first(api, records, make):
    customer = make.organization("Harbor & Pine")
    dues = [TODAY, TODAY - timedelta(days=50), TODAY - timedelta(days=5)]
    for due in dues:
        records.invoice(organization=customer, due=due)

    [organization] = balances(api, "customers")["organizations"]

    assert [item["due_date"] for item in organization["items"]] == sorted(due.isoformat() for due in dues)


def test_with_nothing_owed_every_total_is_zero(api):
    reply = balances(api, "customers")

    assert reply == {"on": TODAY.isoformat(), "organizations": [], "parts": only(0, ""), "total": "0"}


# What it refuses


def test_a_day_after_today_is_refused_beside_on(api):
    reply = api.get(URL, params={"side": "customers", "on": "2026-11-01"})

    assert reply.status_code == 422
    assert reply.json()["fields"] == {"on": "Choose today or an earlier day"}


@pytest.mark.parametrize("value", ["yesterday", "2026-02-30", "20261031", "0", ""])
def test_a_value_that_isnt_a_day_is_refused(api, value):
    reply = api.get(URL, params={"side": "customers", "on": value})

    assert reply.status_code == 422
    assert reply.json()["fields"] == {"on": "Enter a date"}


@pytest.mark.parametrize("query", [{}, {"side": "both"}], ids=["none", "unknown"])
def test_a_missing_or_unknown_side_is_refused(api, query):
    reply = api.get(URL, params=query)

    assert reply.status_code == 422
    assert reply.json()["fields"] == {"side": "Choose customers or suppliers"}


def test_the_totals_are_the_books_receivable_and_payable_on_the_chosen_day(api):
    with db.writing() as conn:
        cli.fill_sample(conn)

    for on in [TODAY, PAST]:
        reply = api.get("/api/accounting/balances", params={"on": on.isoformat()})
        books = {account["account"]: account["balance_cents"] for account in reply.json()["accounts"]}
        for side, account in [("customers", "receivable"), ("suppliers", "payable")]:
            assert balances(api, side, on)["total"] == books[account] != "0", (side, on)
