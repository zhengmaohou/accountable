"""What posts to the books (J1 to J7), read straight from the two tables."""

from dataclasses import dataclass
from datetime import date, timedelta

import pytest
from accountable import books, cli, db
from accountable.bills.tables import CATEGORIES, bills
from accountable.books import journal_entries, journal_lines
from accountable.company.tables import company_settings
from accountable.invoices.tables import ISSUED, VOID, invoices, payments
from accountable.users import TEAMMATES
from conftest import NOW, TODAY
from sqlalchemy import func, insert, select
from sqlalchemy.exc import IntegrityError

ALEX, DANA = TEAMMATES[0].id, TEAMMATES[1].id
YESTERDAY = TODAY - timedelta(days=1)


@dataclass(frozen=True)
class Posted:
    id: int
    kind: str
    record_id: int
    invoice_id: int | None
    event: str
    entry_date: date
    label: str
    lines: dict[str, int]
    """Each account's debit, or its credit below zero."""
    reverses_id: int | None
    created_by: str | None


def posted() -> list[Posted]:
    """Every entry, in the order posted."""
    with db.reading() as conn:
        lines: dict[int, dict[str, int]] = {}
        for line in conn.execute(select(journal_lines).order_by(journal_lines.c.id)):
            lines.setdefault(line.entry_id, {})[line.account] = line.debit_cents - line.credit_cents
        return [
            Posted(
                id=row.id,
                kind=row.kind,
                record_id=row.record_id,
                invoice_id=row.invoice_id,
                event=row.event,
                entry_date=row.entry_date,
                label=row.label,
                lines=lines[row.id],
                reverses_id=row.reverses_id,
                created_by=row.created_by,
            )
            for row in conn.execute(select(journal_entries).order_by(journal_entries.c.id))
        ]


def since(before: list[Posted]) -> list[Posted]:
    return posted()[len(before) :]


def assert_reverses(reversal: Posted, original: Posted, event: str) -> None:
    assert reversal.reverses_id == original.id
    assert reversal.event == event
    assert reversal.entry_date == original.entry_date
    assert reversal.label == original.label
    assert reversal.lines == {account: -cents for account, cents in original.lines.items()}


def ok(reply):
    assert reply.status_code in (200, 201, 204), reply.text
    return reply.json() if reply.content else None


@pytest.fixture
def supplier(make) -> int:
    return make.organization("Northwind Software")


def add_bill(api, supplier: int, **values):
    bill = {
        "organization_id": supplier,
        "bill_number": "NS-10471",
        "bill_date": str(YESTERDAY),
        "amount_cents": 10000,
        "tax_cents": 800,
        "category": "software",
        **values,
    }
    return ok(api.post("/api/bills", json=bill))["id"]


def edit_bill(api, bill: int, **values):
    ok(api.patch(f"/api/bills/{bill}", json=values))


def save_settings(api, **values):
    """A save needs a company name, which an empty database has none of."""
    ok(api.patch("/api/settings", json={"company_name": "Plainsong Systems", **values}))


@pytest.fixture
def won_deal(make) -> int:
    organization = make.organization()
    contact = make.contact(organization_id=organization)
    return make.deal(organization_id=organization, main_contact_id=contact, stage="won", close_date=TODAY)


def issue(api, make, deal: int, *, tax_rate: float = 10, price: int = 10000) -> int:
    """An invoice of one line at the price, issued today."""
    save_settings(api, tax_rate=tax_rate)
    product = make.product(unit_price_cents=price)
    invoice = ok(api.post("/api/invoices", json={"deal_id": deal}))["id"]
    ok(api.post(f"/api/invoices/{invoice}/issue", json={"lines": [{"product_id": product}]}))
    return invoice


def pay(api, invoice: int, cents: int) -> int:
    body = {"paid_on": str(TODAY), "amount_cents": cents, "method": "card"}
    return ok(api.post(f"/api/invoices/{invoice}/payments", json=body))["payments"][-1]["id"]


# The chart


def test_the_books_have_an_expense_account_for_each_bill_category():
    expenses = [account.key for account in books.CHART if account.kind == "expense"]
    assert expenses == [books.expense_account(category) for category in CATEGORIES]


