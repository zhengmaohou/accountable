"""The balance sheet's read (Z1 to Z6, Z17, Z19) and the entries behind its figures (Z14, Z15, Z18)."""

import sqlite3
from datetime import date, timedelta

import pytest
from accountable import cli, db
from accountable.bills.tables import bills
from accountable.books import accounts, post
from accountable.books.router import balance_sheet
from accountable.books.tables import journal_entries, journal_lines
from accountable.company.tables import company_settings
from accountable.invoices.tables import invoices, payments
from conftest import NOW, TODAY, insert_row
from sqlalchemy import event, select

SHEET, BALANCES, ENTRIES = "/api/books/balance-sheet", "/api/books/balances", "/api/books/entries"
OWNED = ("cash", "receivable")
OWED = ("payable", "tax_payable", "owners_equity", "profit")
FIGURES = OWNED + OWED
ACCOUNTS = {figure.key: figure.accounts for figure in accounts.OWNED + accounts.OWED}
MONTH_ENDS = [
    date(2025, 11, 30),
    date(2025, 12, 31),
    date(2026, 1, 31),
    date(2026, 2, 28),
    date(2026, 3, 31),
    date(2026, 4, 30),
    date(2026, 5, 31),
    date(2026, 6, 30),
    date(2026, 7, 31),
    date(2026, 8, 31),
    date(2026, 9, 30),
]


def at(day: date):
    return {"now": NOW, "user": None, "on": day}


def stops(api) -> dict[str, dict]:
    reply = api.get(SHEET)
    assert reply.status_code == 200, reply.text
    return {stop["on"]: stop for stop in reply.json()["stops"]}


def figures(stop: dict) -> dict[str, int]:
    return {key: int(stop[f"{key}_cents"]) for key in (*FIGURES, "owned", "owed", "difference")}


@pytest.fixture
def books(api):
    """Jan 1: $10,000.00 opening balance. Feb 10: invoice for $1,000.00 and $100.00 tax. Mar 5: $600.00 paid.
    Mar 20: a $550.00 software bill, paid Apr 2. Nov 1, tomorrow: a $5.00 bill."""
    with db.writing() as conn:
        post.opening_balance(conn, cents=1_000_000, **at(date(2026, 1, 1)))
        post.invoice_issued(
            conn, invoice_id=1, subtotal_cents=100_000, tax_cents=10_000, total_cents=110_000, **at(date(2026, 2, 10))
        )
        post.payment_recorded(conn, payment_id=1, invoice_id=1, cents=60_000, **at(date(2026, 3, 5)))
        post.bill_added(conn, bill_id=1, total_cents=55_000, category="software", **at(date(2026, 3, 20)))
        post.bill_paid(conn, bill_id=1, total_cents=55_000, **at(date(2026, 4, 2)))
        post.bill_added(conn, bill_id=2, total_cents=500, category="other", **at(date(2026, 11, 1)))
    return api


@pytest.mark.parametrize(
    ("today", "first", "last_month_end"),
    [
        (date(2026, 10, 1), date(2025, 11, 30), date(2026, 9, 30)),
        (date(2026, 10, 15), date(2025, 11, 30), date(2026, 9, 30)),
        (date(2026, 10, 31), date(2025, 11, 30), date(2026, 9, 30)),
        (date(2027, 1, 1), date(2026, 2, 28), date(2026, 12, 31)),
        (date(2028, 3, 1), date(2027, 4, 30), date(2028, 2, 29)),
    ],
)
def test_there_are_twelve_stops_month_ends_then_today_oldest_first(database, today, first, last_month_end):
    days = [stop.on for stop in balance_sheet(today).stops]
    assert len(days) == 12
    assert days == sorted(set(days))
    assert (days[0], days[-2], days[-1]) == (first, last_month_end, today)
    assert all((day + timedelta(days=1)).day == 1 for day in days[:-1])


def test_each_stop_equals_the_balances_on_its_date(books):
    for day, stop in stops(books).items():
        found = books.get(BALANCES, params={"on": day}).json()["accounts"]
        balances = {account["key"]: int(account["balance_cents"]) for account in found}
        mine = figures(stop)
        assert {key: mine[key] for key in FIGURES if key != "profit"} == {
            key: balances[key] for key in FIGURES if key != "profit"
        }
        expenses = sum(balance for key, balance in balances.items() if key.startswith("expense_"))
        assert mine["profit"] == balances["revenue"] - expenses


def test_a_date_counts_its_own_entries_and_none_after_today(books):
    found = stops(books)
    assert list(found) == [day.isoformat() for day in [*MONTH_ENDS, TODAY]]
    assert figures(found["2026-01-31"])["cash"] == 1_000_000
    assert figures(found["2026-02-28"])["receivable"] == 110_000
    assert figures(found["2026-10-31"]) == {
        "cash": 1_005_000,
        "receivable": 50_000,
        "payable": 0,
        "tax_payable": 10_000,
        "owners_equity": 1_000_000,
        "profit": 45_000,
        "owned": 1_055_000,
        "owed": 1_055_000,
        "difference": 0,
    }
    with db.writing() as conn:
        post.payment_recorded(conn, payment_id=2, invoice_id=1, cents=100, **at(date(2026, 9, 30)))
    assert figures(stops(books)["2026-09-30"])["receivable"] == 49_900
    assert figures(stops(books)["2026-08-31"])["receivable"] == 50_000


