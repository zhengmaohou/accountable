"""Invoices through their routes: drafts, issuing, what an issued invoice refuses, what it
shows as, voiding, and the lists (IN1 to IN15, IN25, IN27, IN28). Payments are in test_invoice_payments.py."""

import threading
from datetime import date, datetime, timedelta

import pytest
from accountable import db
from accountable.api import MAX_CENTS
from accountable.crm.tables import deals, organizations
from accountable.invoices import rules
from accountable.invoices.tables import invoice_lines
from accountable.products.tables import name_key, products
from conftest import NOW, TODAY
from fastapi import HTTPException
from invoice_helpers import (
    ALEX_PERSON,
    BILL_TO,
    CHANGED,
    COMPANY,
    DANA,
    DANA_PERSON,
    INVOICES,
    SAVED_AT,
    SUBTOTAL,
    TAX,
    TOTAL,
    Billing,
    Picked,
    add_draft,
    add_issued,
    count,
    error_fields,
    everything,
    issue,
    line,
    ok,
    pay,
    quick,
    read,
    refused,
    set_settings,
    step,
    stored,
)
from sqlalchemy import delete, update

DEAL_MESSAGE = "Choose a won deal"
BILL_TO_BLANK = "Enter who the invoice is for"
BILL_TO_LONG = "Keep Bill to to 8 lines and 500 characters"
NO_LINES = "Add at least one line"
TOO_MANY_LINES = "Keep an invoice to 100 lines or fewer"
DESCRIPTION_BLANK = "Enter a description"
DESCRIPTION_LONG = "Keep the description to one line of 200 characters or fewer"
QUANTITY_MESSAGE = "Enter a whole number from 1 to 1,000,000"
PRICE_MESSAGE = "Enter a price in dollars and cents, such as 49.50"
NOTHING_TO_PAY = "An invoice needs a total above $0.00"
SUBTOTAL_MESSAGE = "Keep the subtotal to $1 trillion or less"
PRODUCT_MESSAGE = "Choose a product from the price list"
ARCHIVED_MESSAGE = "This product is archived. Choose an active one"


@pytest.fixture
def billing(api, make) -> Billing:
    set_settings(**COMPANY)
    return Billing(make)


def set_product(product_id: int, **values) -> None:
    if "name" in values:
        values["name_key"] = name_key(values["name"])
    with db.writing() as conn:
        conn.execute(update(products).where(products.c.id == product_id).values(**values))


def posted(api, billing: Billing, **changes):
    """A draft's save with one thing changed, for the checks on what's sent."""
    body = {"deal_id": billing.deal, "bill_to": BILL_TO, "lines": billing.three_lines(), **changes}
    return api.post(INVOICES, json={name: value for name, value in body.items() if value is not ...})


# A draft (IN3, IN6 to IN11)


def test_a_draft_for_a_won_deal_keeps_its_lines_and_adds_them_up(api, billing):
    draft = add_draft(api, billing)

    lines = draft.pop("lines")
    assert [
        (item["description"], item["quantity"], item["unit_price_cents"], item["amount_cents"]) for item in lines
    ] == [
        ("Standard license", 2, 48000, 96000),
        ("Annual support plan", 1, 360000, 360000),
        ("Extra user seat", 3, 4950, 14850),
    ]
    assert [item["product_id"] for item in lines] == [billing.license, billing.support, billing.seat]
    assert draft == {
        "id": draft["id"],
        "number": None,
        "status": "draft",
        "deal": {"id": billing.deal, "name": "Annual support"},
        "organization": {"id": billing.organization, "name": "Harbor & Pine"},
        "issued_on": None,
        "due_on": None,
        "bill_to": BILL_TO,
        "subtotal_cents": SUBTOTAL,
        "tax_cents": TAX,
        "total_cents": TOTAL,
        "tax_label": "Sales tax",
        "tax_rate": "8.875",
        "paid_cents": 0,
        "balance_cents": None,
        "days_overdue": None,
        "payments": [],
        "created_at": SAVED_AT,
        "created_by": ALEX_PERSON,
        "updated_at": SAVED_AT,
        "updated_by": ALEX_PERSON,
    }
    assert read(api, draft["id"]) == {**draft, "lines": lines}


def test_a_draft_keeps_nothing_that_issuing_gives(api, billing):
    kept = stored(add_draft(api, billing)["id"])
    for blank in (
        "number",
        "issued_on",
        "due_on",
        "company_name",
        "tax_label",
        "tax_rate",
        "subtotal_cents",
        "total_cents",
    ):
        assert kept[blank] is None, blank
    assert kept["status"] == "draft"


def test_sums_come_from_the_lines_whatever_sums_a_request_sends(api, billing):
    lines = [{**item, "amount_cents": 1} for item in billing.three_lines()]
    planted = {"subtotal_cents": 1, "tax_cents": 0, "total_cents": 1, "balance_cents": 1, "paid_cents": 99}
    draft = add_draft(api, billing, lines, status="paid", number="INV-9999", **planted)
    assert (draft["subtotal_cents"], draft["tax_cents"], draft["total_cents"]) == (SUBTOTAL, TAX, TOTAL)
    assert (draft["status"], draft["number"], draft["paid_cents"]) == ("draft", None, 0)
    assert [item["amount_cents"] for item in draft["lines"]] == [96000, 360000, 14850]


