"""Payments against an issued invoice, and its balance (IN16 to IN18)."""

import threading
from datetime import date, datetime

import pytest
from accountable import db
from accountable.api import FieldError
from accountable.invoices import rules
from accountable.invoices.tables import invoice_payments
from conftest import NOW, TODAY
from invoice_helpers import (
    ALEX_PERSON,
    COMPANY,
    DANA,
    DANA_PERSON,
    INVOICES,
    SAVED_AT,
    TOTAL,
    Billing,
    add_draft,
    add_issued,
    count,
    error_fields,
    everything,
    ok,
    pay,
    quick,
    read,
    refused,
    set_settings,
    step,
    stored,
)

DATE_BLANK = "Enter a date"
DATE_FUTURE = "A payment can't be dated in the future"
AMOUNT_MESSAGE = "Enter an amount in dollars and cents, such as 49.50"
AMOUNT_ZERO = "Enter an amount above $0.00"
METHOD_MESSAGE = "Choose how it was paid"
NOT_ISSUED = "Issue the invoice before recording a payment."
NOTHING_LEFT = "This invoice has nothing left to pay."


@pytest.fixture
def billing(api, make) -> Billing:
    set_settings(**COMPANY)
    return Billing(make)


@pytest.fixture
def issued(api, billing) -> int:
    """An issued invoice for $5,126.38, due on Nov 30."""
    return quick(billing)


def sums(invoice: dict) -> tuple[str, int, int | None]:
    return (invoice["status"], invoice["paid_cents"], invoice["balance_cents"])


def test_a_part_payment_brings_the_balance_down_and_is_kept_as_recorded(api, issued):
    paid = ok(pay(api, issued, 80000, paid_on="2026-10-28", method="check", reference="  Check 1042 "), 201)

    assert sums(paid) == ("part_paid", 80000, TOTAL - 80000)
    [payment] = paid["payments"]
    assert payment == {
        "id": payment["id"],
        "paid_on": "2026-10-28",
        "amount_cents": 80000,
        "method": "check",
        "reference": "Check 1042",
        "created_at": SAVED_AT,
        "created_by": ALEX_PERSON,
    }
    assert read(api, issued) == paid
    assert stored(issued)["status"] == "issued"


def test_a_payment_in_full_makes_the_invoice_paid_in_the_same_save(api, issued):
    paid = ok(pay(api, issued, TOTAL), 201)
    assert sums(paid) == ("paid", TOTAL, 0)
    assert stored(issued)["status"] == "paid"


def test_several_payments_that_reach_the_total_make_it_paid(api, issued):
    assert sums(ok(pay(api, issued, 200000), 201)) == ("part_paid", 200000, TOTAL - 200000)
    assert sums(ok(pay(api, issued, 300000), 201)) == ("part_paid", 500000, 12638)
    assert sums(ok(pay(api, issued, 12638), 201)) == ("paid", TOTAL, 0)


def test_payments_are_listed_newest_first(api, issued):
    for day, amount in (("2026-10-20", 100), ("2026-10-31", 200), ("2026-10-25", 300), ("2026-10-31", 400)):
        ok(pay(api, issued, amount, paid_on=day), 201)
    assert [payment["amount_cents"] for payment in read(api, issued)["payments"]] == [400, 200, 300, 100]


@pytest.mark.parametrize("method", ["bank_transfer", "card", "check", "cash", "other"])
def test_each_method_is_kept(api, issued, method):
    assert ok(pay(api, issued, 100, method=method), 201)["payments"][0]["method"] == method


@pytest.mark.parametrize("method", ["", "Bank transfer", "bitcoin", None, 3, ...], ids=repr)
def test_a_method_that_isnt_one_of_the_five_is_refused(api, issued, method):
    assert error_fields(pay(api, issued, 100, method=method)) == {"method": METHOD_MESSAGE}


@pytest.mark.parametrize("reference", ["", "   ", None, ...], ids=repr)
def test_the_reference_is_optional(api, issued, reference):
    assert ok(pay(api, issued, 100, reference=reference), 201)["payments"][0]["reference"] is None


