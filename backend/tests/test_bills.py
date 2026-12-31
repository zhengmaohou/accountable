"""Bills through the API: adding, editing, deleting and marking them paid, each rule and
message in BL14, bill numbers unique for one supplier, and who added and last changed each
(BL1 to BL10, BL14 to BL16)."""

from datetime import date, timedelta

import pytest
from accountable import db, users
from accountable.bills import router
from accountable.bills.tables import CATEGORIES, bills
from conftest import LOCAL, NOW, THIS_COMPUTER, TODAY
from fastapi.testclient import TestClient
from sqlalchemy import func, select

BILLS = "/api/bills"
ALEX, DANA, THEO, _ROBIN = users.TEAMMATES
LATER = NOW + timedelta(hours=2)
NOW_TEXT = "2026-10-31T15:00:00Z"
LATER_TEXT = "2026-10-31T17:00:00Z"
TOMORROW = TODAY + timedelta(days=1)
# $1 billion, the most an amount or a tax can be (BL5).
MAX_CENTS = 100_000_000_000
# A mark has nothing to send, but every POST still says it's JSON.
NO_BODY = {"content-type": "application/json"}

SUPPLIER = "Choose a supplier"
NUMBER_BLANK = "Enter the bill number"
NUMBER_LONG = "Keep the bill number to 50 characters or fewer"
TAKEN = "This supplier already has a bill with this number"
BILL_DATE = "Enter the bill date"
DUE_BLANK = "Enter the due date"
DUE_EARLY = "The due date can't be before the bill date"
AMOUNT = "Enter an amount in dollars and cents, such as 49.50"
AMOUNT_LIMIT = "Keep the amount to $1 billion or less"
TAX = "Enter the tax in dollars and cents, such as 4.95"
TAX_LIMIT = "Keep the tax to $1 billion or less"
CATEGORY = "Choose a category"
NOTES_LONG = "Keep the notes to 10,000 characters or fewer"
PAID_BLANK = "Enter the date it was paid"
PAID_FUTURE = "The date paid can't be in the future"


def named(teammate) -> dict:
    return {"id": teammate.id, "name": teammate.name or teammate.email}


def body(supplier: int, **values) -> dict:
    """What the Add form sends for a bill dated October 1, with no due date, tax or notes."""
    return {
        "organization_id": supplier,
        "number": "LS-20418",
        "bill_date": "2026-10-01",
        "amount_cents": 125000,
        "category": "software",
        **values,
    }


def add(api, supplier: int, **values) -> dict:
    reply = api.post(BILLS, json=body(supplier, **values))
    assert reply.status_code == 201, reply.text
    return reply.json()


def error_fields(reply) -> dict[str, str]:
    assert reply.status_code == 422, reply.text
    assert reply.json()["detail"] == "Check the form."
    return reply.json()["fields"]


def who_and_when(reply: dict) -> tuple:
    return reply["created_by"], reply["created_at"], reply["updated_by"], reply["updated_at"]


def how_many() -> int:
    with db.reading() as conn:
        return conn.execute(select(func.count()).select_from(bills)).scalar_one()


def saved(api, bill_id: int) -> dict:
    reply = api.get(f"{BILLS}/{bill_id}")
    assert reply.status_code == 200, reply.text
    return reply.json()


@pytest.fixture
def supplier(make) -> int:
    return make.organization("Lumen Stack")


@pytest.fixture
def later_as(api, sign_in_as):
    """Makes the next requests as this teammate, two hours after the api's own, which are Alex's."""

    def switch(teammate):
        api.app.dependency_overrides[db.utc_now] = lambda: LATER
        return sign_in_as(teammate.id)

    return switch


# Adding, reading, editing and deleting


def test_an_add_gives_the_bill_unpaid_with_its_total_and_who_added_it(api, supplier):
    added = add(api, supplier, tax_cents=11094, notes="Annual plan,\n25 seats")
    assert added == {
        "id": added["id"],
        "organization_id": supplier,
        "organization_name": "Lumen Stack",
        "number": "LS-20418",
        "bill_date": "2026-10-01",
        "due_date": "2026-10-31",
        "amount_cents": 125000,
        "tax_cents": 11094,
        "total_cents": 136094,
        "category": "software",
        "notes": "Annual plan,\n25 seats",
        "paid_on": None,
        "created_at": NOW_TEXT,
        "created_by": named(ALEX),
        "updated_at": NOW_TEXT,
        "updated_by": named(ALEX),
    }
    assert saved(api, added["id"]) == added