@pytest.mark.parametrize("stage", ["new", "qualified", "proposal", "negotiation", "lost"])
def test_a_deal_that_isnt_won_cant_be_invoiced(api, billing, make, stage):
    deal = make.deal("Not won", stage=stage, organization_id=billing.organization)
    assert error_fields(posted(api, billing, deal_id=deal)) == {"deal_id": DEAL_MESSAGE}
    assert count() == 0


@pytest.mark.parametrize("deal_id", [999, None, "7", 0, 1.5, ...], ids=str)
def test_a_deal_that_doesnt_exist_or_isnt_an_id_gets_the_same_message(api, billing, deal_id):
    assert error_fields(posted(api, billing, deal_id=deal_id)) == {"deal_id": DEAL_MESSAGE}
    assert count() == 0


def test_a_won_deal_can_have_any_number_of_invoices(api, billing):
    first, second = add_draft(api, billing), add_draft(api, billing)
    assert first["id"] != second["id"]
    assert first["deal"] == second["deal"]


def test_a_deal_with_no_organization_can_be_invoiced(api, billing):
    billing.deal = billing.won_deal("On its own", organization_id=None, main_contact_id=None)
    assert add_draft(api, billing)["organization"] is None


@pytest.mark.parametrize("bill_to", ["", "   ", "\n\n", None, 7, ...], ids=repr)
def test_bill_to_is_required(api, billing, bill_to):
    assert error_fields(posted(api, billing, bill_to=bill_to)) == {"bill_to": BILL_TO_BLANK}


def test_bill_to_takes_8_lines_and_500_characters(api, billing):
    eight_lines = "\n".join(f"Line {number}" for number in range(1, 9))
    assert add_draft(api, billing, bill_to=eight_lines)["bill_to"] == eight_lines
    five_hundred = "\n".join(["x" * 124] * 4)
    assert len(five_hundred) == 499
    assert add_draft(api, billing, bill_to=five_hundred + "y")["bill_to"] == five_hundred + "y"


@pytest.mark.parametrize(
    "bill_to",
    ["\n".join(f"Line {number}" for number in range(1, 10)), "x" * 501, "a\n\n\n\n\n\n\n\nb"],
    ids=["nine lines", "501 characters", "nine lines with blank ones between"],
)
def test_bill_to_past_either_limit_is_refused(api, billing, bill_to):
    assert error_fields(posted(api, billing, bill_to=bill_to)) == {"bill_to": BILL_TO_LONG}


def test_bill_to_keeps_its_lines_and_loses_the_space_around_it(api, billing):
    typed = "  Harbor & Pine\r\nAttn: Sam Carter\r\n\r\n48 Orchard Row  \n\n"
    assert add_draft(api, billing, bill_to=typed)["bill_to"] == "Harbor & Pine\nAttn: Sam Carter\n\n48 Orchard Row"


@pytest.mark.parametrize("lines", [[], None, "three", {}, ...], ids=repr)
def test_an_invoice_needs_a_line(api, billing, lines):
    assert error_fields(posted(api, billing, lines=lines)) == {"lines": NO_LINES}


@pytest.mark.parametrize("not_a_line", [3, None, "seat"], ids=repr)
def test_a_line_that_isnt_a_line_is_refused_at_the_lines(api, billing, not_a_line):
    """It has no box of its own for a message to go beside, so the reply names the list, as a quote's does."""
    assert error_fields(posted(api, billing, lines=[not_a_line])) == {"lines": NO_LINES}


def test_an_invoice_takes_100_lines_and_no_more(api, billing):
    hundred = [line(billing.seat, f"Seat {number}", 1, 100) for number in range(100)]
    draft = add_draft(api, billing, hundred)
    assert [item["description"] for item in draft["lines"]] == [f"Seat {number}" for number in range(100)]
    assert draft["subtotal_cents"] == 10000

    assert error_fields(posted(api, billing, lines=[*hundred, hundred[0]])) == {"lines": TOO_MANY_LINES}


def with_line(billing: Billing, **changes) -> list[dict]:
    """Three lines, with the second one changed, so a message has to name the right line."""
    lines = billing.three_lines()
    lines[1] = {name: value for name, value in {**lines[1], **changes}.items() if value is not ...}
    return lines


@pytest.mark.parametrize("description", ["", "   ", None, 5, ...], ids=repr)
def test_a_line_needs_a_description(api, billing, description):
    reply = posted(api, billing, lines=with_line(billing, description=description))
    assert error_fields(reply) == {"lines.1.description": DESCRIPTION_BLANK}


@pytest.mark.parametrize("description", ["x" * 201, "Setup\nand training", "Setup\r\nand training"], ids=repr)
def test_a_description_is_one_line_of_200_characters_at_most(api, billing, description):
    reply = posted(api, billing, lines=with_line(billing, description=description))
    assert error_fields(reply) == {"lines.1.description": DESCRIPTION_LONG}