def test_a_reference_takes_200_characters_and_no_more(api, issued):
    assert ok(pay(api, issued, 100, reference="x" * 200), 201)["payments"][0]["reference"] == "x" * 200
    refusal = error_fields(pay(api, issued, 100, reference="x" * 201))
    assert refusal == {"reference": "Keep the reference to 200 characters or fewer"}


def test_more_than_is_owed_is_refused_naming_whats_still_owed(api, issued):
    assert error_fields(pay(api, issued, TOTAL + 1)) == {"amount_cents": "That's more than the $5,126.38 still owed"}
    ok(pay(api, issued, 392638), 201)
    assert error_fields(pay(api, issued, 120001)) == {"amount_cents": "That's more than the $1,200.00 still owed"}
    assert sums(read(api, issued)) == ("part_paid", 392638, 120000)
    assert count(invoice_payments) == 1


@pytest.mark.parametrize("amount", [0, -1, -80000], ids=str)
def test_nothing_or_less_is_refused(api, issued, amount):
    assert error_fields(pay(api, issued, amount)) == {"amount_cents": AMOUNT_ZERO}
    assert count(invoice_payments) == 0


@pytest.mark.parametrize("amount", [800.5, 800.0, "80000", True, None, [80000], 10**30, ...], ids=repr)
def test_an_amount_that_isnt_whole_cents_is_refused(api, issued, amount):
    expected = "That's more than the $5,126.38 still owed" if amount == 10**30 else AMOUNT_MESSAGE
    assert error_fields(pay(api, issued, amount)) == {"amount_cents": expected}
    assert count(invoice_payments) == 0


def test_a_payment_cant_be_dated_in_the_future(api, issued):
    assert error_fields(pay(api, issued, 100, paid_on="2026-11-01")) == {"paid_on": DATE_FUTURE}
    assert count(invoice_payments) == 0
    ok(pay(api, issued, 100, paid_on="2026-10-31"), 201)


def test_a_payment_can_be_dated_before_the_invoice_was_issued(api, issued):
    paid = ok(pay(api, issued, 100, paid_on="2026-09-15"), 201)
    assert paid["payments"][0]["paid_on"] == "2026-09-15"


@pytest.mark.parametrize("day", ["", "yesterday", "31/10/2026", "2026-02-30", None, ...], ids=repr)
def test_a_payment_needs_a_real_date(api, issued, day):
    assert error_fields(pay(api, issued, 100, paid_on=day)) == {"paid_on": DATE_BLANK}


def test_every_bad_field_gets_its_own_message(api, issued):
    reply = pay(api, issued, 0, paid_on="", method="iou", reference="x" * 201)
    assert error_fields(reply) == {
        "paid_on": DATE_BLANK,
        "amount_cents": AMOUNT_ZERO,
        "method": METHOD_MESSAGE,
        "reference": "Keep the reference to 200 characters or fewer",
    }


def test_a_draft_takes_no_payments(api, billing):
    draft = add_draft(api, billing)["id"]
    assert refused(pay(api, draft, 100)) == NOT_ISSUED
    assert count(invoice_payments) == 0


def test_a_paid_or_a_void_invoice_takes_no_payments(api, billing, issued):
    ok(pay(api, issued, TOTAL), 201)
    void = add_issued(api, billing)["id"]
    ok(step(api, void, "void"))
    before = everything()

    assert refused(pay(api, issued, 1)) == NOTHING_LEFT
    assert refused(pay(api, void, 1)) == NOTHING_LEFT
    assert everything() == before


def test_a_payment_on_an_invoice_that_doesnt_exist_is_missing(api, billing):
    reply = pay(api, 999, 100)
    assert (reply.status_code, reply.json()) == (404, {"detail": "Invoice not found"})


def pay_directly(invoice_id: int, amount_cents: int) -> bool:
    """As the route does it, for threads: one transaction under the write lock."""
    try:
        with db.writing() as conn:
            rules.record_payment(
                conn,
                invoice_id,
                paid_on=TODAY,
                amount_cents=amount_cents,
                method="card",
                reference=None,
                today=TODAY,
                user_id=None,
                now=NOW,
            )
    except FieldError:
        return False
    return True