def test_a_bill_with_no_tax_or_notes_has_none_and_its_total_is_its_amount(api, supplier):
    added = add(api, supplier, notes="   ")
    assert (added["tax_cents"], added["total_cents"], added["notes"]) == (0, 125000, None)


@pytest.mark.parametrize(
    ("bill_date", "due_date"),
    [
        ("2026-10-01", "2026-10-31"),
        ("2026-10-31", "2026-11-30"),  # Across a month's end.
        ("2027-01-31", "2027-03-02"),  # Thirty days, not a month: February is shorter.
        ("2028-01-30", "2028-02-29"),  # A leap day.
        ("2027-01-30", "2027-03-01"),  # The same day a year on, with no leap day.
        ("2026-12-15", "2027-01-14"),  # Across the turn of a year.
    ],
)
def test_a_bill_added_with_no_due_date_is_due_30_days_after_its_bill_date(api, supplier, bill_date, due_date):
    assert add(api, supplier, bill_date=bill_date)["due_date"] == due_date


def test_a_due_date_sent_is_kept_even_the_bill_date_itself(api, supplier):
    assert add(api, supplier, due_date="2026-12-24")["due_date"] == "2026-12-24"
    assert add(api, supplier, number="LS-2", due_date="2026-10-01")["due_date"] == "2026-10-01"


def test_a_bill_dated_in_the_last_days_there_are_keeps_the_due_date_it_sends(api, supplier):
    # No date comes after December 31, 9999, so 30 days after these can't be worked out, and isn't needed.
    late = add(api, supplier, bill_date="9999-12-02", due_date="9999-12-02")
    last = add(api, supplier, number="LS-2", bill_date="9999-12-31", due_date="9999-12-31")
    assert (late["due_date"], last["due_date"]) == ("9999-12-02", "9999-12-31")


def test_a_bill_dated_too_late_to_be_due_30_days_on_is_asked_for_its_due_date(api, supplier):
    # December 1, 9999 is the last bill date with a day 30 days after it.
    assert add(api, supplier, bill_date="9999-12-01")["due_date"] == "9999-12-31"

    too_late = body(supplier, number="LS-2", bill_date="9999-12-02")
    assert error_fields(api.post(BILLS, json=too_late)) == {"due_date": DUE_BLANK}
    # With the bill's other faults, as any other message is.
    nobodys = {**too_late, "organization_id": supplier + 1000}
    assert error_fields(api.post(BILLS, json=nobodys)) == {"organization_id": SUPPLIER, "due_date": DUE_BLANK}
    assert [bill["bill_date"] for bill in api.get(BILLS).json()] == ["9999-12-01"]


def test_an_edit_changes_only_the_fields_sent_and_records_who_made_it(api, supplier, later_as):
    bill = add(api, supplier, tax_cents=11094, notes="Annual plan")
    edited = later_as(DANA).patch(f"{BILLS}/{bill['id']}", json={"amount_cents": 130000}).json()
    assert edited == {
        **bill,
        "amount_cents": 130000,
        "total_cents": 141094,
        "updated_by": named(DANA),
        "updated_at": LATER_TEXT,
    }
    assert saved(api, bill["id"]) == edited


def test_an_edit_can_change_every_field_a_form_has(api, supplier, make):
    other = make.organization("Signal Yard")
    bill = add(api, supplier, notes="Annual plan")
    sent = {
        "organization_id": other,
        "number": "SY-1042",
        "bill_date": "2026-09-15",
        "due_date": "2026-10-15",
        "amount_cents": 240000,
        "tax_cents": 14400,
        "category": "marketing",
        "notes": None,
    }
    edited = api.patch(f"{BILLS}/{bill['id']}", json=sent).json()
    assert {name: edited[name] for name in sent} == sent
    assert (edited["organization_name"], edited["total_cents"], edited["paid_on"]) == ("Signal Yard", 254400, None)