# Each event (J3)


def test_issuing_posts_the_total_the_subtotal_and_the_tax(api, make, won_deal):
    invoice = issue(api, make, won_deal)
    [entry] = posted()
    assert entry == Posted(
        id=entry.id,
        kind="invoice",
        record_id=invoice,
        invoice_id=invoice,
        event="issued",
        entry_date=TODAY,
        label="INV-0001, Harbor & Pine",
        lines={"receivable": 11000, "revenue": -10000, "tax_payable": -1000},
        reverses_id=None,
        created_by=ALEX,
    )


def test_a_payment_posts_cash_against_receivable(api, make, won_deal, sign_in_as):
    invoice = issue(api, make, won_deal)
    before = posted()
    sign_in_as(DANA)
    payment = pay(api, invoice, 4000)
    [entry] = since(before)
    assert (entry.kind, entry.record_id, entry.invoice_id, entry.event) == ("payment", payment, invoice, "recorded")
    assert entry.entry_date == TODAY
    assert entry.label == "Payment on INV-0001, Harbor & Pine"
    assert entry.lines == {"cash": 4000, "receivable": -4000}
    assert entry.created_by == DANA


def test_adding_a_bill_posts_its_expense_tax_included(api, supplier):
    bill = add_bill(api, supplier)
    [entry] = posted()
    assert (entry.kind, entry.record_id, entry.invoice_id, entry.event) == ("bill", bill, None, "added")
    assert entry.entry_date == YESTERDAY
    assert entry.label == "Bill NS-10471, Northwind Software"
    assert entry.lines == {"expense_software": 10800, "payable": -10800}
    assert entry.created_by == ALEX


def test_a_bill_added_paid_posts_both_entries(api, supplier):
    bill = add_bill(api, supplier, paid_on=str(TODAY))
    added, paid = posted()
    assert (added.kind, added.event) == ("bill", "added")
    assert (paid.kind, paid.record_id, paid.event, paid.entry_date) == ("bill_payment", bill, "paid", TODAY)
    assert paid.lines == {"payable": 10800, "cash": -10800}


def test_marking_a_bill_paid_posts_the_payment_alone(api, supplier):
    bill = add_bill(api, supplier)
    before = posted()
    edit_bill(api, bill, paid_on=str(TODAY))
    [entry] = since(before)
    assert (entry.kind, entry.event, entry.entry_date) == ("bill_payment", "paid", TODAY)
    assert entry.lines == {"payable": 10800, "cash": -10800}


def test_saving_an_opening_balance_posts_it(api):
    save_settings(api, opening_balance_cents=500000, opening_balance_on=str(YESTERDAY))
    [entry] = posted()
    assert (entry.kind, entry.record_id, entry.invoice_id, entry.event) == ("opening_balance", 1, None, "set")
    assert (entry.entry_date, entry.label, entry.created_by) == (YESTERDAY, "Opening balance", ALEX)
    assert entry.lines == {"cash": 500000, "owners_equity": -500000}


def test_an_overdrawn_opening_balance_is_the_other_way_round(api):
    save_settings(api, opening_balance_cents=-500, opening_balance_on=str(TODAY))
    assert posted()[0].lines == {"cash": -500, "owners_equity": 500}


# Reversing (J5)


def test_voiding_reverses_the_issue_on_its_date(api, make, won_deal, sign_in_as):
    invoice = issue(api, make, won_deal)
    [issued] = posted()
    sign_in_as(DANA)
    ok(api.post(f"/api/invoices/{invoice}/void", json={}))
    [reversal] = since([issued])
    assert_reverses(reversal, issued, "voided")
    assert (reversal.invoice_id, reversal.created_by) == (invoice, DANA)


def test_deleting_a_payment_reverses_it(api, make, won_deal):
    invoice = issue(api, make, won_deal)
    payment = pay(api, invoice, 4000)
    before = posted()
    ok(api.delete(f"/api/invoices/{invoice}/payments/{payment}"))
    [reversal] = since(before)
    assert_reverses(reversal, before[-1], "deleted")
    assert reversal.invoice_id == invoice


