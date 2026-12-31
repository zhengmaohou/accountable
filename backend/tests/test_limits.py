import shutil
import statistics
import time
from pathlib import Path

import pytest
from accountable import db
from accountable.bills.tables import bills
from accountable.company.tables import company_settings
from accountable.crm.tables import activities, contacts, deals
from accountable.invoices import rules as invoice_rules
from accountable.invoices.tables import invoice_lines, invoice_payments, invoices
from accountable.products.tables import products
from accountable.quotes.tables import quote_lines, quotes
from conftest import NOW, TODAY, using_database
from invoice_helpers import Picked, set_settings
from limits_data import fill
from sqlalchemy import event, func, select, update

DASHBOARD_LIMIT_MS = 200
LIST_LIMIT_MS = 400


@pytest.fixture(scope="module")
def full_file(migrated_file, tmp_path_factory) -> Path:
    """Filling a database takes about 400ms, so it's done once and each test copies it."""
    path = tmp_path_factory.mktemp("full") / "full.db"
    shutil.copyfile(migrated_file, path)
    with using_database(path), db.writing() as conn:
        fill(conn, TODAY)
    return path


@pytest.fixture
def full(api, database, full_file):
    db.dispose()
    shutil.copyfile(full_file, database)
    return api


def median_ms(api, path: str) -> float:
    readings = []
    for _ in range(5):
        started = time.perf_counter()
        reply = api.get(path)
        readings.append((time.perf_counter() - started) * 1000)
        assert reply.status_code == 200
    return statistics.median(readings)


def test_the_data_really_is_at_the_limits(full):
    with db.reading() as conn:
        assert conn.scalar(select(func.count()).select_from(contacts)) == 1000
        assert conn.scalar(select(func.count()).select_from(deals)) == 500
        assert conn.scalar(select(func.count()).select_from(activities)) == 5000
        assert conn.scalar(select(func.count()).select_from(products)) == 500
        assert conn.scalar(select(func.count()).select_from(bills)) == 2000
        assert conn.scalar(select(func.count()).select_from(quotes)) == 1000
        assert conn.scalar(select(func.count()).select_from(quote_lines)) == 5000
        per_quote = (
            select(func.count().label("lines")).select_from(quote_lines).group_by(quote_lines.c.quote_id).subquery()
        )
        assert conn.scalar(select(func.max(per_quote.c.lines))) == 100
        assert conn.scalar(select(func.count()).select_from(invoices)) == 500
        assert conn.scalar(select(func.count()).select_from(invoice_lines)) == 1500
        assert conn.scalar(select(func.count()).select_from(invoice_payments)) == 1000
        per_invoice = select(func.count()).select_from(invoice_lines).group_by(invoice_lines.c.invoice_id)
        most_lines = per_invoice.order_by(func.count().desc()).limit(1)
        assert conn.scalar(most_lines) == 100
        statuses = dict(conn.execute(select(invoices.c.status, func.count()).group_by(invoices.c.status)).all())
        assert set(statuses) == {"draft", "issued", "paid", "void"}
        assert conn.scalar(select(func.count(invoices.c.number.distinct()))) == 500 - statuses["draft"]
    # The 100-line quote is a draft on an open deal, the newest, so the stress tests can type in it.
    newest = full.get("/api/quotes").json()[0]
    longest = full.get(f"/api/quotes/{newest['id']}").json()
    assert (newest["number"], longest["status"], longest["deal"]["open"], len(longest["lines"])) == (
        "QT-1000",
        "draft",
        True,
        100,
    )
    assert longest["company"]["name"]
    assert {row["status"] for row in full.get("/api/quotes").json()} == {"draft", "sent", "accepted", "declined"}


def test_the_bills_at_the_limits_fill_every_part_of_the_money_section(full):
    reply = full.get("/api/bills/summary").json()
    assert reply["owed"]["count"] == 500
    assert reply["overdue"]["count"] > 100
    assert len(reply["due"]) == reply["due_soon"]["count"] > 20
    assert all(month["total_cents"] > 0 for month in reply["months"])


def test_the_limits_data_adds_up_as_real_invoices_do(full):
    """An invoice put straight in the database still has to read as one the rules could have made."""
    listed = full.get("/api/invoices").json()
    assert len(listed) == 500
    assert {row["status"] for row in listed} == {"draft", "issued", "part_paid", "overdue", "paid", "void"}
    for row in listed:
        if row["status"] == "paid":
            assert row["balance_cents"] == 0, row["number"]
        elif row["status"] in ("issued", "part_paid", "overdue"):
            assert 0 < row["balance_cents"] <= row["total_cents"], row["number"]
        if row["status"] in ("issued", "part_paid"):
            assert (row["paid_cents"] > 0) == (row["status"] == "part_paid"), row["number"]
    money = full.get("/api/invoices/money").json()
    assert money["owed_cents"] == sum(row["balance_cents"] or 0 for row in listed if row["status"] != "paid")
    assert all(block["count"] for block in money["late"])
    assert all(month["cents"] for month in money["months"])


def test_the_dashboard_is_quick(full):
    elapsed = median_ms(full, "/api/dashboard")
    print(f"dashboard: {elapsed:.1f}ms")
    assert elapsed < DASHBOARD_LIMIT_MS


@pytest.mark.parametrize("path", ["/api/cash-flow", "/api/bills/summary", "/api/invoices/money"])
def test_the_money_section_is_quick(full, path):
    """Its three reads: the cash flow, what the business owes its suppliers, and what its customers owe it."""
    elapsed = median_ms(full, path)
    print(f"money section, {path}: {elapsed:.1f}ms")
    assert elapsed < DASHBOARD_LIMIT_MS