def test_two_payments_at_the_same_moment_cant_add_up_to_more_than_is_owed(api, issued):
    results: list[bool] = []
    threads = [threading.Thread(target=lambda: results.append(pay_directly(issued, 300000))) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert sorted(results) == [False, True]
    assert sums(read(api, issued)) == ("part_paid", 300000, TOTAL - 300000)


# Deleting a payment (IN18)


def test_deleting_a_payment_puts_the_balance_back(api, issued):
    first = ok(pay(api, issued, 200000), 201)["payments"][0]["id"]
    second = ok(pay(api, issued, 100000), 201)["payments"][0]["id"]

    after = ok(api.delete(f"{INVOICES}/{issued}/payments/{second}"))

    assert sums(after) == ("part_paid", 200000, TOTAL - 200000)
    assert [payment["id"] for payment in after["payments"]] == [first]
    assert count(invoice_payments) == 1


def test_deleting_a_payment_makes_a_paid_invoice_issued_again(api, issued, local_app):
    payment = ok(pay(api, issued, TOTAL), 201)["payments"][0]["id"]
    assert stored(issued)["status"] == "paid"

    after = ok(api.delete(f"{INVOICES}/{issued}/payments/{payment}"))

    assert sums(after) == ("issued", 0, TOTAL)
    assert stored(issued)["status"] == "issued"

    local_app.dependency_overrides[db.local_today] = lambda: date(2026, 12, 5)
    assert read(api, issued)["status"] == "overdue"


def test_a_paid_invoice_with_one_of_two_payments_deleted_is_part_paid(api, issued):
    ok(pay(api, issued, 500000), 201)
    last = ok(pay(api, issued, 12638), 201)["payments"][0]["id"]
    assert sums(ok(api.delete(f"{INVOICES}/{issued}/payments/{last}"))) == ("part_paid", 500000, 12638)


def test_a_payment_cant_be_deleted_through_another_invoices_address(api, billing, issued):
    payment = ok(pay(api, issued, 100), 201)["payments"][0]["id"]
    other = add_issued(api, billing)["id"]
    before = everything()

    reply = api.delete(f"{INVOICES}/{other}/payments/{payment}")

    assert (reply.status_code, reply.json()) == (404, {"detail": "Payment not found"})
    assert everything() == before


def test_a_payment_that_doesnt_exist_is_missing(api, issued):
    reply = api.delete(f"{INVOICES}/{issued}/payments/999")
    assert (reply.status_code, reply.json()) == (404, {"detail": "Payment not found"})
    reply = api.delete(f"{INVOICES}/999/payments/1")
    assert (reply.status_code, reply.json()) == (404, {"detail": "Invoice not found"})


def test_payments_cant_be_edited(api, issued):
    payment = ok(pay(api, issued, 100), 201)["payments"][0]["id"]
    for method in ("patch", "put"):
        reply = getattr(api, method)(f"{INVOICES}/{issued}/payments/{payment}", json={"amount_cents": 5})
        assert reply.status_code == 405, method


# Who (IN5)


def test_a_payment_says_who_recorded_it_and_counts_as_a_change_to_the_invoice(api, issued, sign_in_as, local_app):
    local_app.dependency_overrides[db.utc_now] = lambda: datetime(2026, 11, 2, 9, 30)
    paid = ok(pay(sign_in_as(DANA.id), issued, 100), 201)

    assert paid["payments"][0]["created_by"] == DANA_PERSON
    assert paid["payments"][0]["created_at"] == "2026-11-02T09:30:00Z"
    assert (paid["updated_by"], paid["updated_at"]) == (DANA_PERSON, "2026-11-02T09:30:00Z")
    assert paid["created_by"] == ALEX_PERSON


def test_deleting_a_payment_counts_as_a_change_to_the_invoice(api, issued, sign_in_as, local_app):
    payment = ok(pay(api, issued, 100), 201)["payments"][0]["id"]
    local_app.dependency_overrides[db.utc_now] = lambda: datetime(2026, 11, 2, 9, 30)

    after = ok(sign_in_as(DANA.id).delete(f"{INVOICES}/{issued}/payments/{payment}"))

    assert (after["updated_by"], after["updated_at"]) == (DANA_PERSON, "2026-11-02T09:30:00Z")


def test_who_recorded_a_payment_comes_from_the_token_never_the_body(api, issued):
    paid = ok(pay(api, issued, 100, created_by=DANA.id), 201)
    assert paid["payments"][0]["created_by"] == ALEX_PERSON