def test_a_save_that_alters_nothing_isnt_a_change(api, supplier, later_as):
    bill = add(api, supplier, tax_cents=11094, notes="Annual plan")
    same = {name: bill[name] for name in body(supplier)} | {
        "due_date": bill["due_date"],
        "tax_cents": 11094,
        "notes": "Annual plan",
    }
    reply = later_as(DANA).patch(f"{BILLS}/{bill['id']}", json=same).json()
    assert who_and_when(reply) == (named(ALEX), NOW_TEXT, named(ALEX), NOW_TEXT)
    assert later_as(DANA).patch(f"{BILLS}/{bill['id']}", json={}).json() == bill


def test_the_list_holds_every_bill_by_due_date_with_its_suppliers_name_and_its_total(api, supplier, make):
    other = make.organization("Signal Yard")
    last = make.bill(supplier, "LS-3", due_date=date(2026, 11, 20), amount_cents=5000, tax_cents=444, notes="Seats")
    first = make.bill(other, "SY-1", due_date=date(2026, 11, 5), paid_on=date(2026, 11, 2), category="marketing")
    same_day = make.bill(supplier, "LS-2", due_date=date(2026, 11, 5))
    listed = api.get(BILLS).json()
    assert [row["id"] for row in listed] == [first, same_day, last]
    assert listed[0] == {
        "id": first,
        "organization_id": other,
        "organization_name": "Signal Yard",
        "number": "SY-1",
        "bill_date": "2026-10-01",
        "due_date": "2026-11-05",
        "amount_cents": 10000,
        "tax_cents": 0,
        "total_cents": 10000,
        "category": "marketing",
        "notes": None,
        "paid_on": "2026-11-02",
    }
    assert (listed[2]["total_cents"], listed[2]["notes"]) == (5444, "Seats")


def test_one_suppliers_bills_can_be_read_alone(api, supplier, make):
    other = make.organization("Signal Yard")
    nobody = make.organization("Harbor & Pine")
    ours = [make.bill(supplier, "LS-1", due_date=date(2026, 11, 1)), make.bill(supplier, "LS-2")]
    make.bill(other, "SY-1")
    assert [row["id"] for row in api.get(BILLS, params={"organization_id": supplier}).json()] == [ours[1], ours[0]]
    assert api.get(BILLS, params={"organization_id": nobody}).json() == []
    assert api.get(BILLS, params={"organization_id": 999}).json() == []


@pytest.mark.parametrize("organization", ["abc", "0", "-1", "1.5", ""])
def test_a_supplier_that_couldnt_be_one_is_refused_in_this_areas_words(api, organization):
    """The CRM says "Choose an organization" for a field of this name."""
    assert error_fields(api.get(f"{BILLS}?organization_id={organization}")) == {"organization_id": SUPPLIER}


def test_a_missing_bill_is_a_404(api):
    assert api.get(f"{BILLS}/999").status_code == 404
    assert api.patch(f"{BILLS}/999", json={"notes": "x"}).status_code == 404
    assert api.delete(f"{BILLS}/999").status_code == 404
    assert api.post(f"{BILLS}/999/mark-paid", headers=NO_BODY).status_code == 404
    assert api.post(f"{BILLS}/999/mark-unpaid", headers=NO_BODY).status_code == 404


@pytest.mark.parametrize("paid_on", [None, date(2026, 10, 20)])
def test_any_bill_can_be_deleted_paid_or_unpaid(api, supplier, make, paid_on):
    bill = make.bill(supplier, paid_on=paid_on)
    kept = make.bill(supplier, "LS-2")
    assert api.delete(f"{BILLS}/{bill}").status_code == 204
    assert api.get(f"{BILLS}/{bill}").status_code == 404
    assert [row["id"] for row in api.get(BILLS).json()] == [kept]


def test_a_deleted_bills_id_isnt_used_again(api, supplier):
    first = add(api, supplier)
    api.delete(f"{BILLS}/{first['id']}")
    assert add(api, supplier)["id"] > first["id"]