def test_a_description_of_200_characters_is_kept_and_its_ends_trimmed(api, billing):
    draft = add_draft(api, billing, with_line(billing, description=f"  {'x' * 200}  "))
    assert draft["lines"][1]["description"] == "x" * 200


@pytest.mark.parametrize("quantity", [0, -1, 1_000_001, 1.5, 2.0, "2", True, None, ...], ids=repr)
def test_a_quantity_is_a_whole_number_from_1_to_a_million(api, billing, quantity):
    reply = posted(api, billing, lines=with_line(billing, quantity=quantity))
    assert error_fields(reply) == {"lines.1.quantity": QUANTITY_MESSAGE}


def test_a_quantity_at_either_limit_is_kept(api, billing):
    lines = [line(billing.seat, "One", 1, 100), line(billing.seat, "A million", 1_000_000, 100)]
    draft = add_draft(api, billing, lines)
    assert [item["amount_cents"] for item in draft["lines"]] == [100, 100_000_000]


@pytest.mark.parametrize("price", [-1, 49.5, 4950.0, "4950", True, None, MAX_CENTS + 1, ...], ids=repr)
def test_a_unit_price_is_whole_cents_from_nothing_to_a_trillion_dollars(api, billing, price):
    reply = posted(api, billing, lines=with_line(billing, unit_price_cents=price))
    assert error_fields(reply) == {"lines.1.unit_price_cents": PRICE_MESSAGE}


def test_a_line_can_be_at_no_charge_beside_one_that_isnt(api, billing):
    draft = add_draft(api, billing, with_line(billing, unit_price_cents=0))
    assert draft["lines"][1]["amount_cents"] == 0
    assert draft["subtotal_cents"] == 96000 + 14850


def test_every_bad_line_gets_its_own_message(api, billing):
    lines = billing.three_lines()
    lines[0]["quantity"] = 0
    lines[2]["description"] = ""
    lines[2]["unit_price_cents"] = -5
    assert error_fields(posted(api, billing, lines=lines, bill_to="")) == {
        "bill_to": BILL_TO_BLANK,
        "lines.0.quantity": QUANTITY_MESSAGE,
        "lines.2.description": DESCRIPTION_BLANK,
        "lines.2.unit_price_cents": PRICE_MESSAGE,
    }


def test_an_invoice_with_nothing_to_pay_is_refused(api, billing):
    free = [line(billing.seat, "Free seat", 5, 0), line(billing.license, "Free license", 1, 0)]
    assert error_fields(posted(api, billing, lines=free)) == {"lines": NOTHING_TO_PAY}
    assert count() == 0


def test_a_subtotal_of_a_trillion_dollars_is_kept_and_a_cent_more_refused(api, billing):
    draft = add_draft(api, billing, [line(billing.license, "Everything", 1, MAX_CENTS)])
    assert draft["subtotal_cents"] == MAX_CENTS

    over = [line(billing.license, "Everything", 1, MAX_CENTS), line(billing.seat, "And a cent", 1, 1)]
    assert error_fields(posted(api, billing, lines=over)) == {"lines": SUBTOTAL_MESSAGE}
    assert error_fields(api.patch(f"{INVOICES}/{draft['id']}", json={"lines": over})) == {"lines": SUBTOTAL_MESSAGE}


def test_a_line_names_a_product_on_the_price_list(api, billing):
    reply = posted(api, billing, lines=with_line(billing, product_id=9999))
    assert error_fields(reply) == {"lines.1.product_id": PRODUCT_MESSAGE}
    for not_an_id in (None, "4", 0, ...):
        reply = posted(api, billing, lines=with_line(billing, product_id=not_an_id))
        assert error_fields(reply) == {"lines.1.product_id": PRODUCT_MESSAGE}, not_an_id
    assert count() == 0


def test_a_new_line_cant_be_picked_from_an_archived_product(api, billing):
    set_product(billing.support, active=False)
    assert error_fields(posted(api, billing)) == {"lines.1.product_id": ARCHIVED_MESSAGE}
    assert count() == 0


def test_a_line_already_on_the_draft_stays_when_its_product_is_archived_after(api, billing, make):
    draft = add_draft(api, billing)
    set_product(billing.support, active=False)
    retired = make.product("Retired add-on", active=False)

    lines = billing.three_lines()
    lines[1]["quantity"] = 2
    saved = ok(api.patch(f"{INVOICES}/{draft['id']}", json={"lines": [*lines, lines[1]]}))
    assert [item["product_id"] for item in saved["lines"]].count(billing.support) == 2

    reply = api.patch(f"{INVOICES}/{draft['id']}", json={"lines": [*lines, line(retired, "Retired add-on")]})
    assert error_fields(reply) == {"lines.3.product_id": ARCHIVED_MESSAGE}
    assert len(read(api, draft["id"])["lines"]) == 4