def test_a_later_void_changes_the_earlier_stops(books):
    with db.writing() as conn:
        post.reverse(conn, source=post.bill_source(1), event="bill_deleted", user=None, now=NOW)
    march = figures(stops(books)["2026-03-31"])
    assert (march["payable"], march["profit"]) == (0, 100_000)


def test_profit_takes_in_entries_from_before_the_twelve_months(api):
    with db.writing() as conn:
        post.invoice_issued(
            conn, invoice_id=1, subtotal_cents=900, tax_cents=0, total_cents=900, **at(date(2020, 5, 1))
        )
        post.bill_added(conn, bill_id=1, total_cents=400, category="travel", **at(date(2021, 5, 1)))
    assert {figures(stop)["profit"] for stop in stops(api).values()} == {500}


def test_the_totals_are_equal_after_each_kind_of_event(api):
    def check():
        for stop in stops(api).values():
            assert (stop["difference_cents"], stop["owned_cents"]) == ("0", stop["owed_cents"])

    def undo(source, name):
        with db.writing() as conn:
            post.reverse(conn, source=source, event=name, user=None, now=NOW)
        check()

    def do(posting, **values):
        with db.writing() as conn:
            posting(conn, **values, **at(date(2026, 3, 1)))
        check()

    do(post.opening_balance, cents=-5_000)
    do(post.invoice_issued, invoice_id=1, subtotal_cents=100, tax_cents=10, total_cents=110)
    do(post.payment_recorded, payment_id=1, invoice_id=1, cents=110)
    do(post.bill_added, bill_id=1, total_cents=70, category="office")
    do(post.bill_paid, bill_id=1, total_cents=70)
    undo(post.bill_payment_source(1), "bill_unpaid")
    undo(post.bill_source(1), "bill_deleted")
    undo(post.payment_source(1, 1), "payment_deleted")
    undo(post.invoice_source(1), "invoice_voided")
    undo(post.OPENING_BALANCE_SOURCE, "opening_balance_cleared")


def test_unbalanced_lines_in_the_database_are_sent_as_a_difference_at_each_stop_they_count(books):
    with db.writing() as conn:
        values = {"kind": "bill", "source_id": 9, "event": "bill_added", "link": "/bills/9"}
        entry = insert_row(conn, journal_entries, entry_date=date(2026, 6, 1), **values)
        insert_row(conn, journal_lines, entry_id=entry, account="cash", debit_cents=12_000, credit_cents=0)
    found = stops(books)
    assert found["2026-05-31"]["difference_cents"] == "0"
    june = figures(found["2026-06-30"])
    assert (june["difference"], june["owned"] - june["owed"]) == (12_000, 12_000)


def test_an_overdraft_and_a_loss_are_below_zero(api):
    with db.writing() as conn:
        post.bill_added(conn, bill_id=1, total_cents=500, category="other", **at(date(2026, 1, 5)))
        post.bill_paid(conn, bill_id=1, total_cents=500, **at(date(2026, 1, 5)))
    today = figures(stops(api)[TODAY.isoformat()])
    assert (today["cash"], today["profit"], today["owned"], today["owed"]) == (-500, -500, -500, -500)


def test_empty_books_are_all_zero(api):
    for stop in stops(api).values():
        assert set(figures(stop).values()) == {0}


def test_sums_past_2_to_the_53_cents_are_exact_strings(api):
    big = 2**52 + 1
    with db.writing() as conn:
        for number in range(3):
            post.bill_added(conn, bill_id=number + 1, total_cents=big, category="software", **at(date(2026, 3, 1)))
    today = stops(api)[TODAY.isoformat()]
    assert today["payable_cents"] == str(3 * big) == "13510798882111491"
    assert today["profit_cents"] == str(-3 * big)
    assert today["difference_cents"] == "0"


def test_the_sample_books_match_the_records_at_every_stop(database, monkeypatch):
    monkeypatch.setattr(db, "local_today", lambda: TODAY)
    with db.writing() as conn:
        cli.fill_sample(conn)
    with db.reading() as conn:
        issued = conn.execute(select(invoices).where(invoices.c.status == "issued")).all()
        paid = conn.execute(select(payments)).all()
        owing = conn.execute(select(bills)).all()
        settings = conn.execute(select(company_settings)).one()
    for stop in balance_sheet(TODAY).stops:
        day = stop.on
        opening = settings.opening_balance_cents if settings.opening_balance_on <= day else 0
        received = sum(payment.amount_cents for payment in paid if payment.paid_on <= day)
        totals = {bill.id: bill.amount_cents + bill.tax_cents for bill in owing}
        spent = sum(totals[bill.id] for bill in owing if bill.paid_on and bill.paid_on <= day)
        billed = [invoice for invoice in issued if invoice.issue_date <= day]
        assert stop.cash_cents == opening + received - spent
        assert stop.receivable_cents == sum(invoice.total_cents for invoice in billed) - received
        assert stop.payable_cents == sum(
            totals[bill.id] for bill in owing if bill.bill_date <= day and not (bill.paid_on and bill.paid_on <= day)
        )
        assert stop.tax_payable_cents == sum(invoice.tax_cents for invoice in billed)
        assert stop.owners_equity_cents == opening
        assert stop.difference_cents == 0