def test_a_body_naming_someone_a_total_or_a_date_paid_changes_nothing(api, supplier):
    planted = {
        "created_by": DANA.id,
        "updated_by": DANA.id,
        "created_at": "2020-01-01T00:00:00Z",
        "number_key": "x",
        "total_cents": 1,
        "organization_name": "Planted",
    }
    added = add(api, supplier, tax_cents=500, paid_on="2026-10-05", **planted)
    assert who_and_when(added) == (named(ALEX), NOW_TEXT, named(ALEX), NOW_TEXT)
    assert (added["total_cents"], added["organization_name"], added["paid_on"]) == (125500, "Lumen Stack", None)

    edited = api.patch(f"{BILLS}/{added['id']}", json=planted).json()
    assert edited == added
    # The key still follows the number, so the number is still taken.
    assert error_fields(api.post(BILLS, json=body(supplier, number="ls-20418"))) == {"number": TAKEN}


# Each rule and message (BL14, BL15)


def test_a_bill_needs_a_supplier_a_number_a_bill_date_an_amount_and_a_category(api):
    assert error_fields(api.post(BILLS, json={})) == {
        "organization_id": SUPPLIER,
        "number": NUMBER_BLANK,
        "bill_date": BILL_DATE,
        "amount_cents": AMOUNT,
        "category": CATEGORY,
    }
    assert how_many() == 0


BAD_VALUES = [
    ("organization_id", None, SUPPLIER),
    ("organization_id", "x", SUPPLIER),
    ("organization_id", 0, SUPPLIER),
    ("organization_id", 999, SUPPLIER),  # No such organization.
    ("number", "", NUMBER_BLANK),
    ("number", "   ", NUMBER_BLANK),
    ("number", None, NUMBER_BLANK),
    ("number", 20418, NUMBER_BLANK),
    ("number", "x" * 51, NUMBER_LONG),
    ("bill_date", None, BILL_DATE),
    ("bill_date", "", BILL_DATE),
    ("bill_date", "last Tuesday", BILL_DATE),
    ("bill_date", "2026-02-30", BILL_DATE),
    ("due_date", None, DUE_BLANK),
    ("due_date", "", DUE_BLANK),
    ("due_date", "soon", DUE_BLANK),
    ("due_date", "2026-09-30", DUE_EARLY),
    ("amount_cents", None, AMOUNT),
    ("amount_cents", -1, AMOUNT),
    ("amount_cents", 49.5, AMOUNT),
    ("amount_cents", 4950.0, AMOUNT),
    ("amount_cents", "4950", AMOUNT),
    ("amount_cents", True, AMOUNT),
    ("amount_cents", MAX_CENTS + 1, AMOUNT_LIMIT),
    ("tax_cents", None, TAX),
    ("tax_cents", -1, TAX),
    ("tax_cents", 4.95, TAX),
    ("tax_cents", "495", TAX),
    ("tax_cents", True, TAX),
    ("tax_cents", MAX_CENTS + 1, TAX_LIMIT),
    ("category", None, CATEGORY),
    ("category", "", CATEGORY),
    ("category", "Software", CATEGORY),
    ("category", "rent", CATEGORY),
    ("category", 3, CATEGORY),
    ("notes", "x" * 10_001, NOTES_LONG),
]


@pytest.mark.parametrize(("field", "value", "message"), BAD_VALUES)
def test_a_bad_value_is_refused_with_its_message_on_an_add_and_on_an_edit(api, supplier, make, field, value, message):
    assert error_fields(api.post(BILLS, json=body(supplier, **{field: value}))) == {field: message}
    assert how_many() == 0

    bill = make.bill(supplier, bill_date=date(2026, 10, 1), due_date=date(2026, 10, 31))
    before = saved(api, bill)
    assert error_fields(api.patch(f"{BILLS}/{bill}", json={field: value})) == {field: message}
    assert saved(api, bill) == before


@pytest.mark.parametrize("field", ["amount_cents", "tax_cents"])
@pytest.mark.parametrize("cents", [0, 1, MAX_CENTS])
def test_an_amount_and_a_tax_from_nothing_to_a_billion_dollars_are_kept_to_the_cent(api, supplier, field, cents):
    added = add(api, supplier, **{field: cents})
    assert saved(api, added["id"])[field] == cents