def test_a_line_keeps_what_it_was_given_when_its_product_changes_after(api, billing):
    draft = add_draft(api, billing)
    set_product(billing.license, name="Renamed license", unit_price_cents=99900)
    set_product(billing.support, active=False)

    after = read(api, draft["id"])
    assert after["lines"] == draft["lines"]
    assert after["total_cents"] == TOTAL


def test_one_product_can_be_on_several_lines_which_stay_in_the_order_given(api, billing):
    lines = [
        line(billing.seat, "Seats for the warehouse", 3, 4950),
        line(billing.license, "Licenses", 1, 48000),
        line(billing.seat, "Seats for the office", 2, 4000),
    ]
    draft = add_draft(api, billing, lines)
    assert [(item["description"], item["product_id"]) for item in draft["lines"]] == [
        ("Seats for the warehouse", billing.seat),
        ("Licenses", billing.license),
        ("Seats for the office", billing.seat),
    ]


def test_a_drafts_tax_follows_the_settings_as_they_are_when_its_read(api, billing):
    draft = add_draft(api, billing)
    set_settings(tax_rate=5000, tax_label="VAT")
    after = read(api, draft["id"])
    assert (after["tax_label"], after["tax_rate"]) == ("VAT", "5")
    assert (after["subtotal_cents"], after["tax_cents"], after["total_cents"]) == (SUBTOTAL, 23543, SUBTOTAL + 23543)

    set_settings(tax_rate=0, tax_label=None)
    after = read(api, draft["id"])
    assert (after["tax_label"], after["tax_rate"], after["tax_cents"], after["total_cents"]) == (None, "0", 0, SUBTOTAL)


def test_saving_a_draft_changes_its_bill_to_or_replaces_its_lines_whole(api, billing):
    draft = add_draft(api, billing)
    address = f"{INVOICES}/{draft['id']}"

    renamed = ok(api.patch(address, json={"bill_to": "Harbor & Pine\n48 Orchard Row"}))
    assert renamed["bill_to"] == "Harbor & Pine\n48 Orchard Row"
    assert renamed["lines"] == draft["lines"]

    one_line = ok(api.patch(address, json={"lines": [line(billing.seat, "Just a seat", 2, 5000)]}))
    assert [(item["description"], item["amount_cents"]) for item in one_line["lines"]] == [("Just a seat", 10000)]
    assert (one_line["bill_to"], one_line["subtotal_cents"]) == ("Harbor & Pine\n48 Orchard Row", 10000)
    assert count(invoice_lines) == 1


def test_a_drafts_deal_is_fixed_once_its_saved(api, billing):
    draft = add_draft(api, billing)
    other = billing.won_deal("Another deal")
    saved = ok(api.patch(f"{INVOICES}/{draft['id']}", json={"deal_id": other, "bill_to": "Someone else"}))
    assert saved["deal"] == {"id": billing.deal, "name": "Annual support"}


def test_saving_a_draft_checks_what_its_sent_as_adding_one_does(api, billing):
    draft = add_draft(api, billing)
    address = f"{INVOICES}/{draft['id']}"
    assert error_fields(api.patch(address, json={"bill_to": " "})) == {"bill_to": BILL_TO_BLANK}
    assert error_fields(api.patch(address, json={"lines": []})) == {"lines": NO_LINES}
    assert error_fields(api.patch(address, json={"lines": with_line(billing, quantity=0)})) == {
        "lines.1.quantity": QUANTITY_MESSAGE
    }
    assert read(api, draft["id"]) == draft


def test_a_save_records_who_made_it_and_one_that_alters_nothing_isnt_a_change(api, billing, sign_in_as, local_app):
    draft = add_draft(api, billing)
    address = f"{INVOICES}/{draft['id']}"
    local_app.dependency_overrides[db.utc_now] = lambda: datetime(2026, 11, 2, 9, 30)
    as_dana = sign_in_as(DANA.id)

    same = ok(as_dana.patch(address, json={"bill_to": BILL_TO, "lines": billing.three_lines()}))
    assert (same["updated_by"], same["updated_at"]) == (ALEX_PERSON, SAVED_AT)
    assert [item["id"] for item in same["lines"]] == [item["id"] for item in draft["lines"]]

    changed = ok(as_dana.patch(address, json={"lines": with_line(billing, quantity=4)}))
    assert (changed["updated_by"], changed["updated_at"]) == (DANA_PERSON, "2026-11-02T09:30:00Z")
    assert (changed["created_by"], changed["created_at"]) == (ALEX_PERSON, SAVED_AT)


def test_who_added_a_draft_comes_from_the_token_never_the_body(api, billing):
    draft = add_draft(api, billing, created_by=DANA.id, updated_by=DANA.id)
    assert (draft["created_by"], draft["updated_by"]) == (ALEX_PERSON, ALEX_PERSON)


def test_deleting_a_draft_takes_its_lines_and_leaves_no_trace(api, billing):
    draft = add_draft(api, billing)
    reply = api.delete(f"{INVOICES}/{draft['id']}")
    assert (reply.status_code, reply.content) == (204, b"")
    assert api.get(f"{INVOICES}/{draft['id']}").status_code == 404
    assert (count(), count(invoice_lines)) == (0, 0)