@pytest.mark.parametrize(
    ("change", "lines", "on"),
    [
        ({"amount_cents": 20000}, {"expense_software": 20800, "payable": -20800}, YESTERDAY),
        ({"tax_cents": 0}, {"expense_software": 10000, "payable": -10000}, YESTERDAY),
        ({"category": "travel"}, {"expense_travel": 10800, "payable": -10800}, YESTERDAY),
        (
            {"bill_date": str(YESTERDAY - timedelta(days=40))},
            {"expense_software": 10800, "payable": -10800},
            YESTERDAY - timedelta(days=40),
        ),
    ],
)
def test_changing_what_a_bills_entry_holds_reverses_it_and_posts_anew(api, supplier, change, lines, on):
    bill = add_bill(api, supplier)
    [added] = posted()
    edit_bill(api, bill, **change)
    reversal, new = since([added])
    assert_reverses(reversal, added, "changed")
    assert (new.kind, new.record_id, new.event, new.entry_date, new.reverses_id) == (
        "bill",
        bill,
        "changed",
        on,
        None,
    )
    assert new.lines == lines


def test_a_paid_bills_new_amount_reposts_both_entries(api, supplier):
    bill = add_bill(api, supplier, paid_on=str(TODAY))
    added, paid = posted()
    edit_bill(api, bill, amount_cents=500)
    reversed_added, new_added, reversed_paid, new_paid = since([added, paid])
    assert_reverses(reversed_added, added, "changed")
    assert_reverses(reversed_paid, paid, "changed")
    assert new_added.lines == {"expense_software": 1300, "payable": -1300}
    assert new_paid.lines == {"payable": 1300, "cash": -1300}


def test_a_new_paid_date_reposts_the_payment_alone(api, supplier):
    bill = add_bill(api, supplier, paid_on=str(TODAY))
    before = posted()
    edit_bill(api, bill, paid_on=str(YESTERDAY))
    reversal, new = since(before)
    assert_reverses(reversal, before[1], "changed")
    assert (new.kind, new.event, new.entry_date) == ("bill_payment", "changed", YESTERDAY)


def test_unpaying_reverses_the_payment_and_paying_again_posts_a_new_one(api, supplier):
    bill = add_bill(api, supplier, paid_on=str(TODAY))
    before = posted()
    edit_bill(api, bill, paid_on=None)
    [reversal] = since(before)
    assert_reverses(reversal, before[1], "unpaid")

    edit_bill(api, bill, paid_on=str(TODAY))
    [again] = since([*before, reversal])
    assert (again.kind, again.event, again.lines) == ("bill_payment", "paid", before[1].lines)


def test_deleting_an_unpaid_bill_reverses_its_entry(api, supplier, sign_in_as):
    bill = add_bill(api, supplier)
    [added] = posted()
    sign_in_as(DANA)
    ok(api.delete(f"/api/bills/{bill}"))
    [reversal] = since([added])
    assert_reverses(reversal, added, "deleted")
    assert reversal.created_by == DANA


def test_deleting_a_paid_bill_reverses_both(api, supplier):
    bill = add_bill(api, supplier, paid_on=str(TODAY))
    added, paid = posted()
    ok(api.delete(f"/api/bills/{bill}"))
    reversed_added, reversed_paid = since([added, paid])
    assert_reverses(reversed_added, added, "deleted")
    assert_reverses(reversed_paid, paid, "deleted")


def test_a_reversal_keeps_the_words_it_reverses(api, supplier):
    bill = add_bill(api, supplier)
    edit_bill(api, bill, bill_number="NS-2", amount_cents=1)
    added, reversal, new = posted()
    assert reversal.label == added.label == "Bill NS-10471, Northwind Software"
    assert new.label == "Bill NS-2, Northwind Software"


@pytest.mark.parametrize(
    ("change", "lines", "on"),
    [
        ({"opening_balance_cents": 900}, {"cash": 900, "owners_equity": -900}, YESTERDAY),
        ({"opening_balance_on": str(TODAY)}, {"cash": 500, "owners_equity": -500}, TODAY),
        ({"opening_balance_cents": -500}, {"cash": -500, "owners_equity": 500}, YESTERDAY),
    ],
)
def test_changing_the_opening_balance_reposts_it(api, change, lines, on):
    save_settings(api, opening_balance_cents=500, opening_balance_on=str(YESTERDAY))
    [first] = posted()
    save_settings(api, **change)
    reversal, new = since([first])
    assert_reverses(reversal, first, "changed")
    assert (new.event, new.entry_date, new.lines) == ("changed", on, lines)