def test_the_largest_bill_there_can_be_adds_up_exactly(api, supplier):
    assert add(api, supplier, amount_cents=MAX_CENTS, tax_cents=MAX_CENTS)["total_cents"] == 2 * MAX_CENTS


@pytest.mark.parametrize("category", CATEGORIES)
def test_each_of_the_six_categories_can_be_chosen(api, supplier, category):
    assert add(api, supplier, category=category)["category"] == category


def test_the_six_categories_come_in_the_lists_order():
    assert CATEGORIES == ("software", "contractors", "travel", "office", "marketing", "other")


def test_a_number_has_50_characters_at_most_not_counting_spaces_at_the_ends(api, supplier):
    assert add(api, supplier, number="  " + "x" * 50 + "  ")["number"] == "x" * 50


def test_notes_can_run_to_10000_characters_over_several_lines(api, supplier):
    notes = "line\n" * 2000
    assert add(api, supplier, notes=notes + "   ")["notes"] == notes.strip()


def test_every_bad_field_gets_its_message_at_once(api, supplier):
    sent = body(supplier, number=" ", amount_cents=-1, tax_cents=MAX_CENTS + 1, category="rent", due_date="x")
    assert error_fields(api.post(BILLS, json=sent)) == {
        "number": NUMBER_BLANK,
        "amount_cents": AMOUNT,
        "tax_cents": TAX_LIMIT,
        "category": CATEGORY,
        "due_date": DUE_BLANK,
    }
    # And so do the ones only the saved bill can settle.
    sent = body(999, due_date="2026-09-01")
    assert error_fields(api.post(BILLS, json=sent)) == {"organization_id": SUPPLIER, "due_date": DUE_EARLY}


def test_an_edit_is_checked_against_what_is_already_saved(api, supplier, make):
    bill = make.bill(supplier, bill_date=date(2026, 10, 1), due_date=date(2026, 10, 31))
    before = saved(api, bill)
    # Only a later bill date is sent, and the due date already saved is before it.
    assert error_fields(api.patch(f"{BILLS}/{bill}", json={"bill_date": "2026-11-01"})) == {"due_date": DUE_EARLY}
    assert error_fields(api.patch(f"{BILLS}/{bill}", json={"due_date": "2026-09-30"})) == {"due_date": DUE_EARLY}
    assert saved(api, bill) == before

    moved = api.patch(f"{BILLS}/{bill}", json={"bill_date": "2026-11-01", "due_date": "2026-11-01"}).json()
    assert (moved["bill_date"], moved["due_date"]) == ("2026-11-01", "2026-11-01")
    # An edit never moves the due date by itself, whatever happens to the bill date (BL4).
    earlier = api.patch(f"{BILLS}/{bill}", json={"bill_date": "2026-08-01"}).json()
    assert (earlier["bill_date"], earlier["due_date"]) == ("2026-08-01", "2026-11-01")


# Bill numbers (BL3)


@pytest.mark.parametrize(
    ("held", "sent"),
    [
        ("LS-20418", "ls-20418"),
        ("émile-7", "ÉMILE-7"),
        ("Straße 4", "STRASSE 4"),
        ("Café-9", "Café-9"),  # é as one character, then as e and an accent
        ("Café-9", "CAFÉ-9"),
    ],
)
def test_a_number_the_supplier_has_in_any_case_is_refused(api, supplier, held, sent):
    add(api, supplier, number=held)
    reply = api.post(BILLS, json=body(supplier, number=sent))
    assert (reply.status_code, reply.json()) == (422, {"detail": "Check the form.", "fields": {"number": TAKEN}})
    assert how_many() == 1


def test_spaces_at_the_ends_of_a_number_are_dropped_before_the_check(api, supplier):
    add(api, supplier)
    assert error_fields(api.post(BILLS, json=body(supplier, number="  LS-20418  "))) == {"number": TAKEN}
    assert add(api, supplier, number="  LS-20419  ")["number"] == "LS-20419"