def test_an_invoice_that_doesnt_exist_is_missing_whatever_is_asked_of_it(api, billing):
    missing = f"{INVOICES}/999"
    replies = [
        api.get(missing),
        api.patch(missing, json={"bill_to": "Anyone"}),
        api.delete(missing),
        step(api, 999, "issue"),
        step(api, 999, "void"),
    ]
    assert [(reply.status_code, reply.json()) for reply in replies] == [(404, {"detail": "Invoice not found"})] * 5


def test_a_refused_draft_saves_nothing(api, billing):
    before = everything()
    posted(api, billing, bill_to="")
    posted(api, billing, lines=with_line(billing, product_id=9999))
    assert everything() == before


def test_a_deal_or_an_organization_can_change_after_and_the_draft_follows(api, billing):
    draft = add_draft(api, billing)
    with db.writing() as conn:
        conn.execute(update(deals).where(deals.c.id == billing.deal).values(name="Support, renamed"))
        conn.execute(update(organizations).values(name="Harbor, Pine & Co"))
    after = read(api, draft["id"])
    assert after["deal"]["name"] == "Support, renamed"
    assert after["organization"]["name"] == "Harbor, Pine & Co"
    assert after["bill_to"] == BILL_TO


# Issuing (IN12, IN13)

ALREADY_ISSUED = "This invoice has already been issued."
NO_COMPANY_NAME = "Enter the company name in Company settings before issuing an invoice."


def on(local_app, day: date) -> None:
    local_app.dependency_overrides[db.local_today] = lambda: day


def test_issuing_gives_the_number_the_dates_and_what_the_invoice_owes(api, billing):
    draft = add_draft(api, billing)
    issued = issue(api, draft["id"])
    assert issued == {
        **draft,
        "number": "INV-0001",
        "status": "issued",
        "issued_on": "2026-10-31",
        "due_on": "2026-11-30",
        "balance_cents": TOTAL,
    }
    assert read(api, draft["id"]) == issued


def test_an_issued_invoice_keeps_the_company_and_the_tax_as_they_were(api, billing):
    kept = stored(add_issued(api, billing)["id"])
    assert {name: kept[name] for name in ("company_name", "company_address", "company_email", "company_phone")} == {
        "company_name": "Plainsong Systems",
        "company_address": "48 Orchard Row, Suite 210\nBrooklyn, NY 11201",
        "company_email": "accounts@plainsong.example",
        "company_phone": "(718) 555-0142",
    }
    assert (kept["tax_label"], kept["tax_rate"]) == ("Sales tax", 8875)
    assert (kept["subtotal_cents"], kept["tax_cents"], kept["total_cents"]) == (SUBTOTAL, TAX, TOTAL)
    assert (kept["status"], kept["number"], kept["issued_on"], kept["due_on"]) == (
        "issued",
        "INV-0001",
        date(2026, 10, 31),
        date(2026, 11, 30),
    )


def test_a_company_with_only_a_name_issues_with_the_rest_blank(api, billing):
    set_settings(address=None, email=None, phone=None, tax_label=None, tax_rate=0)
    issued = add_issued(api, billing)
    kept = stored(issued["id"])
    assert (kept["company_address"], kept["company_email"], kept["company_phone"], kept["tax_label"]) == (None,) * 4
    assert (issued["tax_rate"], issued["tax_cents"], issued["total_cents"]) == ("0", 0, SUBTOTAL)


@pytest.mark.parametrize(
    "terms, today, due",
    [
        (30, date(2026, 10, 31), "2026-11-30"),
        (0, date(2026, 10, 31), "2026-10-31"),
        (30, date(2027, 1, 31), "2027-03-02"),  # Past a month's end.
        (30, date(2026, 12, 15), "2027-01-14"),  # Across a year's end.
        (365, date(2028, 2, 29), "2029-02-28"),
    ],
    ids=str,
)
def test_the_due_date_is_the_issue_date_plus_the_payment_terms(api, billing, local_app, terms, today, due):
    set_settings(payment_terms_days=terms)
    on(local_app, today)
    issued = add_issued(api, billing)
    assert (issued["issued_on"], issued["due_on"]) == (today.isoformat(), due)


def test_numbers_count_up_with_the_prefix_as_it_is_when_each_is_taken(api, billing):
    first, second = add_issued(api, billing), add_issued(api, billing)
    set_settings(invoice_prefix="BILL-")
    third = add_issued(api, billing)
    assert [first["number"], second["number"], third["number"]] == ["INV-0001", "INV-0002", "BILL-0003"]
    assert [read(api, first["id"])["number"], read(api, second["id"])["number"]] == ["INV-0001", "INV-0002"]


def test_a_draft_never_has_a_number_and_deleting_one_leaves_no_gap(api, billing):
    first, second = add_draft(api, billing), add_draft(api, billing)
    assert (first["number"], second["number"]) == (None, None)
    api.delete(f"{INVOICES}/{first['id']}")
    assert issue(api, second["id"])["number"] == "INV-0001"


