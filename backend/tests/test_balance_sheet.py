"""The balance sheet's read (Z1 to Z6, Z17, Z19) and the entries behind its figures (Z14, Z18)."""

from datetime import date, timedelta

import pytest
from accountable import books, cli, db
from accountable.accounting.router import balance_sheet
from accountable.bills.tables import bills
from accountable.company.tables import company_settings
from accountable.invoices.tables import invoices, payments
from conftest import NOW, TODAY, insert_row
from sqlalchemy import event, select

SHEET, BALANCES = "/api/accounting/balance-sheet", "/api/accounting/balances"
ENTRIES = "/api/accounting/entries"
OWNED = ("cash", "receivable")
OWED = ("payable", "tax_payable", "owners_equity", "profit")
FIGURES = OWNED + OWED
EXPENSES = tuple(account.key for account in books.CHART if account.kind == "expense")
ACCOUNTS = {key: (key,) for key in FIGURES} | {"profit": (books.REVENUE, *EXPENSES)}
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


def post(
    kind: str, record_id: int, on: date, *lines: books.Line, event: str = "added", invoice_id: int | None = None
) -> None:
    entry = books.Entry(
        kind=kind,
        record_id=record_id,
        invoice_id=invoice_id,
        event=event,
        entry_date=on,
        label=f"{kind} {record_id}",
        lines=lines,
        created_by=None,
        created_at=NOW,
    )
    with db.writing() as conn:
        books.post(conn, [entry])


def open_with(cents: int, on: date) -> None:
    lines = (books.debit(books.CASH, abs(cents)), books.credit(books.OWNERS_EQUITY, abs(cents)))
    if cents < 0:
        lines = tuple(line.swapped() for line in lines)
    with db.writing() as conn:
        conn.execute(company_settings.update().values(opening_balance_cents=cents, opening_balance_on=on))
    post(books.OPENING_BALANCE, 1, on, *lines, event="set")


def issue(number: int, on: date, subtotal: int, tax: int = 0) -> None:
    post(
        books.INVOICE,
        number,
        on,
        books.debit(books.RECEIVABLE, subtotal + tax),
        books.credit(books.REVENUE, subtotal),
        books.credit(books.TAX_PAYABLE, tax),
        event="issued",
        invoice_id=number,
    )


def pay(number: int, on: date, cents: int) -> None:
    lines = (books.debit(books.CASH, cents), books.credit(books.RECEIVABLE, cents))
    post(books.PAYMENT, number, on, *lines, event="recorded", invoice_id=1)


def add_bill(number: int, on: date, cents: int, category: str = "other") -> None:
    post(
        books.BILL,
        number,
        on,
        books.debit(books.expense_account(category), cents),
        books.credit(books.PAYABLE, cents),
    )


def pay_bill(number: int, on: date, cents: int) -> None:
    lines = (books.debit(books.PAYABLE, cents), books.credit(books.CASH, cents))
    post(books.BILL_PAYMENT, number, on, *lines, event="paid")


def reverse(kind: str, record_id: int, event: str) -> None:
    with db.writing() as conn:
        books.reverse(conn, kind, record_id, event, None, NOW)


def stops(api) -> dict[str, dict]:
    reply = api.get(SHEET)
    assert reply.status_code == 200, reply.text
    return {stop["on"]: stop for stop in reply.json()["stops"]}


def figures(stop: dict) -> dict[str, int]:
    return {key: int(stop[f"{key}_cents"]) for key in (*FIGURES, "owned", "owed", "difference")}


@pytest.fixture
def books_filled(api):
    """Jan 1: $10,000.00 opening balance. Feb 10: invoice for $1,000.00 and $100.00 tax. Mar 5: $600.00 paid.
    Mar 20: a $550.00 software bill, paid Apr 2. Nov 1, tomorrow: a $5.00 bill."""
    open_with(1_000_000, date(2026, 1, 1))
    issue(1, date(2026, 2, 10), 100_000, 10_000)
    pay(1, date(2026, 3, 5), 60_000)
    add_bill(1, date(2026, 3, 20), 55_000, "software")
    pay_bill(1, date(2026, 4, 2), 55_000)
    add_bill(2, date(2026, 11, 1), 500)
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


def test_each_stop_equals_the_balances_on_its_date(books_filled):
    for day, stop in stops(books_filled).items():
        found = books_filled.get(BALANCES, params={"on": day}).json()["accounts"]
        balances = {account["account"]: int(account["balance_cents"]) for account in found}
        mine = figures(stop)
        assert {key: mine[key] for key in FIGURES if key != "profit"} == {
            key: balances[key] for key in FIGURES if key != "profit"
        }
        expenses = sum(balance for key, balance in balances.items() if key.startswith("expense_"))
        assert mine["profit"] == balances["revenue"] - expenses


def test_a_date_counts_its_own_entries_and_none_after_today(books_filled):
    found = stops(books_filled)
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
    pay(2, date(2026, 9, 30), 100)
    assert figures(stops(books_filled)["2026-09-30"])["receivable"] == 49_900
    assert figures(stops(books_filled)["2026-08-31"])["receivable"] == 50_000


def test_a_later_void_changes_the_earlier_stops(books_filled):
    reverse(books.BILL, 1, "deleted")
    march = figures(stops(books_filled)["2026-03-31"])
    assert (march["payable"], march["profit"]) == (0, 100_000)


def test_profit_takes_in_entries_from_before_the_twelve_months(api):
    issue(1, date(2020, 5, 1), 900)
    add_bill(1, date(2021, 5, 1), 400, "travel")
    assert {figures(stop)["profit"] for stop in stops(api).values()} == {500}


