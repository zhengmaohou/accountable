"""The reads of the books (J9 to J12): balances, month totals and the entries behind a figure."""

import shutil
from datetime import date, timedelta
from pathlib import Path

import pytest
from accountable import books, cli, db
from conftest import NOW, TODAY, using_database
from sqlalchemy import func, select

OPENED = date(2026, 3, 1)
DAY_BEFORE = OPENED - timedelta(days=1)


def post(on: date, *lines: books.Line, record_id: int = 1, kind: str = "bill") -> None:
    entry = books.Entry(
        kind=kind,
        record_id=record_id,
        event="added",
        entry_date=on,
        label="Bill 1",
        lines=lines,
        created_by=None,
        created_at=NOW,
    )
    with db.writing() as conn:
        books.post(conn, [entry])


def move_cash(on: date, cents: int, record_id: int = 1) -> None:
    """Money coming in against Receivable, or going out for a negative amount."""
    if cents > 0:
        post(on, books.debit(books.CASH, cents), books.credit(books.RECEIVABLE, cents), record_id=record_id)
    else:
        post(on, books.credit(books.CASH, -cents), books.debit(books.RECEIVABLE, -cents), record_id=record_id)


def ok(reply):
    assert reply.status_code in (200, 201, 204), reply.text
    return reply.json() if reply.content else None


def set_opening(api, cents: int | None, on: date | None) -> None:
    body = {"company_name": "Plainsong Systems", "opening_balance_cents": cents}
    ok(api.patch("/api/settings", json={**body, "opening_balance_on": None if on is None else str(on)}))


def balances(api, on: date | None = None) -> dict[str, int]:
    reply = ok(api.get("/api/accounting/balances", params={} if on is None else {"on": str(on)}))
    return {account["account"]: int(account["balance_cents"]) for account in reply["accounts"]}


def figures(account: dict) -> tuple[int, int, int]:
    return int(account["debit_cents"]), int(account["credit_cents"]), int(account["balance_cents"])


def month_figures(api, **params) -> dict[str, dict[str, tuple[int, int, int]]]:
    """Each month's debit, credit and balance for each account."""
    reply = ok(api.get("/api/accounting/months", params=params))
    return {
        month["month"]: {account["account"]: figures(account) for account in month["accounts"]}
        for month in reply["months"]
    }


def entries(api, **params) -> list[dict]:
    return ok(api.get("/api/accounting/entries", params=params))["entries"]


def signed(account: str, line: dict) -> int:
    """A line's amount, above zero on the account's own side."""
    [found] = [each for each in books.CHART if each.key == account]
    net = line["debit_cents"] - line["credit_cents"]
    return net if found.debit_is_positive else -net


def assert_balanced(found: dict[str, int]) -> None:
    sides = {account.key: account.debit_is_positive for account in books.CHART}
    assert sum(cents if sides[account] else -cents for account, cents in found.items()) == 0


def entry_count() -> int:
    with db.reading() as conn:
        return conn.execute(select(func.count()).select_from(books.journal_entries)).scalar_one()


# First in the file, which may run first of all: building the migrated database, once for the run,
# and then the app, would together take one test over a second on a slow machine.
def test_an_unused_database_has_empty_books(database):
    assert entry_count() == 0


# Balances


def test_a_balance_counts_the_entries_dated_up_to_and_including_its_date(api):
    move_cash(TODAY, 500)
    assert balances(api, TODAY - timedelta(days=1))["cash"] == 0
    assert balances(api, TODAY)["cash"] == 500
    assert balances(api, TODAY + timedelta(days=1))["cash"] == 500
    assert balances(api)["cash"] == 500


def test_every_account_is_listed_with_its_name_and_kind(api):
    reply = ok(api.get("/api/accounting/balances"))
    assert reply["on"] == str(TODAY)
    assert [(each["account"], each["name"], each["kind"]) for each in reply["accounts"][:2]] == [
        ("cash", "Cash", "asset"),
        ("receivable", "Receivable", "asset"),
    ]
    assert len(reply["accounts"]) == len(books.CHART)