def test_two_suppliers_can_each_have_the_same_number(api, supplier, make):
    other = make.organization("Signal Yard")
    add(api, supplier, number="1001")
    assert add(api, other, number="1001")["organization_name"] == "Signal Yard"
    assert how_many() == 2


def test_a_bill_can_change_the_case_of_its_own_number(api, supplier):
    bill = add(api, supplier, number="ls-20418")
    reply = api.patch(f"{BILLS}/{bill['id']}", json={"number": "LS-20418"})
    assert (reply.status_code, reply.json()["number"]) == (200, "LS-20418")
    assert error_fields(api.post(BILLS, json=body(supplier, number="Ls-20418"))) == {"number": TAKEN}


def test_a_bill_cant_take_another_of_its_suppliers_numbers(api, supplier, make):
    make.bill(supplier, "LS-1")
    bill = make.bill(supplier, "LS-2")
    assert error_fields(api.patch(f"{BILLS}/{bill}", json={"number": "ls-1"})) == {"number": TAKEN}
    assert saved(api, bill)["number"] == "LS-2"


def test_a_renumbered_bill_frees_its_old_number(api, supplier):
    bill = add(api, supplier, number="LS-1")
    api.patch(f"{BILLS}/{bill['id']}", json={"number": "LS-2"})
    assert add(api, supplier, number="ls-1")["number"] == "ls-1"
    assert error_fields(api.post(BILLS, json=body(supplier, number="ls-2"))) == {"number": TAKEN}


def test_a_bill_moved_to_another_supplier_is_checked_against_that_suppliers_bills(api, supplier, make):
    other = make.organization("Signal Yard")
    third = make.organization("Tern & Co Design")
    make.bill(other, "1001")
    bill = make.bill(supplier, "1001")
    assert error_fields(api.patch(f"{BILLS}/{bill}", json={"organization_id": other})) == {"number": TAKEN}
    assert saved(api, bill)["organization_id"] == supplier

    moved = api.patch(f"{BILLS}/{bill}", json={"organization_id": third}).json()
    assert (moved["organization_id"], moved["organization_name"]) == (third, "Tern & Co Design")
    # Renumbered on the way, it can go where its old number was taken.
    renumbered = api.patch(f"{BILLS}/{bill}", json={"organization_id": other, "number": "1002"}).json()
    assert (renumbered["organization_id"], renumbered["number"]) == (other, "1002")


@pytest.fixture
def without_the_check(monkeypatch):
    """The check inside the write lock taken out, as if a second save got past it, leaving the unique index."""
    monkeypatch.setattr(router, "_number_problem", lambda *_args: {})


def test_the_database_refuses_an_add_that_gets_past_the_check(api, supplier, make, without_the_check):
    make.bill(supplier, "LS-20418")
    assert error_fields(api.post(BILLS, json=body(supplier, number="ls-20418"))) == {"number": TAKEN}
    assert how_many() == 1
    # The write lock was let go, and the next save goes through.
    assert add(api, supplier, number="LS-20419")["number"] == "LS-20419"


def test_the_database_refuses_an_edit_that_gets_past_the_check(api, supplier, make, without_the_check):
    other = make.organization("Signal Yard")
    make.bill(supplier, "LS-1")
    make.bill(other, "LS-2")
    bill = make.bill(supplier, "LS-2")
    assert error_fields(api.patch(f"{BILLS}/{bill}", json={"number": "ls-1"})) == {"number": TAKEN}
    assert error_fields(api.patch(f"{BILLS}/{bill}", json={"organization_id": other})) == {"number": TAKEN}
    assert (saved(api, bill)["number"], saved(api, bill)["organization_id"]) == ("LS-2", supplier)
    assert api.patch(f"{BILLS}/{bill}", json={"number": "LS-3"}).status_code == 200


def test_a_refusal_by_the_database_for_any_other_reason_is_still_a_crash(api, supplier, monkeypatch):
    """Only a number that's taken gets the message. Here the supplier's check is out, and it doesn't exist."""
    monkeypatch.setattr(router, "_supplier_problem", lambda *_args: {})
    crashing = TestClient(
        api.app, base_url=LOCAL, headers=api.headers, raise_server_exceptions=False, client=THIS_COMPUTER
    )
    assert crashing.post(BILLS, json=body(999)).status_code == 500
    assert how_many() == 0