def test_what_an_issued_invoice_says_never_changes_after(api, billing):
    issued = add_issued(api, billing)
    set_settings(company_name="Renamed Ltd", address="Elsewhere", tax_rate=5000, tax_label="VAT", invoice_prefix="X-")
    set_product(billing.license, name="Renamed license")
    with db.writing() as conn:
        conn.execute(update(products).values(unit_price_cents=1, active=False))
        conn.execute(update(deals).where(deals.c.id == billing.deal).values(name="Renamed deal", stage="lost"))
    before = stored(issued["id"])

    after = read(api, issued["id"])

    said = ("number", "issued_on", "due_on", "bill_to", "lines", "subtotal_cents", "tax_cents", "total_cents")
    assert {name: after[name] for name in said} == {name: issued[name] for name in said}
    assert (after["tax_label"], after["tax_rate"]) == ("Sales tax", "8.875")
    assert stored(issued["id"]) == before


def test_issuing_needs_a_saved_company_name(api, billing):
    set_settings(company_name=None)
    draft = add_draft(api, billing)
    before = everything()

    assert refused(step(api, draft["id"], "issue")) == NO_COMPANY_NAME
    assert everything() == before

    set_settings(company_name="Plainsong Systems")
    assert issue(api, draft["id"])["number"] == "INV-0001"


def test_a_failed_issue_gives_its_number_back_and_leaves_a_draft(api, billing, monkeypatch):
    draft = add_draft(api, billing)

    taken: list[str] = []
    take_number = rules.documents.take_number

    def takes_and_notes(conn, kind):
        taken.append(take_number(conn, kind))
        return taken[-1]

    def fails(*_args, **_kwargs):
        raise RuntimeError("The invoice couldn't be saved")

    # The save fails after the number is taken, which is the moment that could lose one.
    with monkeypatch.context() as patch:
        patch.setattr(rules.documents, "take_number", takes_and_notes)
        patch.setattr(rules, "_alter", fails)
        with pytest.raises(RuntimeError):
            step(api, draft["id"], "issue")

    assert taken == ["INV-0001"]
    assert stored(draft["id"])["status"] == "draft"
    assert issue(api, draft["id"])["number"] == "INV-0001"


def issue_directly(invoice_id: int) -> str | None:
    """As the route does it, for threads: one transaction under the write lock."""
    try:
        with db.writing() as conn:
            return rules.issue(conn, invoice_id, today=TODAY, user_id=None, now=NOW)
    except HTTPException:
        return None


def at_once(*work) -> list:
    results: list = []
    threads = [threading.Thread(target=lambda job=job: results.append(job())) for job in work]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    return results


def test_twenty_issued_at_the_same_moment_get_twenty_numbers_with_no_gaps_or_repeats(api, billing):
    seat = Picked(**line(billing.seat, "Seat", 1, 4950))
    # The drafts go in with one save, which keeps the test quick. Each is then issued in a save of its own.
    with db.writing() as conn:
        drafts = [
            rules.add_draft(conn, deal_id=billing.deal, bill_to=BILL_TO, lines=[seat], user_id=None, now=NOW)
            for _ in range(20)
        ]
    numbers = at_once(*[lambda draft=draft: issue_directly(draft) for draft in drafts])
    assert sorted(numbers) == [f"INV-{number:04d}" for number in range(1, 21)]


def test_one_draft_issued_twice_at_the_same_moment_takes_one_number(api, billing):
    draft = add_draft(api, billing)["id"]
    numbers = at_once(lambda: issue_directly(draft), lambda: issue_directly(draft))
    assert sorted(numbers, key=str) == ["INV-0001", None]
    assert add_issued(api, billing)["number"] == "INV-0002"


def test_a_draft_still_issues_after_its_deal_leaves_won_or_loses_its_organization(api, billing):
    draft = add_draft(api, billing)
    with db.writing() as conn:
        conn.execute(update(deals).where(deals.c.id == billing.deal).values(stage="lost"))
        conn.execute(delete(organizations).where(organizations.c.id == billing.organization))

    issued = issue(api, draft["id"])
    assert (issued["status"], issued["organization"], issued["bill_to"]) == ("issued", None, BILL_TO)


# What an issued invoice refuses (IN14)


@pytest.fixture
def others(api, billing) -> dict[str, int]:
    """One invoice in each status that isn't a draft."""
    return {status: quick(billing, status) for status in ("issued", "paid", "void")}


@pytest.mark.parametrize("status", ["issued", "paid", "void"])
def test_only_a_draft_can_be_changed_or_deleted(api, billing, others, status):
    address = f"{INVOICES}/{others[status]}"
    before = everything()

    assert refused(api.patch(address, json={"bill_to": "Someone else"})) == CHANGED
    assert refused(api.patch(address, json={"lines": [line(billing.seat, "Seat", 1, 1)]})) == CHANGED
    assert refused(api.patch(address, json={})) == CHANGED
    assert refused(api.delete(address)) == CHANGED
    assert refused(step(api, others[status], "issue")) == ALREADY_ISSUED

    assert everything() == before