def test_a_balance_on_the_other_side_of_its_account_is_below_zero(api):
    move_cash(TODAY, -700)
    assert balances(api)["cash"] == -700
    assert balances(api)["receivable"] == 700


# The opening balance (J10)


def test_cash_from_the_opening_balances_date_on_leaves_out_what_moved_before_it(api):
    move_cash(DAY_BEFORE, 300)
    set_opening(api, 1000, OPENED)
    move_cash(OPENED, 50, record_id=2)

    before = balances(api, DAY_BEFORE)
    assert (before["cash"], before["owners_equity"]) == (300, 0)
    on_the_day = balances(api, OPENED)
    assert (on_the_day["cash"], on_the_day["owners_equity"]) == (1050, 1000 - 300)
    after = balances(api, TODAY)
    assert (after["cash"], after["owners_equity"]) == (1050, 700)
    for found in (before, on_the_day, after):
        assert_balanced(found)


def test_with_no_opening_balance_every_line_counts(api):
    move_cash(DAY_BEFORE, 300)
    assert (balances(api)["cash"], balances(api)["owners_equity"]) == (300, 0)


def test_a_zero_opening_balance_still_leaves_out_what_moved_before_it(api):
    move_cash(DAY_BEFORE, 300)
    set_opening(api, 0, OPENED)
    assert (balances(api)["cash"], balances(api)["owners_equity"]) == (0, -300)
    assert_balanced(balances(api))


@pytest.mark.parametrize(
    ("moved_to", "cash", "equity"),
    [
        (DAY_BEFORE - timedelta(days=1), 1300, 1000),
        (OPENED + timedelta(days=1), 1000, 700),
    ],
)
def test_moving_the_opening_balance_moves_what_it_leaves_out(api, moved_to, cash, equity):
    move_cash(DAY_BEFORE, 300)
    set_opening(api, 1000, OPENED)
    set_opening(api, 1000, moved_to)

    for on in (DAY_BEFORE, OPENED, OPENED + timedelta(days=1), TODAY):
        assert_balanced(balances(api, on))
    found = balances(api, TODAY)
    assert (found["cash"], found["owners_equity"]) == (cash, equity)


def test_removing_the_opening_balance_counts_every_line_again(api):
    move_cash(DAY_BEFORE, 300)
    set_opening(api, 1000, OPENED)
    set_opening(api, None, None)
    assert (balances(api)["cash"], balances(api)["owners_equity"]) == (300, 0)


def add_a_bill_paid_on(api, make, paid_on: date) -> None:
    supplier = make.organization("Kingsgate Properties Two")
    bill = {
        "organization_id": supplier,
        "bill_number": "OLD-1",
        "bill_date": str(paid_on),
        "amount_cents": 12345,
        "category": "office",
        "paid_on": str(paid_on),
    }
    ok(api.post("/api/bills", json=bill))


@pytest.fixture(scope="module", params=[date(2027, 1, 1), TODAY])
def sample_day(request, migrated_file, tmp_path_factory) -> tuple[date, Path]:
    """A day, and the sample data as seeded on it, added once for each."""
    today = request.param
    path = tmp_path_factory.mktemp("sample") / "sample.db"
    shutil.copyfile(migrated_file, path)
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(db, "local_today", lambda: today)
        with using_database(path), db.writing() as conn:
            cli.fill_sample(conn)
    return today, path


# Before the test below, so that adding the sample data is this test's setup and not also that one's.
def test_each_days_sample_data_has_entries(sample_day):
    with using_database(sample_day[1]):
        assert entry_count() > 0


@pytest.mark.parametrize("paid_before_opening", [False, True])
def test_cash_today_is_the_dashboards(sample_day, api, database, make, monkeypatch, paid_before_opening):
    today, sample_file = sample_day
    db.dispose()
    shutil.copyfile(sample_file, database)
    api.app.dependency_overrides[db.local_today] = lambda: today
    monkeypatch.setattr(db, "local_today", lambda: today)
    if paid_before_opening:
        add_a_bill_paid_on(api, make, date(2025, 6, 15))

    assert balances(api)["cash"] == int(ok(api.get("/api/cash-flow"))["cash_today"])
    assert_balanced(balances(api))