@pytest.mark.parametrize(
    "path",
    [
        "/api/organizations",
        "/api/contacts",
        "/api/deals",
        "/api/products",
        "/api/bills",
        "/api/quotes",
        "/api/invoices",
    ],
)
def test_lists_are_quick(full, path):
    elapsed = median_ms(full, path)
    print(f"{path}: {elapsed:.1f}ms")
    assert elapsed < LIST_LIMIT_MS


def test_a_timeline_on_a_busy_organization_is_quick(full):
    organization = full.get("/api/organizations").json()[0]["id"]
    elapsed = median_ms(full, f"/api/organizations/{organization}/timeline")
    print(f"timeline: {elapsed:.1f}ms")
    assert elapsed < LIST_LIMIT_MS


# Each query is a round trip to the shared app's database, 80ms or more away, so
# every screen's reads keep to a few, however many records there are.
QUERIES = {
    "/api/dashboard": 3,
    "/api/organizations": 1,
    "/api/contacts": 1,
    "/api/deals": 1,
    "/api/organizations/{organization}": 1,
    "/api/contacts/{contact}": 1,
    "/api/deals/{deal}": 1,
    "/api/organizations/{organization}/timeline": 1,
    "/api/contacts/{contact}/timeline": 1,
    "/api/deals/{deal}/timeline": 1,
    "/api/products": 1,
    "/api/products/{product}": 1,
    "/api/bills": 1,
    "/api/bills?organization_id={organization}": 1,
    "/api/bills/{bill}": 1,
    # The unpaid bills, and the 12 months' bills (BL20).
    "/api/bills/summary": 2,
    # The settings, the money in and out by month, the invoices, the drafts' lines, the unpaid bills and the open deals.
    "/api/cash-flow": 7,
    # Every kind at once (K8).
    "/api/search?q=a": 1,
    # The invoices, what's been paid on them, the drafts' lines and the settings' rate.
    "/api/invoices": 4,
    "/api/invoices?deal_id={won}": 4,
    "/api/invoices/money": 2,
    # The invoice, its lines and its payments, and for a draft the settings.
    "/api/invoices/{draft}": 4,
    "/api/invoices/{issued}": 3,
    # The same, with the settings for the look, and the logo for the PDF.
    "/api/invoices/{draft}/preview": 4,
    "/api/invoices/{issued}/preview": 4,
    "/api/invoices/{issued}/pdf": 5,
}


def statements_for(api, address: str) -> list[str]:
    """What the database was asked while the app answered one read."""
    statements: list[str] = []

    def count(_conn, _cursor, statement, *_rest) -> None:
        statements.append(statement)

    event.listen(db.engine(), "before_cursor_execute", count)
    try:
        assert api.get(address).status_code == 200
    finally:
        event.remove(db.engine(), "before_cursor_execute", count)
    return statements


@pytest.mark.parametrize(("path", "most"), QUERIES.items())
def test_a_screen_asks_the_database_only_a_few_times(api, make, path, most):
    organization = make.organization()
    contact = make.contact(organization_id=organization)
    deal = make.deal(organization_id=organization, main_contact_id=contact)
    make.deal("Another", organization_id=organization, main_contact_id=contact)
    make.activity(deal_id=deal, follow_up_date=TODAY)
    make.activity(contact_id=contact)
    product = make.product()
    make.product("Archived", active=False)
    bill = make.bill(organization)
    make.bill(organization, "LS-2", paid_on=TODAY)
    api.post(f"/api/deals/{deal}/move", json={"stage": "qualified"})
    won = make.deal("Won", stage="won", close_date=TODAY, organization_id=organization, main_contact_id=contact)
    set_settings(company_name="Plainsong Systems")
    with db.writing() as conn:
        lines = [Picked(product, "Pro license", 2, 4950)]
        draft, issued = (
            invoice_rules.add_draft(conn, deal_id=won, bill_to="Harbor & Pine", lines=lines, user_id=None, now=NOW)
            for _ in range(2)
        )
        invoice_rules.issue(conn, issued, today=TODAY, user_id=None, now=NOW)
        invoice_rules.record_payment(
            conn,
            issued,
            paid_on=TODAY,
            amount_cents=100,
            method="cash",
            reference=None,
            today=TODAY,
            user_id=None,
            now=NOW,
        )

    ids = {"organization": organization, "contact": contact, "deal": deal, "product": product, "bill": bill}
    statements = statements_for(api, path.format(**ids, won=won, draft=draft, issued=issued))
    assert len(statements) <= most, statements


# A quote's page reads the quote with its deal, and what a draft follows, in one query, then
# its lines. The PDF is drawn from the same two.
QUOTE_QUERIES = {
    "/api/quotes": 1,
    "/api/quotes?deal_id={deal}": 1,
    "/api/quotes?organization_id={organization}": 1,
    "/api/quotes/new?deal_id={deal}": 1,
    "/api/quotes/{quote}": 2,
}


@pytest.mark.parametrize(("path", "most"), QUOTE_QUERIES.items())
@pytest.mark.parametrize("status", ["draft", "sent"])
def test_a_quotes_screen_asks_the_database_only_a_few_times(api, make, path, most, status):
    with db.writing() as conn:
        conn.execute(update(company_settings).values(company_name="Plainsong Systems"))
    organization = make.organization()
    deal = make.deal(organization_id=organization)
    line = {"product_id": make.product(), "quantity": 2, "unit_price_cents": 4950}
    quote = api.post("/api/quotes", json={"deal_id": deal, "lines": [line]}).json()["id"]
    if status == "sent":
        sent = api.post(f"/api/quotes/{quote}/send", headers={"content-type": "application/json"})
        assert sent.status_code == 200, sent.text

    statements = statements_for(api, path.format(organization=organization, deal=deal, quote=quote))
    assert len(statements) <= most, statements
