import shutil
import statistics
import time
from pathlib import Path

import pytest
from accountable import books, db
from accountable.bills.tables import bills
from accountable.company.tables import company_settings
from accountable.crm.tables import activities, contacts, deals
from accountable.invoices.tables import invoice_lines, invoices, payments
from accountable.products.tables import products
from accountable.quotes.tables import quote_lines, quotes
from conftest import TODAY, using_database
from limits_data import (
    fill_activities,
    fill_bills,
    fill_first_deals,
    fill_invoices,
    fill_organizations_contacts_and_products,
    fill_other_deals,
    fill_quotes,
    post_bill_books,
    post_invoice_books,
    post_payment_books,
)
from sqlalchemy import Table, event, func, select

DASHBOARD_LIMIT_MS = 200
LIST_LIMIT_MS = 400


def built_on(source: Path, factory: pytest.TempPathFactory, stage) -> Path:
    """A copy of the source database with one more stage of the fill."""
    path = factory.mktemp("limits") / "limits.db"
    shutil.copyfile(source, path)
    with using_database(path), db.writing() as conn:
        stage(conn, TODAY)
    return path


# Filling a database to the limits takes over a second on a slow machine, so it's built in stages,
# each once, and each first used by the test that counts what it added.


@pytest.fixture(scope="module")
def people_file(migrated_file, tmp_path_factory) -> Path:
    return built_on(migrated_file, tmp_path_factory, fill_organizations_contacts_and_products)


@pytest.fixture(scope="module")
def first_deals_file(people_file, tmp_path_factory) -> Path:
    return built_on(people_file, tmp_path_factory, fill_first_deals)


@pytest.fixture(scope="module")
def deals_file(first_deals_file, tmp_path_factory) -> Path:
    return built_on(first_deals_file, tmp_path_factory, fill_other_deals)


@pytest.fixture(scope="module")
def activities_file(deals_file, tmp_path_factory) -> Path:
    return built_on(deals_file, tmp_path_factory, fill_activities)


@pytest.fixture(scope="module")
def quotes_file(activities_file, tmp_path_factory) -> Path:
    return built_on(activities_file, tmp_path_factory, fill_quotes)


@pytest.fixture(scope="module")
def invoices_file(quotes_file, tmp_path_factory) -> Path:
    return built_on(quotes_file, tmp_path_factory, fill_invoices)


@pytest.fixture(scope="module")
def full_file(invoices_file, tmp_path_factory) -> Path:
    return built_on(invoices_file, tmp_path_factory, fill_bills)


@pytest.fixture(scope="module")
def invoice_books_file(full_file, tmp_path_factory) -> Path:
    return built_on(full_file, tmp_path_factory, post_invoice_books)


@pytest.fixture(scope="module")
def payment_books_file(invoice_books_file, tmp_path_factory) -> Path:
    return built_on(invoice_books_file, tmp_path_factory, post_payment_books)


@pytest.fixture(scope="module")
def books_file(payment_books_file, tmp_path_factory) -> Path:
    return built_on(payment_books_file, tmp_path_factory, post_bill_books)


def counts(path: Path, *tables: Table) -> list[int]:
    with using_database(path), db.reading() as conn:
        return [conn.execute(select(func.count()).select_from(table)).scalar_one() for table in tables]


def test_the_organizations_contacts_and_products_are_at_the_limits(people_file):
    assert counts(people_file, contacts, products) == [1000, 500]


def test_the_first_half_of_the_deals_are_added(first_deals_file):
    assert counts(first_deals_file, deals) == [250]


def test_the_deals_are_at_the_limit(deals_file):
    assert counts(deals_file, deals) == [500]


def test_the_activities_are_at_the_limit(activities_file):
    assert counts(activities_file, activities) == [5000]


def test_the_quotes_are_at_the_limits(quotes_file):
    assert counts(quotes_file, quotes, quote_lines) == [1000, 5000]
    with using_database(quotes_file), db.reading() as conn:
        assert conn.scalar(select(func.max(quote_lines.c.position))) == 100


def test_the_invoices_are_at_the_limits(invoices_file):
    assert counts(invoices_file, invoices, invoice_lines, payments) == [1000, 3000, 1500]
    with using_database(invoices_file), db.reading() as conn:
        assert set(conn.scalars(select(invoices.c.status))) == {"draft", "issued", "void"}


def test_the_bills_are_at_the_limit(full_file):
    assert counts(full_file, bills) == [1000]


def entries_of(path: Path, kind: str) -> int:
    with using_database(path), db.reading() as conn:
        entries = books.journal_entries
        return conn.execute(select(func.count()).select_from(entries).where(entries.c.kind == kind)).scalar_one()


def test_the_invoices_are_in_the_books_with_the_void_ones_reversed(invoice_books_file):
    # 900 were issued, and the 100 of them since voided have a reversal each.
    assert entries_of(invoice_books_file, books.INVOICE) == 1000


def test_the_payments_are_in_the_books(payment_books_file):
    assert entries_of(payment_books_file, books.PAYMENT) == 1500


def test_the_bills_and_the_opening_balance_are_in_the_books(books_file):
    assert entries_of(books_file, books.BILL) == 1000
    assert entries_of(books_file, books.BILL_PAYMENT) > 500
    assert entries_of(books_file, books.OPENING_BALANCE) == 1


@pytest.fixture
def full(api, database, full_file):
    db.dispose()
    shutil.copyfile(full_file, database)
    return api


@pytest.fixture
def booked(api, database, books_file):
    db.dispose()
    shutil.copyfile(books_file, database)
    return api