# Months (J11)


def test_months_run_across_the_turn_of_a_year_with_every_account_in_each(api):
    move_cash(date(2025, 12, 31), 100)
    move_cash(date(2026, 1, 1), 20, record_id=2)

    found = month_figures(api, **{"from": "2025-11", "to": "2026-02"})

    assert list(found) == ["2025-11", "2025-12", "2026-01", "2026-02"]
    assert found["2025-11"]["cash"] == (0, 0, 0)
    assert found["2025-12"]["cash"] == (100, 0, 100)
    assert found["2026-01"]["cash"] == (20, 0, 120)
    assert found["2026-02"]["cash"] == (0, 0, 120)
    assert found["2026-01"]["receivable"] == (0, 20, -120)
    assert all(len(month) == len(books.CHART) for month in found.values())


def test_without_months_asked_for_the_last_12_are_sent(api):
    found = month_figures(api)
    listed = list(found)
    assert (len(listed), listed[0], listed[-1]) == (12, "2025-11", "2026-10")


def test_120_months_are_the_most(api):
    assert len(month_figures(api, **{"from": "2016-11", "to": "2026-10"})) == 120


def test_months_near_the_calendars_start_stop_there(api):
    assert list(month_figures(api, to="0001-02")) == ["0001-01", "0001-02"]


def test_the_opening_months_closing_balance_follows_the_rule_but_its_movements_stay(api):
    move_cash(DAY_BEFORE, 300)
    set_opening(api, 1000, OPENED)

    found = month_figures(api, **{"from": "2026-02", "to": "2026-03"})

    assert found["2026-02"]["cash"] == (300, 0, 300)
    assert found["2026-03"]["cash"] == (1000, 0, 1000)
    assert found["2026-03"]["owners_equity"] == (0, 1000, 700)


# The entries behind a figure (J12)


@pytest.mark.parametrize("account", ["cash", "owners_equity", "receivable"])
@pytest.mark.parametrize("on", [DAY_BEFORE, OPENED, TODAY])
def test_the_entries_behind_a_balance_add_up_to_it(api, account, on):
    move_cash(DAY_BEFORE, 300)
    set_opening(api, 1000, OPENED)
    move_cash(OPENED, 50, record_id=2)

    found = entries(api, account=account, to=str(on))

    total = 0
    for entry in found:
        for line in entry["lines"]:
            # Cash from before the opening balance is Owner's equity's from its date on.
            early_cash = line["account"] == "cash" and entry["entry_date"] < str(OPENED) <= str(on)
            counted_in = "owners_equity" if early_cash else line["account"]
            if counted_in == account:
                total += signed(account, line)
    assert total == balances(api, on)[account]


def test_the_entries_behind_a_month_add_up_to_its_debits_and_credits(api):
    move_cash(date(2026, 2, 27), 300)
    move_cash(date(2026, 3, 2), 50, record_id=2)
    set_opening(api, 1000, OPENED)

    found = entries(api, account="cash", **{"from": "2026-02-01", "to": "2026-02-28"})

    assert [entry["entry_date"] for entry in found] == ["2026-02-27"]
    debits = sum(line["debit_cents"] for entry in found for line in entry["lines"] if line["account"] == "cash")
    assert debits == month_figures(api, **{"from": "2026-02", "to": "2026-02"})["2026-02"]["cash"][0]


def test_entries_come_in_date_order_then_the_order_posted(api):
    move_cash(TODAY, 1)
    move_cash(OPENED, 2, record_id=2)
    move_cash(TODAY, 3, record_id=3)

    amounts = [entry["lines"][0]["debit_cents"] for entry in entries(api)]

    assert amounts == [2, 1, 3]
    assert [entry["lines"][0]["debit_cents"] for entry in entries(api, **{"from": str(TODAY)})] == [1, 3]