# What an invoice shows as (IN2)

DAY = timedelta(days=1)


@pytest.mark.parametrize(
    "status, due, paid, shown",
    [
        ("draft", None, 0, "draft"),
        ("issued", TODAY + DAY, 0, "issued"),
        ("issued", TODAY, 0, "issued"),  # Due today isn't overdue.
        ("issued", TODAY - DAY, 0, "overdue"),
        ("issued", TODAY + DAY, 500, "part_paid"),
        ("issued", TODAY, 500, "part_paid"),
        ("issued", TODAY - DAY, 500, "overdue"),  # Overdue whether or not some of it is paid.
        ("paid", TODAY - 30 * DAY, 1000, "paid"),
        ("void", TODAY - 30 * DAY, 0, "void"),
    ],
)
def test_what_an_invoice_shows_as(status, due, paid, shown):
    assert rules.shows_as(status, due, paid, TODAY) == shown


def test_an_invoice_turns_overdue_overnight_with_nobody_touching_it(api, billing, local_app):
    set_settings(payment_terms_days=0)
    issued = add_issued(api, billing)
    assert (issued["status"], issued["days_overdue"]) == ("issued", None)
    before = stored(issued["id"])

    on(local_app, date(2026, 11, 1))
    assert (read(api, issued["id"])["status"], read(api, issued["id"])["days_overdue"]) == ("overdue", 1)
    assert [row["status"] for row in ok(api.get(INVOICES))] == ["overdue"]

    on(local_app, date(2026, 11, 12))
    assert read(api, issued["id"])["days_overdue"] == 12
    assert stored(issued["id"]) == before


def test_a_part_paid_invoice_shows_as_part_paid_until_its_due_date_passes(api, billing, local_app):
    issued = add_issued(api, billing)
    ok(pay(api, issued["id"], 10000), 201)
    assert read(api, issued["id"])["status"] == "part_paid"

    on(local_app, date(2026, 11, 30))
    assert read(api, issued["id"])["status"] == "part_paid"
    on(local_app, date(2026, 12, 1))
    assert (read(api, issued["id"])["status"], read(api, issued["id"])["days_overdue"]) == ("overdue", 1)


def test_a_paid_or_void_invoice_is_never_overdue(api, billing, others, local_app):
    on(local_app, date(2027, 6, 1))
    assert {name: read(api, invoice)["status"] for name, invoice in others.items()} == {
        "issued": "overdue",
        "paid": "paid",
        "void": "void",
    }


# Voiding (IN15)

HAS_PAYMENTS = "This invoice has payments, so it can't be voided."
ONLY_ISSUED = "Only an issued invoice can be voided."


def test_voiding_keeps_the_number_and_owes_nothing(api, billing):
    issued = add_issued(api, billing)
    void = ok(step(api, issued["id"], "void"))
    assert void == {**issued, "status": "void", "balance_cents": None}
    assert stored(issued["id"])["number"] == "INV-0001"
    assert add_issued(api, billing)["number"] == "INV-0002"


def test_an_overdue_invoice_can_be_voided(api, billing, local_app):
    issued = add_issued(api, billing)
    on(local_app, date(2027, 1, 1))
    assert read(api, issued["id"])["status"] == "overdue"
    assert ok(step(api, issued["id"], "void"))["status"] == "void"


def test_an_invoice_with_payments_cant_be_voided_until_theyre_deleted(api, billing):
    issued = add_issued(api, billing)
    payment = ok(pay(api, issued["id"], 10000), 201)["payments"][0]
    before = everything()

    assert refused(step(api, issued["id"], "void")) == HAS_PAYMENTS
    assert everything() == before

    assert api.delete(f"{INVOICES}/{issued['id']}/payments/{payment['id']}").status_code == 200
    assert ok(step(api, issued["id"], "void"))["status"] == "void"


def test_a_draft_a_paid_and_a_void_invoice_cant_be_voided(api, billing, others):
    draft = add_draft(api, billing)["id"]
    before = everything()
    for invoice in (draft, others["paid"], others["void"]):
        assert refused(step(api, invoice, "void")) == ONLY_ISSUED
    assert everything() == before


# Who (IN5)


def test_issuing_and_voiding_are_changes_by_whoever_does_them(api, billing, sign_in_as, local_app):
    draft = add_draft(api, billing)
    local_app.dependency_overrides[db.utc_now] = lambda: datetime(2026, 11, 2, 9, 30)
    as_dana = sign_in_as(DANA.id)

    issued = issue(as_dana, draft["id"])
    assert (issued["created_by"], issued["updated_by"], issued["updated_at"]) == (
        ALEX_PERSON,
        DANA_PERSON,
        "2026-11-02T09:30:00Z",
    )

    local_app.dependency_overrides[db.utc_now] = lambda: datetime(2026, 11, 3, 10, 0)
    void = ok(step(sign_in_as(ALEX_PERSON["id"]), draft["id"], "void"))
    assert (void["updated_by"], void["updated_at"]) == (ALEX_PERSON, "2026-11-03T10:00:00Z")