def test_removing_the_opening_balance_reverses_it(api):
    save_settings(api, opening_balance_cents=500, opening_balance_on=str(YESTERDAY))
    [first] = posted()
    save_settings(api, opening_balance_cents=None, opening_balance_on=None)
    [reversal] = since([first])
    assert_reverses(reversal, first, "removed")


# What posts nothing


def test_editing_what_no_entry_holds_posts_nothing(api, make, supplier):
    bill = add_bill(api, supplier, paid_on=str(TODAY))
    before = posted()
    other = make.organization("Wayfarer Travel")
    edit_bill(api, bill, notes="Seats", bill_number="NS-2", organization_id=other, due_date=str(TODAY))
    edit_bill(api, bill, amount_cents=10000, paid_on=str(TODAY))
    edit_bill(api, bill)
    assert since(before) == []


def test_other_company_settings_post_nothing(api):
    save_settings(api, opening_balance_cents=500, opening_balance_on=str(YESTERDAY))
    before = posted()
    save_settings(api, tax_rate=5)
    save_settings(api, opening_balance_cents=500, opening_balance_on=str(YESTERDAY))
    assert since(before) == []


def test_a_draft_and_its_delete_post_nothing(api, make, won_deal):
    product = make.product()
    invoice = ok(api.post("/api/invoices", json={"deal_id": won_deal}))["id"]
    ok(api.patch(f"/api/invoices/{invoice}", json={"lines": [{"product_id": product}]}))
    ok(api.delete(f"/api/invoices/{invoice}"))
    assert posted() == []


def test_an_accepted_quote_posts_nothing(api, make):
    organization = make.organization()
    deal = make.deal(organization_id=organization)
    product = make.product()
    save_settings(api)
    lines = [{"product_id": product, "quantity": 1, "unit_price_cents": 4950}]
    quote = ok(api.post("/api/quotes", json={"deal_id": deal, "lines": lines}))["id"]
    ok(api.post(f"/api/quotes/{quote}/send", json={}))
    ok(api.post(f"/api/quotes/{quote}/accept", json={}))
    assert posted() == []


# Zero amounts (J4)


def test_an_invoice_with_no_tax_has_no_tax_line(api, make, won_deal):
    issue(api, make, won_deal, tax_rate=0)
    assert posted()[0].lines == {"receivable": 10000, "revenue": -10000}


def test_a_bill_of_zero_posts_nothing_until_it_has_an_amount(api, supplier):
    bill = add_bill(api, supplier, amount_cents=0, tax_cents=0, paid_on=str(TODAY))
    assert posted() == []

    edit_bill(api, bill, amount_cents=700)
    added, paid = posted()
    assert (added.kind, added.event, added.reverses_id) == ("bill", "changed", None)
    assert (paid.kind, paid.event, paid.reverses_id) == ("bill_payment", "changed", None)

    edit_bill(api, bill, amount_cents=0)
    reversals = since([added, paid])
    assert [reversal.reverses_id for reversal in reversals] == [added.id, paid.id]


def test_a_zero_opening_balance_posts_nothing(api):
    save_settings(api, opening_balance_cents=0, opening_balance_on=str(TODAY))
    assert posted() == []
    save_settings(api, opening_balance_cents=None, opening_balance_on=None)
    assert posted() == []


# The same transaction (J6) and the balance rule


def an_entry(
    lines: tuple[books.Line, ...] = (books.debit(books.CASH, 5), books.credit(books.PAYABLE, 5)),
) -> books.Entry:
    return books.Entry(
        kind="bill",
        record_id=1,
        event="added",
        entry_date=TODAY,
        label="Bill 1",
        lines=lines,
        created_by=None,
        created_at=NOW,
    )