def add_invoice_with_a_payment(api, make) -> tuple[int, int]:
    organization = make.organization()
    deal = make.deal(organization_id=organization, stage="won", close_date=TODAY)
    product = make.product()
    ok(api.patch("/api/settings", json={"company_name": "Plainsong Systems"}))
    invoice = ok(api.post("/api/invoices", json={"deal_id": deal}))["id"]
    ok(api.post(f"/api/invoices/{invoice}/issue", json={"lines": [{"product_id": product}]}))
    body = {"paid_on": str(TODAY), "amount_cents": 100, "method": "card"}
    payment = ok(api.post(f"/api/invoices/{invoice}/payments", json=body))["payments"][0]["id"]
    return invoice, payment


def test_each_entry_links_to_the_record_it_came_from_even_once_deleted(api, make):
    invoice, payment = add_invoice_with_a_payment(api, make)
    bill = make.organization("Northwind Software")
    body = {
        "organization_id": bill,
        "bill_number": "N-1",
        "bill_date": str(TODAY),
        "amount_cents": 5,
        "category": "other",
    }
    bill_id = ok(api.post("/api/bills", json={**body, "paid_on": str(TODAY)}))["id"]
    set_opening(api, 1000, OPENED)
    ok(api.delete(f"/api/invoices/{invoice}/payments/{payment}"))
    ok(api.delete(f"/api/bills/{bill_id}"))

    linked = {(entry["kind"], entry["event"]): entry["record"] for entry in entries(api)}

    assert linked["opening_balance", "set"] == {"type": "settings", "id": None}
    assert linked["invoice", "issued"] == {"type": "invoice", "id": invoice}
    for event in ("recorded", "deleted"):
        assert linked["payment", event] == {"type": "invoice", "id": invoice}
    for kind in ("bill", "bill_payment"):
        assert linked[kind, "deleted"] == {"type": "bill", "id": bill_id}


def test_an_entry_says_who_made_it_when_and_what_reversed_it(api, make):
    invoice, payment = add_invoice_with_a_payment(api, make)
    ok(api.delete(f"/api/invoices/{invoice}/payments/{payment}"))

    [_, recorded, deleted] = entries(api)

    assert recorded["created_by"]["name"] == "Alex Rivera"
    assert recorded["created_at"] == "2026-10-31T15:00:00Z"
    assert (recorded["reversed_by_id"], recorded["reverses_id"]) == (deleted["id"], None)
    assert (deleted["reversed_by_id"], deleted["reverses_id"]) == (None, recorded["id"])
    assert recorded["label"].startswith("Payment on INV-0001")


# Sums and bad requests


def test_sums_past_what_a_javascript_number_holds_are_sent_as_exact_digits(api):
    huge = 2**53 + 1
    move_cash(TODAY, huge)
    reply = ok(api.get("/api/accounting/balances"))
    assert reply["accounts"][0]["balance_cents"] == str(huge)
    [month] = ok(api.get("/api/accounting/months", params={"from": "2026-10"}))["months"]
    assert month["accounts"][0]["debit_cents"] == str(huge)


@pytest.mark.parametrize(
    ("address", "field"),
    [
        ("balances?on=tomorrow", "on"),
        ("balances?on=2026-02-30", "on"),
        ("months?from=2026-13", "from"),
        ("months?to=2026-1", "to"),
        ("months?from=0000-01", "from"),
        ("months?from=2026-05&to=2026-04", "to"),
        ("months?from=2016-10&to=2026-10", "to"),
        ("entries?from=2026", "from"),
        ("entries?to=soon", "to"),
        ("entries?account=savings", "account"),
    ],
)
def test_a_bad_date_month_or_account_is_refused(api, address, field):
    reply = api.get(f"/api/accounting/{address}")
    assert reply.status_code == 422, reply.text
    assert field in reply.json()["fields"]