# Paid and unpaid (BL8, BL9, BL10)


def mark(api, bill_id: int, how: str) -> dict:
    reply = api.post(f"{BILLS}/{bill_id}/mark-{how}", headers=NO_BODY)
    assert reply.status_code == 200, reply.text
    return reply.json()


def test_marking_a_bill_paid_records_the_backends_today_and_who_did_it(api, supplier, later_as):
    bill = add(api, supplier)
    paid = mark(later_as(DANA), bill["id"], "paid")
    assert paid == {**bill, "paid_on": TODAY.isoformat(), "updated_by": named(DANA), "updated_at": LATER_TEXT}
    assert saved(api, bill["id"]) == paid


def test_marking_a_paid_bill_paid_again_changes_nothing(api, supplier, later_as):
    bill = add(api, supplier)
    paid = mark(api, bill["id"], "paid")
    api.app.dependency_overrides[db.local_today] = lambda: TOMORROW
    assert mark(later_as(THEO), bill["id"], "paid") == paid
    assert who_and_when(saved(api, bill["id"])) == (named(ALEX), NOW_TEXT, named(ALEX), NOW_TEXT)


def test_marking_a_bill_unpaid_clears_the_date_paid_and_is_a_change(api, supplier, make, later_as):
    bill = make.bill(supplier, paid_on=date(2026, 10, 20))
    unpaid = mark(later_as(DANA), bill, "unpaid")
    assert (unpaid["paid_on"], unpaid["updated_by"], unpaid["updated_at"]) == (None, named(DANA), LATER_TEXT)
    assert saved(api, bill)["paid_on"] is None


def test_marking_an_unpaid_bill_unpaid_changes_nothing(api, supplier, later_as):
    bill = add(api, supplier)
    assert mark(later_as(DANA), bill["id"], "unpaid") == bill


def test_a_mark_takes_nothing_from_its_body(api, supplier):
    bill = add(api, supplier)
    reply = api.post(f"{BILLS}/{bill['id']}/mark-paid", json={"paid_on": "2020-01-01", "amount_cents": 1})
    assert (reply.json()["paid_on"], reply.json()["amount_cents"]) == (TODAY.isoformat(), 125000)


def test_a_paid_bill_can_be_marked_unpaid_and_paid_again(api, supplier):
    bill = add(api, supplier)
    mark(api, bill["id"], "paid")
    mark(api, bill["id"], "unpaid")
    api.app.dependency_overrides[db.local_today] = lambda: TOMORROW
    assert mark(api, bill["id"], "paid")["paid_on"] == TOMORROW.isoformat()


@pytest.mark.parametrize("paid_on", [TODAY.isoformat(), "2026-10-15", "2026-09-01"])
def test_an_edit_can_set_the_date_paid_to_any_day_up_to_today_even_before_the_bill_date(api, supplier, make, paid_on):
    bill = make.bill(supplier, bill_date=date(2026, 10, 1), paid_on=date(2026, 10, 20))
    assert api.patch(f"{BILLS}/{bill}", json={"paid_on": paid_on}).json()["paid_on"] == paid_on


@pytest.mark.parametrize(
    ("paid_on", "message"),
    [(None, PAID_BLANK), ("", PAID_BLANK), ("x", PAID_BLANK), (TOMORROW.isoformat(), PAID_FUTURE)],
)
def test_the_date_paid_is_never_set_to_nothing_or_to_a_day_in_the_future(api, supplier, make, paid_on, message):
    bill = make.bill(supplier, paid_on=date(2026, 10, 20))
    assert error_fields(api.patch(f"{BILLS}/{bill}", json={"paid_on": paid_on})) == {"paid_on": message}
    assert saved(api, bill)["paid_on"] == "2026-10-20"


def test_an_edit_of_a_paid_bill_leaves_it_paid(api, supplier, make):
    bill = make.bill(supplier, paid_on=date(2026, 10, 20))
    assert api.patch(f"{BILLS}/{bill}", json={"notes": "Paid by card"}).json()["paid_on"] == "2026-10-20"