# The lists (IN25, IN27, IN28)


def test_the_list_has_every_invoice_newest_first_with_what_it_shows_as_and_owes(api, billing, others):
    draft = add_draft(api, billing)
    ok(pay(api, others["issued"], 12638), 201)

    listed = ok(api.get(INVOICES))

    assert [row["id"] for row in listed] == [draft["id"], others["void"], others["paid"], others["issued"]]
    assert [
        (row["number"], row["status"], row["total_cents"], row["paid_cents"], row["balance_cents"]) for row in listed
    ] == [
        (None, "draft", TOTAL, 0, None),
        ("INV-0003", "void", TOTAL, 0, None),
        ("INV-0002", "paid", TOTAL, TOTAL, 0),
        ("INV-0001", "part_paid", TOTAL, 12638, 500000),
    ]
    assert listed[0] == {
        "id": draft["id"],
        "number": None,
        "status": "draft",
        "deal": {"id": billing.deal, "name": "Annual support"},
        "organization": {"id": billing.organization, "name": "Harbor & Pine"},
        "issued_on": None,
        "due_on": None,
        "total_cents": TOTAL,
        "paid_cents": 0,
        "balance_cents": None,
    }
    assert (listed[3]["issued_on"], listed[3]["due_on"]) == ("2026-10-31", "2026-11-30")


def test_a_drafts_total_in_the_list_is_at_the_rate_as_it_is_now(api, billing):
    add_draft(api, billing)
    set_settings(tax_rate=0)
    assert [row["total_cents"] for row in ok(api.get(INVOICES))] == [SUBTOTAL]


def test_the_list_can_be_one_deals_or_one_organizations(api, billing, make):
    first = add_draft(api, billing)["id"]
    elsewhere = make.organization("Fernhill Veterinary")
    billing.deal = billing.won_deal("Phone system", organization_id=elsewhere)
    second, third = add_draft(api, billing)["id"], add_draft(api, billing)["id"]

    def ids(query: str) -> list[int]:
        return [row["id"] for row in ok(api.get(f"{INVOICES}?{query}"))]

    assert ids(f"deal_id={billing.deal}") == [third, second]
    assert ids(f"organization_id={billing.organization}") == [first]
    assert ids(f"organization_id={elsewhere}") == [third, second]
    assert ids(f"deal_id={billing.deal}&organization_id={billing.organization}") == []
    assert ids("deal_id=999") == []
    assert ids("organization_id=999") == []


def test_an_invoice_is_listed_under_its_deals_organization_as_it_is_today(api, billing, make):
    issued = add_issued(api, billing)
    elsewhere = make.organization("Fernhill Veterinary")
    with db.writing() as conn:
        conn.execute(update(deals).where(deals.c.id == billing.deal).values(organization_id=elsewhere))

    assert ok(api.get(f"{INVOICES}?organization_id={billing.organization}")) == []
    [moved] = ok(api.get(f"{INVOICES}?organization_id={elsewhere}"))
    assert moved["organization"] == {"id": elsewhere, "name": "Fernhill Veterinary"}
    assert read(api, issued["id"])["bill_to"] == BILL_TO


@pytest.mark.parametrize("query", ["deal_id=0", "deal_id=abc", "organization_id=-1", "deal_id=99999999999"])
def test_a_filter_that_cant_be_an_id_is_refused(api, billing, query):
    assert api.get(f"{INVOICES}?{query}").status_code == 422


def test_with_no_invoices_the_list_is_empty(api, billing):
    assert ok(api.get(INVOICES)) == []


# An invoice holds its deal (IN4, D4)


def test_a_deal_with_invoices_cant_be_deleted_until_its_drafts_are(api, billing):
    first, second = add_draft(api, billing)["id"], add_draft(api, billing)["id"]
    deal = f"/api/deals/{billing.deal}"

    assert ok(api.get(f"{deal}/delete-impact"))["held_by"] == [{"noun": "invoice", "count": 2}]
    assert refused(api.delete(deal)) == "This deal has 2 invoices, so it can't be deleted."

    api.delete(f"{INVOICES}/{first}")
    assert refused(api.delete(deal)) == "This deal has 1 invoice, so it can't be deleted."

    api.delete(f"{INVOICES}/{second}")
    assert api.delete(deal).status_code == 204


def test_a_void_invoice_holds_its_deal_for_good(api, billing, others):
    assert refused(api.delete(f"/api/deals/{billing.deal}")) == "This deal has 3 invoices, so it can't be deleted."


def test_an_organization_with_invoices_on_its_deals_still_deletes(api, billing):
    issued = add_issued(api, billing)
    assert ok(api.get(f"/api/organizations/{billing.organization}/delete-impact"))["held_by"] == []
    assert api.delete(f"/api/organizations/{billing.organization}").status_code == 204
    after = read(api, issued["id"])
    assert (after["organization"], after["bill_to"], after["deal"]["id"]) == (None, BILL_TO, billing.deal)