@pytest.mark.parametrize("day", [*MONTH_ENDS[::2], TODAY])
def test_the_entries_behind_each_figure_add_up_to_it(books, day):
    stop = figures(stops(books)[day.isoformat()])
    for key, wanted in ACCOUNTS.items():
        reply = books.get(ENTRIES, params={"account": list(wanted), "to": day.isoformat(), "limit": 500}).json()
        net = sum(
            line["debit_cents"] - line["credit_cents"]
            for entry in reply["entries"]
            for line in entry["lines"]
            if line["account"] in wanted
        )
        assert (net if key in OWNED else -net) == stop[key], key


def test_entries_of_several_accounts_come_once_each_with_the_total_and_paging(books):
    wanted = ["cash", "receivable"]
    reply = books.get(ENTRIES, params={"account": wanted}).json()
    ids = [entry["id"] for entry in reply["entries"]]
    # The payment has a line on both, and is listed once.
    assert (reply["total"], len(ids), len(set(ids))) == (4, 4, 4)
    pages = [books.get(ENTRIES, params={"account": wanted, "limit": 3, "offset": offset}).json() for offset in (0, 3)]
    assert [page["total"] for page in pages] == [4, 4]
    assert [entry["id"] for page in pages for entry in page["entries"]] == ids


def test_one_bad_account_among_good_ones_is_refused_beside_account(books):
    reply = books.get(ENTRIES, params={"account": ["cash", "bank"]})
    assert (reply.status_code, reply.json()["fields"]) == (422, {"account": "Choose one of the books' accounts"})


def names(api) -> dict[tuple[str, int], str]:
    reply = api.get(ENTRIES).json()
    return {(entry["kind"], entry["source_id"]): entry["name"] for entry in reply["entries"]}


def test_each_entry_is_named_by_its_record(api, make, database):
    deal = make.deal()
    invoice = make.invoice(deal, status="issued", number="INV-0042")
    supplier = make.organization("Northwind Software")
    bill = make.bill(supplier, "INV-881")
    orphan = make.bill(supplier, "NS-7")
    with db.writing() as conn:
        post.opening_balance(conn, cents=100, **at(TODAY))
        post.invoice_issued(conn, invoice_id=invoice, subtotal_cents=100, tax_cents=0, total_cents=100, **at(TODAY))
        post.payment_recorded(conn, payment_id=1, invoice_id=invoice, cents=100, **at(TODAY))
        post.bill_added(conn, bill_id=bill, total_cents=100, category="software", **at(TODAY))
        post.bill_paid(conn, bill_id=bill, total_cents=100, **at(TODAY))
        post.bill_added(conn, bill_id=orphan, total_cents=100, category="software", **at(TODAY))
        post.bill_added(conn, bill_id=999, total_cents=100, category="software", **at(TODAY))
    # Nothing in the app leaves a bill without its supplier, so it's done behind the database's checks.
    raw = sqlite3.connect(database)
    with raw:
        raw.execute("UPDATE bills SET organization_id = 9999 WHERE id = ?", (orphan,))
    raw.close()
    assert names(api) == {
        ("opening_balance", 1): "Opening balance",
        ("invoice", invoice): "INV-0042",
        ("payment", 1): "INV-0042",
        ("bill", bill): "Northwind Software INV-881",
        ("bill_payment", bill): "Northwind Software INV-881",
        ("bill", orphan): "NS-7",
        ("bill", 999): "Deleted bill",
    }


def reads(api, path: str) -> int:
    statements: list[str] = []

    def count(_conn, _cursor, statement, *_rest) -> None:
        statements.append(statement)

    event.listen(db.engine(), "before_cursor_execute", count)
    try:
        assert api.get(path).status_code == 200
    finally:
        event.remove(db.engine(), "before_cursor_execute", count)
    return len(statements)


def test_the_database_is_read_the_same_number_of_times_however_many_stops_or_entries(api, make):
    deal = make.deal()
    supplier = make.organization("Northwind Software")

    def add(number: int) -> None:
        invoice = make.invoice(deal, status="issued", number=f"INV-{number}")
        bill = make.bill(supplier, f"B-{number}")
        day = date(2026, number, 1)
        with db.writing() as conn:
            post.invoice_issued(conn, invoice_id=invoice, subtotal_cents=1, tax_cents=0, total_cents=1, **at(day))
            post.bill_added(conn, bill_id=bill, total_cents=1, category="software", **at(day))

    add(1)
    few = reads(api, SHEET), reads(api, ENTRIES)
    for number in range(2, 10):
        add(number)
    assert (reads(api, SHEET), reads(api, ENTRIES)) == few
    # Two grouped queries for the sheet. The page, its count, its lines and the two kinds of name.
    assert few == (2, 5)
