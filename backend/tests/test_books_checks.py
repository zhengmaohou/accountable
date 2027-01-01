"""The four things that always hold of the books (J13), on the sample data and after every kind of change:

- every entry balances;
- the books as a whole balance;
- Receivable equals what the issued invoices say is still owed;
- Payable equals the total of the unpaid bills.

Later changes don't edit this file. It makes changes and reads results only through the API and the
sample data's and the commands' own functions, never the tables, and it never counts entries or
lists the accounts, so a later account or event can be added without touching it.
"""

import shutil
from datetime import timedelta
from pathlib import Path

import pytest
from accountable import cli, db
from conftest import TODAY, using_database

# The last day a date can be, so a balance on it counts every entry, whatever its date.
EVERY_DATE = "9999-12-31"
YESTERDAY = str(TODAY - timedelta(days=1))
NEXT_MONTH = str(TODAY + timedelta(days=40))


def ok(reply):
    assert reply.status_code in (200, 201, 204), reply.text
    return reply.json() if reply.content else None


def balance(api, account: str) -> int:
    accounts = ok(api.get("/api/accounting/balances", params={"on": EVERY_DATE}))["accounts"]
    [found] = [each for each in accounts if each["account"] == account]
    return int(found["balance_cents"])


def check_the_books(api) -> None:
    entries = ok(api.get("/api/accounting/entries"))["entries"]
    debits = credits = 0
    for entry in entries:
        entry_debits = sum(line["debit_cents"] for line in entry["lines"])
        entry_credits = sum(line["credit_cents"] for line in entry["lines"])
        assert entry_debits == entry_credits, entry
        debits += entry_debits
        credits += entry_credits
    assert debits == credits

    owed = sum(invoice["owed_cents"] for invoice in ok(api.get("/api/invoices")))
    assert balance(api, "receivable") == owed
    unpaid = sum(bill["total_cents"] for bill in ok(api.get("/api/bills")) if bill["paid_on"] is None)
    assert balance(api, "payable") == unpaid


@pytest.fixture(scope="module")
def sample_file(migrated_file, tmp_path_factory) -> Path:
    """The sample data, added once: filling it is most of a second on a slow machine."""
    path = tmp_path_factory.mktemp("sample") / "sample.db"
    shutil.copyfile(migrated_file, path)
    with using_database(path), db.writing() as conn:
        cli.fill_sample(conn)
    return path


@pytest.fixture
def sampled(api, database, sample_file):
    """The API on a copy of the sample data."""
    db.dispose()
    shutil.copyfile(sample_file, database)
    return api


# First, so that adding the sample data is this test's setup and no check's.
def test_the_sample_data_has_money_in_its_books(sampled):
    assert balance(sampled, "receivable") > 0
    assert balance(sampled, "payable") > 0


def test_they_hold_on_the_sample_data(sampled):
    check_the_books(sampled)


def test_they_hold_on_an_emptied_copy(sampled):
    assert cli.main(["empty", "--yes"]) == 0
    check_the_books(sampled)