def test_an_entry_that_does_not_balance_is_refused(database):
    lopsided = an_entry(lines=(books.debit(books.CASH, 5), books.credit(books.PAYABLE, 4)))
    with pytest.raises(ValueError, match="doesn't balance"), db.writing() as conn:
        books.post(conn, [an_entry(), lopsided])
    assert posted() == []


def test_no_entry_is_reversed_twice(database):
    with db.writing() as conn:
        books.post(conn, [an_entry()])
        books.reverse(conn, "bill", 1, "deleted", None, NOW)
        books.reverse(conn, "bill", 1, "deleted", None, NOW)
    original, reversal = posted()
    assert reversal.reverses_id == original.id

    second = {"entry_date": TODAY, "kind": "bill", "record_id": 1, "event": "deleted", "label": "Bill 1"}
    with pytest.raises(IntegrityError), db.writing() as conn:
        conn.execute(insert(journal_entries).values(**second, reverses_id=original.id))


def test_a_posting_that_fails_leaves_the_record_unchanged(api, supplier, monkeypatch):
    bill = add_bill(api, supplier)

    def fail(*_args):
        raise RuntimeError("The books are broken")

    monkeypatch.setattr(books, "post", fail)
    with pytest.raises(RuntimeError):
        edit_bill(api, bill, amount_cents=1)
    with pytest.raises(RuntimeError):
        add_bill(api, supplier, bill_number="NS-2")
    with db.reading() as conn:
        assert conn.execute(select(bills.c.bill_number, bills.c.amount_cents)).all() == [("NS-10471", 10000)]


def test_a_refused_save_leaves_no_entry(api, make, won_deal, supplier):
    invoice = issue(api, make, won_deal)
    before = posted()
    body = {"paid_on": str(TODAY), "amount_cents": 999999, "method": "card"}
    assert api.post(f"/api/invoices/{invoice}/payments", json=body).status_code == 422
    assert api.post("/api/bills", json={"organization_id": supplier}).status_code == 422
    assert since(before) == []


# The sample data, seed and empty


def count(conn, table, *where) -> int:
    return conn.execute(select(func.count()).select_from(table).where(*where)).scalar_one()


def test_the_sample_datas_entries_match_its_records_one_for_one(database):
    with db.writing() as conn:
        cli.fill_sample(conn)
    entries = posted()
    live = {(entry.kind, entry.record_id): entry for entry in entries if entry.reverses_id is None}
    assert len(live) == sum(entry.reverses_id is None for entry in entries)
    reversed_ids = {entry.reverses_id for entry in entries if entry.reverses_id}

    with db.reading() as conn:
        issued = conn.execute(select(invoices).where(invoices.c.status.in_([ISSUED, VOID]))).all()
        for invoice in issued:
            entry = live.pop(("invoice", invoice.id))
            assert entry.lines["receivable"] == invoice.total_cents
            assert (entry.id in reversed_ids) == (invoice.status == VOID)
        for payment in conn.execute(select(payments)):
            assert live.pop(("payment", payment.id)).lines["cash"] == payment.amount_cents
        for bill in conn.execute(select(bills)):
            total = bill.amount_cents + bill.tax_cents
            assert live.pop(("bill", bill.id)).lines["payable"] == -total
            if bill.paid_on is not None:
                paid = live.pop(("bill_payment", bill.id))
                assert (paid.entry_date, paid.lines["cash"]) == (bill.paid_on, -total)
        opening = conn.execute(select(company_settings.c.opening_balance_cents)).scalar_one()
        assert live.pop(("opening_balance", 1)).lines["cash"] == opening
        assert count(conn, invoices, invoices.c.status == VOID) == 1 == len(reversed_ids)
    assert live == {}


def test_emptying_leaves_only_the_opening_balances_entry(database):
    with db.writing() as conn:
        cli.fill_sample(conn)

    assert cli.main(["empty", "--yes"]) == 0

    [entry] = posted()
    assert (entry.kind, entry.event, entry.lines["cash"]) == ("opening_balance", "set", 4_000_000)


def test_emptying_with_no_opening_balance_leaves_no_entry(api, supplier):
    add_bill(api, supplier)

    assert cli.main(["empty", "--yes"]) == 0

    assert posted() == []