def test_cash_from_before_the_opening_balance_is_owners_equity_and_so_are_its_entries(api):
    issue(1, date(2026, 1, 5), 1_000)
    pay(1, date(2026, 1, 10), 300)
    open_with(5_000, date(2026, 3, 1))
    found = stops(api)
    before, after = figures(found["2026-02-28"]), figures(found["2026-03-31"])
    assert (before["cash"], before["owners_equity"]) == (300, 0)
    assert (after["cash"], after["owners_equity"], after["difference"]) == (5_000, 4_700, 0)
    asked = {"account": "owners_equity", "to": "2026-03-31", "limit": 100}
    reply = api.get(ENTRIES, params=asked).json()
    assert [(entry["kind"], [line["counted_in"] for line in entry["lines"]]) for entry in reply["entries"]] == [
        ("opening_balance", ["cash", "owners_equity"]),
        ("payment", ["owners_equity", "receivable"]),
    ]
    assert api.get(ENTRIES, params={**asked, "account": "cash"}).json()["total"] == 1


def test_the_totals_are_equal_after_each_kind_of_event(api):
    def check():
        for stop in stops(api).values():
            assert (stop["difference_cents"], stop["owned_cents"]) == ("0", stop["owed_cents"])

    day = date(2026, 3, 1)
    open_with(-5_000, day)
    check()
    issue(1, day, 100, 10)
    check()
    pay(1, day, 110)
    check()
    add_bill(1, day, 70, "office")
    check()
    pay_bill(1, day, 70)
    check()
    for kind, event_name in [
        (books.BILL_PAYMENT, "unpaid"),
        (books.BILL, "deleted"),
        (books.PAYMENT, "deleted"),
        (books.INVOICE, "voided"),
        (books.OPENING_BALANCE, "removed"),
    ]:
        reverse(kind, 1, event_name)
        check()


def test_unbalanced_lines_in_the_database_are_sent_as_a_difference_at_each_stop_they_count(books_filled):
    with db.writing() as conn:
        values = {"kind": "bill", "record_id": 9, "event": "added", "label": "Bill 9", "created_at": NOW}
        entry = insert_row(conn, books.journal_entries, entry_date=date(2026, 6, 1), **values)
        line = {"account": "cash", "debit_cents": 12_000, "credit_cents": 0, "created_at": NOW}
        insert_row(conn, books.journal_lines, entry_id=entry, **line)
    found = stops(books_filled)
    assert found["2026-05-31"]["difference_cents"] == "0"
    june = figures(found["2026-06-30"])
    assert (june["difference"], june["owned"] - june["owed"]) == (12_000, 12_000)


def test_an_overdraft_and_a_loss_are_below_zero(api):
    add_bill(1, date(2026, 1, 5), 500)
    pay_bill(1, date(2026, 1, 5), 500)
    today = figures(stops(api)[TODAY.isoformat()])
    assert (today["cash"], today["profit"], today["owned"], today["owed"]) == (-500, -500, -500, -500)


def test_empty_books_are_all_zero(api):
    for stop in stops(api).values():
        assert set(figures(stop).values()) == {0}


def test_sums_past_2_to_the_53_cents_are_exact_strings(api):
    big = 2**52 + 1
    for number in range(3):
        add_bill(number + 1, date(2026, 3, 1), big, "software")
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
def test_the_entries_behind_each_figure_add_up_to_it(books_filled, day):
    stop = figures(stops(books_filled)[day.isoformat()])
    for key, wanted in ACCOUNTS.items():
        reply = books_filled.get(ENTRIES, params={"account": list(wanted), "to": day.isoformat(), "limit": 500}).json()
        net = sum(
            line["debit_cents"] - line["credit_cents"]
            for entry in reply["entries"]
            for line in entry["lines"]
            if line["account"] in wanted
        )
        assert (net if key in OWNED else -net) == stop[key], key


def test_entries_of_several_accounts_come_once_each_with_the_total_and_paging(books_filled):
    wanted = ["cash", "receivable"]
    reply = books_filled.get(ENTRIES, params={"account": wanted, "limit": 500}).json()
    ids = [entry["id"] for entry in reply["entries"]]
    # The payment has a line on both, and is listed once.
    assert (reply["total"], len(ids), len(set(ids))) == (4, 4, 4)
    pages = [
        books_filled.get(ENTRIES, params={"account": wanted, "limit": 3, "offset": offset}).json() for offset in (0, 3)
    ]
    assert [page["total"] for page in pages] == [4, 4]
    assert [entry["id"] for page in pages for entry in page["entries"]] == ids


def test_one_bad_account_among_good_ones_is_refused_beside_account(books_filled):
    reply = books_filled.get(ENTRIES, params={"account": ["cash", "bank"]})
    assert (reply.status_code, reply.json()["fields"]) == (422, {"account": "Choose an account from the chart"})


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


def test_the_database_is_read_the_same_number_of_times_however_many_stops_or_entries(api):
    paged = f"{ENTRIES}?limit=100"
    issue(1, date(2026, 1, 1), 1)
    few = reads(api, SHEET), reads(api, paged)
    for number in range(2, 10):
        issue(number, date(2026, number, 1), 1)
        add_bill(number, date(2026, number, 1), 1)
    assert (reads(api, SHEET), reads(api, paged)) == few
    # The opening balance's date and the totals. The ids, the page and its lines.
    assert few == (2, 3)