class Business:
    """A business with a product to sell, a won deal and a supplier, all added through the API."""

    def __init__(self, api) -> None:
        self.api = api
        self.save_settings(company_name="Plainsong Systems", tax_rate=8.875)
        self.supplier = ok(api.post("/api/organizations", json={"name": "Northwind Software"}))["id"]
        customer = ok(api.post("/api/organizations", json={"name": "Harbor & Pine"}))["id"]
        contact = ok(api.post("/api/contacts", json={"name": "Sam Carter", "organization_id": customer}))["id"]
        deal = {"name": "Annual support", "organization_id": customer, "main_contact_id": contact, "value": 100}
        self.deal = ok(api.post("/api/deals", json={**deal, "stage": "won"}))["id"]
        product = {"name": "Pro license", "unit_price_cents": 4999}
        self.product = ok(api.post("/api/products", json=product))["id"]

    def save_settings(self, **values) -> None:
        ok(self.api.patch("/api/settings", json=values))

    def set_opening(self, cents: int | None, on: str | None) -> None:
        self.save_settings(opening_balance_cents=cents, opening_balance_on=on)

    def issue(self) -> int:
        invoice = ok(self.api.post("/api/invoices", json={"deal_id": self.deal}))["id"]
        lines = [{"product_id": self.product, "quantity": 3}]
        ok(self.api.post(f"/api/invoices/{invoice}/issue", json={"lines": lines}))
        return invoice

    def void(self, invoice: int) -> None:
        ok(self.api.post(f"/api/invoices/{invoice}/void", json={}))

    def pay(self, invoice: int) -> int:
        body = {"paid_on": str(TODAY), "amount_cents": 1234, "method": "card"}
        return ok(self.api.post(f"/api/invoices/{invoice}/payments", json=body))["payments"][-1]["id"]

    def delete_payment(self, invoice: int, payment: int) -> None:
        ok(self.api.delete(f"/api/invoices/{invoice}/payments/{payment}"))

    def add_bill(self, **values) -> int:
        bill = {
            "organization_id": self.supplier,
            "bill_number": "NS-1",
            "bill_date": YESTERDAY,
            "amount_cents": 10000,
            "tax_cents": 888,
            "category": "software",
            **values,
        }
        return ok(self.api.post("/api/bills", json=bill))["id"]

    def change_bill(self, bill: int, **values) -> None:
        ok(self.api.patch(f"/api/bills/{bill}", json=values))

    def delete_bill(self, bill: int) -> None:
        ok(self.api.delete(f"/api/bills/{bill}"))


def issued(business: Business) -> None:
    business.issue()


def voided(business: Business) -> None:
    business.void(business.issue())


def paid_in_part(business: Business) -> None:
    business.pay(business.issue())


def payment_deleted(business: Business) -> None:
    invoice = business.issue()
    business.delete_payment(invoice, business.pay(invoice))


def unpaid_bill_added(business: Business) -> None:
    business.add_bill()


def paid_bill_added(business: Business) -> None:
    business.add_bill(paid_on=str(TODAY))


def future_bill_added(business: Business) -> None:
    business.add_bill(bill_date=NEXT_MONTH)


def bill_changed(business: Business) -> None:
    bill = business.add_bill()
    business.change_bill(bill, amount_cents=20000, tax_cents=0, category="travel", bill_date=str(TODAY))


def paid_bill_changed(business: Business) -> None:
    bill = business.add_bill(paid_on=str(TODAY))
    business.change_bill(bill, amount_cents=5, paid_on=YESTERDAY)


def bill_marked_paid(business: Business) -> None:
    business.change_bill(business.add_bill(), paid_on=str(TODAY))


def bill_marked_unpaid(business: Business) -> None:
    business.change_bill(business.add_bill(paid_on=str(TODAY)), paid_on=None)


def bill_paid_again(business: Business) -> None:
    bill = business.add_bill(paid_on=str(TODAY))
    business.change_bill(bill, paid_on=None)
    business.change_bill(bill, paid_on=str(TODAY))


def unpaid_bill_deleted(business: Business) -> None:
    business.delete_bill(business.add_bill())


def paid_bill_deleted(business: Business) -> None:
    business.delete_bill(business.add_bill(paid_on=str(TODAY)))


def opening_balance_set(business: Business) -> None:
    business.add_bill(paid_on=YESTERDAY)
    business.set_opening(500000, str(TODAY))


def opening_balance_changed(business: Business) -> None:
    business.set_opening(500000, str(TODAY))
    business.set_opening(-2500, YESTERDAY)


def opening_balance_removed(business: Business) -> None:
    business.set_opening(500000, str(TODAY))
    business.set_opening(None, None)


CHANGES = [
    issued,
    voided,
    paid_in_part,
    payment_deleted,
    unpaid_bill_added,
    paid_bill_added,
    future_bill_added,
    bill_changed,
    paid_bill_changed,
    bill_marked_paid,
    bill_marked_unpaid,
    bill_paid_again,
    unpaid_bill_deleted,
    paid_bill_deleted,
    opening_balance_set,
    opening_balance_changed,
    opening_balance_removed,
]


@pytest.mark.parametrize("change", CHANGES, ids=lambda change: change.__name__)
def test_they_hold_after_every_kind_of_change(api, change):
    change(Business(api))
    check_the_books(api)