def median_ms(api, path: str, times: int = 5) -> float:
    readings = []
    for _ in range(times):
        started = time.perf_counter()
        reply = api.get(path)
        readings.append((time.perf_counter() - started) * 1000)
        assert reply.status_code == 200
    return statistics.median(readings)


def test_the_money_covers_every_day_and_every_status(full):
    with db.reading() as conn:
        opening_on = conn.execute(select(company_settings.c.opening_balance_on)).scalar_one()
        assert opening_on < conn.execute(select(func.min(payments.c.paid_on))).scalar_one()
        assert opening_on < conn.execute(select(func.min(bills.c.paid_on))).scalar_one()
    shown = {invoice["shows_as"] for invoice in full.get("/api/invoices").json()}
    assert shown == {"draft", "issued", "part_paid", "overdue", "paid", "void"}


# November is the first forecast month, since conftest's today is Oct 31, 2026.
CASH_FLOW_MONTH = "/api/cash-flow/expected?month=2026-11"


@pytest.mark.parametrize(
    "path", ["/api/dashboard", "/api/invoices/money", "/api/bills/dashboard", "/api/cash-flow", CASH_FLOW_MONTH]
)
def test_the_dashboard_and_its_money_section_are_quick(full, path):
    elapsed = median_ms(full, path)
    print(f"{path}: {elapsed:.1f}ms")
    assert elapsed < DASHBOARD_LIMIT_MS


@pytest.mark.parametrize(
    "path",
    [
        "/api/organizations",
        "/api/contacts",
        "/api/deals",
        "/api/products",
        "/api/quotes",
        "/api/invoices",
        "/api/bills",
    ],
)
def test_lists_are_quick(full, path):
    elapsed = median_ms(full, path)
    print(f"{path}: {elapsed:.1f}ms")
    assert elapsed < LIST_LIMIT_MS


# One month's entries, as a report's figure would lead to.
MONTH_ENTRIES = "/api/accounting/entries?from=2026-10-01&to=2026-10-31"


# A page of the entries behind the longest figure, every account of the profit to date (Z19).
PROFIT_PAGE = "/api/accounting/entries?limit=100&to=2026-10-31&" + "&".join(
    f"account={account.key}" for account in books.CHART if account.kind in ("revenue", "expense")
)


@pytest.mark.parametrize(
    "path",
    [
        "/api/accounting/balances",
        "/api/accounting/months",
        "/api/accounting/balance-sheet",
        MONTH_ENTRIES,
        PROFIT_PAGE,
    ],
)
def test_the_accounting_reads_are_quick(booked, path):
    elapsed = median_ms(booked, path)
    print(f"{path}: {elapsed:.1f}ms")
    assert elapsed < DASHBOARD_LIMIT_MS


def test_every_entry_can_be_read_at_once(booked):
    """Nothing asks for all of them, so this has no limit. It prints the time it takes."""
    elapsed = median_ms(booked, "/api/accounting/entries", times=1)
    print(f"every entry: {elapsed:.1f}ms")


def test_the_longest_quote_is_quick(full):
    [longest] = [row["id"] for row in full.get("/api/quotes").json() if row["number"] == "QT-1000"]
    elapsed = median_ms(full, f"/api/quotes/{longest}")
    print(f"100-line quote: {elapsed:.1f}ms")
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
    "/api/bills/{bill}": 1,
    "/api/bills?organization_id={organization}": 1,
    # What's unpaid, and the 12 months' spending (E20).
    "/api/bills/dashboard": 2,
    # Every kind at once (K8).
    "/api/search?q=a": 1,
    # The tax a draft's total takes, then the quotes.
    "/api/quotes": 2,
    "/api/quotes?deal_id={deal}": 2,
    # The quote with its deal, the settings a draft follows, and its lines.
    "/api/quotes/{quote}": 3,
    "/api/quotes/new/{deal}": 2,
    # The invoices and their paid totals, then the rate for the drafts.
    "/api/invoices": 2,
    "/api/invoices/money": 2,
    # The invoice, its lines, its payments, and the settings a draft follows.
    "/api/invoices/{invoice}": 4,
    # The settings, the payments, the invoices, the paid bills, the unpaid bills and the open deals (Y22).
    "/api/cash-flow": 6,
    # The settings, the invoices, the unpaid bills and the open deals.
    CASH_FLOW_MONTH: 4,
    # The opening balance's date, then the journal's totals.
    "/api/accounting/balances": 2,
    "/api/accounting/months": 2,
    "/api/accounting/balance-sheet": 2,
    # The entries, then their lines.
    "/api/accounting/entries": 2,
    # With the opening balance's date, for the Cash rule.
    "/api/accounting/entries?account=cash&to=2026-10-31": 3,
    # A page also reads which entries there are, to cut it from.
    "/api/accounting/entries?account=cash&to=2026-10-31&limit=100": 4,
}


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
    invoice = make.invoice(deal)
    bill = make.bill(organization)
    make.bill(organization, "INV-0043", paid_on=TODAY)
    api.post(f"/api/deals/{deal}/move", json={"stage": "qualified"})
    lines = [{"product_id": product, "quantity": 1, "unit_price_cents": 4950}] * 3
    quote = api.post("/api/quotes", json={"deal_id": deal, "lines": lines}).json()["id"]

    statements: list[str] = []

    def count(_conn, _cursor, statement, *_rest) -> None:
        statements.append(statement)

    event.listen(db.engine(), "before_cursor_execute", count)
    try:
        address = path.format(
            organization=organization,
            contact=contact,
            deal=deal,
            product=product,
            quote=quote,
            invoice=invoice,
            bill=bill,
        )
        assert api.get(address).status_code == 200
    finally:
        event.remove(db.engine(), "before_cursor_execute", count)
    assert len(statements) <= most, statements
