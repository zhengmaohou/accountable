import base64
import re
import shutil
from collections import Counter
from datetime import date, datetime, timedelta
from itertools import pairwise
from pathlib import Path
from typing import Any

import pytest
from accountable import cli, db, months, sample
from accountable.company import logo, schemas, tax
from accountable.company import sample_data as company_samples
from accountable.company.tables import company_settings, number_counters
from accountable.crm import rules, sample_data
from accountable.crm.tables import activities, contacts, deals, organizations, stage_changes
from accountable.invoices import rules as invoice_rules
from accountable.invoices import sample_data as invoice_samples
from accountable.invoices.tables import METHODS, invoice_lines, invoice_payments, invoices
from accountable.products import sample_data as product_samples
from accountable.products.tables import name_key, products
from accountable.users import TEAMMATES, users
from conftest import using_database
from sqlalchemy import select

# The 1st, the 15th and the last day of months of each length, where the sample invoices' dates are tightest (IN36).
DAYS = [
    date(2027, 1, 1),
    date(2027, 3, 1),
    date(2028, 2, 29),
    date(2027, 1, 31),
    date(2026, 10, 31),
    date(2026, 7, 14),
    date(2027, 2, 28),
    date(2027, 4, 15),
    date(2026, 11, 30),
    date(2026, 12, 25),
]


def rows_of(conn, table):
    return conn.execute(select(table)).all()


class SeededDays:
    """Each seeding day's database, kept while this file's tests run, with the rows read from it so far."""

    def __init__(self, folder: Path, migrated_file: Path):
        self.folder = folder
        self.migrated_file = migrated_file
        self.rows: dict[date, dict] = {}
        self.billing: dict[date, dict] = {}

    def database(self, today: date) -> Path:
        return self.folder / f"{today}.db"

    def seeded(self, today: date) -> dict:
        """The CRM's, the products' and the company's sample data for the day, filled the first time it's asked for."""
        if today not in self.rows:
            shutil.copyfile(self.migrated_file, self.database(today))
            with using_database(self.database(today)):
                with db.writing() as conn:
                    sample_data.fill(conn, today)
                    product_samples.fill(conn, today)
                    company_samples.fill(conn, datetime.combine(today, datetime.min.time()))
                with db.reading() as conn:
                    self.rows[today] = {
                        "today": today,
                        "organizations": rows_of(conn, organizations),
                        "contacts": rows_of(conn, contacts),
                        "deals": rows_of(conn, deals),
                        "activities": rows_of(conn, activities),
                        "stage_changes": rows_of(conn, stage_changes),
                        "products": rows_of(conn, products),
                        "users": rows_of(conn, users),
                    }
        return self.rows[today]

    def billed(self, today: date) -> dict:
        """The day's sample invoices, added to its database the first time they're asked for.

        They go in apart from the rest, so that no one test waits for both.
        """
        if today not in self.billing:
            self.seeded(today)
            with using_database(self.database(today)):
                with db.writing() as conn:
                    invoice_samples.fill(conn, today)
                with db.reading() as conn:
                    self.billing[today] = {
                        "invoices": rows_of(conn, invoices),
                        "invoice_lines": rows_of(conn, invoice_lines),
                        "invoice_payments": rows_of(conn, invoice_payments),
                        "counters": rows_of(conn, number_counters),
                    }
        return self.billing[today]


@pytest.fixture(scope="module")
def seeded_days(tmp_path_factory, migrated_file) -> SeededDays:
    return SeededDays(tmp_path_factory.mktemp("seeded"), migrated_file)


@pytest.fixture(params=DAYS, ids=str)
def seeded(request, seeded_days) -> dict:
    """The rows for one seeding day. The tests only read them, so each day is seeded once."""
    return seeded_days.seeded(request.param)


def months_back(today: date, count: int) -> list[tuple[int, int]]:
    index = today.year * 12 + today.month - 1
    return [((index - back) // 12, (index - back) % 12 + 1) for back in range(count)]


def test_activity_types_are_spread_through_the_working_day(seeded):
    for kind in ("call", "email", "note"):
        hours = {row.occurred_at.hour for row in seeded["activities"] if row.type == kind}
        assert len(hours) >= 6


def test_the_amounts(seeded):
    assert len(seeded["organizations"]) == 24
    assert len(seeded["contacts"]) == 75
    assert len(seeded["deals"]) == 80
    assert len(seeded["activities"]) == 300
    assert len(seeded["products"]) == 12


def test_products_have_cents_and_archived_ones_and_fit_the_sample_deals(seeded):
    rows = seeded["products"]
    assert sum(row.unit_price_cents % 100 != 0 for row in rows) >= 3
    assert sum(not row.active for row in rows) == 2
    largest_deal = max(row.value for row in seeded["deals"])
    assert all(0 < row.unit_price_cents < largest_deal * 100 for row in rows)


def test_product_names_are_unique_and_keyed(seeded):
    rows = seeded["products"]
    assert all(row.name_key == name_key(row.name) for row in rows)
    assert len({row.name_key for row in rows}) == len(rows)


def test_one_product_description_has_two_lines_and_one_is_blank(seeded):
    descriptions = [row.description for row in seeded["products"]]
    assert sum(description is None for description in descriptions) == 1
    assert sum("\n" in description for description in descriptions if description) == 1


def test_archived_products_were_last_changed_by_another_teammate(seeded):
    for row in seeded["products"]:
        if not row.active:
            assert row.updated_by != row.created_by, row.name
            assert row.updated_at > row.created_at, row.name


def test_at_least_six_industries(seeded):
    assert len({row.industry for row in seeded["organizations"]}) >= 6


def test_every_status(seeded):
    assert {row.status for row in seeded["contacts"]} == {"lead", "qualified", "customer"}


def test_every_won_deals_main_contact_is_a_customer(seeded):
    status = {row.id: row.status for row in seeded["contacts"]}
    for deal in seeded["deals"]:
        if deal.stage == "won":
            assert status[deal.main_contact_id] == "customer"


def test_open_deals(seeded):
    today = seeded["today"]
    open_deals = [row for row in seeded["deals"] if row.stage in rules.OPEN_STAGES]
    assert len(open_deals) == 36
    assert {row.stage for row in open_deals} == set(rules.OPEN_STAGES)
    assert sum(rules.is_late(row.stage, row.close_date, today) for row in open_deals) >= 5

    index = today.year * 12 + today.month - 1
    coming = {(row.close_date.year, row.close_date.month) for row in open_deals}
    for ahead in (1, 2, 3):
        assert ((index + ahead) // 12, (index + ahead) % 12 + 1) in coming


def test_closed_deals(seeded):
    stages = Counter(row.stage for row in seeded["deals"])
    assert stages["won"] == 32
    assert stages["lost"] == 12


def test_a_win_in_every_month_with_none_in_the_future(seeded):
    today = seeded["today"]
    won = [row for row in seeded["deals"] if row.stage == "won"]
    assert all(row.close_date <= today for row in won)
    months = Counter((row.close_date.year, row.close_date.month) for row in won)
    assert all(months[month] >= 1 for month in months_back(today, 12))
    assert set(months) <= set(months_back(today, 12))


def test_lost_deals_are_never_in_the_future(seeded):
    assert all(row.close_date <= seeded["today"] for row in seeded["deals"] if row.stage == "lost")


def test_at_least_two_wins_this_month(seeded):
    today = seeded["today"]
    this_month = [
        row
        for row in seeded["deals"]
        if row.stage == "won" and (row.close_date.year, row.close_date.month) == (today.year, today.month)
    ]
    assert len(this_month) >= 2


def test_revenue_trends_upward(seeded):
    today = seeded["today"]
    revenue = Counter()
    for row in seeded["deals"]:
        if row.stage == "won":
            revenue[(row.close_date.year, row.close_date.month)] += row.value
    series = [revenue[month] for month in reversed(months_back(today, 12))]
    assert sum(series[6:]) > sum(series[:6])


def test_activities(seeded):
    today = seeded["today"]
    rows = seeded["activities"]
    assert {row.type for row in rows} == {"note", "call", "email"}
    waiting = [row for row in rows if row.follow_up_date and not row.follow_up_done]
    assert sum(row.follow_up_date < today for row in waiting) >= 6
    assert sum(row.follow_up_date >= today for row in waiting) >= 10


def test_nothing_logged_is_in_the_future(seeded):
    limit = datetime.combine(seeded["today"] + timedelta(days=1), datetime.min.time()) + timedelta(hours=14)
    assert all(row.occurred_at < limit for row in seeded["activities"])


def test_dates_follow_the_seeding_day(database):
    first = date(2026, 10, 31)
    later = date(2027, 2, 14)
    with db.writing() as conn:
        sample_data.fill(conn, first)
    with db.reading() as conn:
        early = max(row.close_date for row in rows_of(conn, deals))
    with db.writing() as conn:
        for table in (activities, stage_changes, deals, contacts, organizations):
            conn.execute(table.delete())
        sample_data.fill(conn, later)
    with db.reading() as conn:
        late = max(row.close_date for row in rows_of(conn, deals))
    assert late > early


def test_every_deal_has_a_full_stage_history(seeded):
    changes: dict[int, list] = {}
    for row in sorted(seeded["stage_changes"], key=lambda change: change.id):
        changes.setdefault(row.deal_id, []).append(row)

    for deal in seeded["deals"]:
        steps = changes.get(deal.id, [])
        if deal.stage == "new":
            assert steps == []
            continue
        assert steps, deal.name
        assert steps[0].from_stage == "new"
        assert steps[-1].to_stage == deal.stage
        for before, after in pairwise(steps):
            assert before.to_stage == after.from_stage
            assert before.changed_at < after.changed_at


def test_only_example_addresses(seeded):
    for row in seeded["contacts"]:
        assert row.email.endswith(".example")
    for row in seeded["organizations"]:
        assert row.website.endswith(".example")


def test_the_same_content_each_time(database):
    def snapshot(conn):
        return (
            [
                tuple(row)
                for row in conn.execute(select(deals.c.name, deals.c.stage, deals.c.value, deals.c.close_date))
            ],
            [tuple(row) for row in conn.execute(select(contacts.c.name, contacts.c.email))],
            [tuple(row) for row in conn.execute(select(activities.c.type, activities.c.description))],
            [
                tuple(row)
                for row in conn.execute(
                    select(products.c.name, products.c.description, products.c.unit_price_cents, products.c.active)
                )
            ],
        )

    day = date(2026, 10, 31)
    with db.writing() as conn:
        sample_data.fill(conn, day)
        product_samples.fill(conn, day)
        first = snapshot(conn)
        for table in (activities, stage_changes, deals, contacts, organizations, products):
            conn.execute(table.delete())
        sample_data.fill(conn, day)
        product_samples.fill(conn, day)
        assert snapshot(conn) == first


def test_won_and_lost_columns_start_newest_first(seeded):
    for stage in ("won", "lost"):
        column = sorted((row for row in seeded["deals"] if row.stage == stage), key=lambda row: row.position)
        dates = [row.close_date for row in column]
        assert dates == sorted(dates, reverse=True)


TEAMMATE_IDS = {teammate.id for teammate in TEAMMATES}
RECORDS = ("organizations", "contacts", "deals", "activities", "products")


def test_the_four_made_up_teammates_with_robin_having_no_name(seeded):
    assert {(row.name, row.email) for row in seeded["users"]} == {
        ("Alex Rivera", "alex.rivera@accountable.example"),
        ("Dana Whitfield", "dana.whitfield@accountable.example"),
        ("Theo Brandt", "theo.brandt@accountable.example"),
        (None, "robin@accountable.example"),
    }
    assert {row.id for row in seeded["users"]} == TEAMMATE_IDS


def test_no_teammate_shares_a_name_with_a_sample_contact(seeded):
    contact_words = {word for row in seeded["contacts"] for word in row.name.split()}
    for teammate in TEAMMATES:
        assert not set((teammate.name or "").split()) & contact_words, teammate.name


def test_every_record_and_stage_change_is_put_down_to_a_teammate(seeded):
    for kind in RECORDS:
        for row in seeded[kind]:
            assert row.created_by in TEAMMATE_IDS, kind
            assert row.updated_by in TEAMMATE_IDS, kind
    assert {row.created_by for row in seeded["stage_changes"]} == TEAMMATE_IDS


def test_each_teammate_added_some_of_each_kind(seeded):
    for kind in RECORDS:
        assert {row.created_by for row in seeded[kind]} == TEAMMATE_IDS, kind


@pytest.mark.parametrize("kind", ["organizations", "contacts", "deals", "products"])
def test_some_records_were_last_changed_by_another_teammate_since(seeded, kind):
    changed = [row for row in seeded[kind] if row.updated_by != row.created_by]
    assert len(changed) >= (4 if kind == "products" else 5)
    assert all(row.updated_at > row.created_at for row in changed)


@pytest.mark.parametrize("kind", RECORDS)
def test_nothing_was_changed_before_it_was_added_or_after_today(seeded, kind):
    limit = datetime.combine(seeded["today"] + timedelta(days=1), datetime.min.time()) + timedelta(hours=14)
    for row in seeded[kind]:
        assert row.created_at <= row.updated_at < limit


@pytest.mark.parametrize("kind", ["organizations", "contacts", "deals", "products"])
def test_records_nobody_changed_have_one_moment_for_both_times(seeded, kind):
    unchanged = [row for row in seeded[kind] if row.updated_at == row.created_at]
    assert unchanged
    assert all(row.updated_by == row.created_by for row in unchanged)


# B12, as the spec lists it.
SAMPLE_COMPANY: dict[str, Any] = {
    "company_name": "Plainsong Systems",
    "address": "48 Orchard Row, Suite 210\nBrooklyn, NY 11201",
    "email": "accounts@plainsong.example",
    "phone": "(718) 555-0142",
    "tax_label": "Sales tax",
    "tax_rate": 8875,
    "payment_terms_days": 30,
    "quote_prefix": "QT-",
    "invoice_prefix": "INV-",
    "design": "modern",
    "accent_color": "#3B4CCA",
}


def test_a_new_database_gets_the_sample_company_from_dana_whitfield_on_the_seeding_day(database, monkeypatch):
    seeded_at = datetime(2027, 3, 1, 14, 3)
    monkeypatch.setattr(db, "local_today", lambda: seeded_at.date())
    monkeypatch.setattr(db, "utc_now", lambda: seeded_at)
    with db.writing() as conn:
        cli.fill_sample(conn)
    with db.reading() as conn:
        [settings] = [dict(row._mapping) for row in conn.execute(select(company_settings))]
    assert {name: settings[name] for name in SAMPLE_COMPANY} == SAMPLE_COMPANY
    assert settings["updated_by"] == "teammate-dana-whitfield"
    assert settings["updated_at"] == seeded_at


def test_the_sample_company_has_a_logo_that_passes_the_logos_own_checks(database):
    # The company's own fill, which the test above shows a new database gets, so this one needn't fill the rest.
    with db.writing() as conn:
        company_samples.fill(conn, datetime(2027, 3, 1, 14, 3))
    with db.reading() as conn:
        settings = conn.execute(select(company_settings)).one()
    file = Path(company_samples.__file__).with_name("sample_logo.png").read_bytes()
    checked = logo.read(base64.b64encode(file).decode())
    assert (settings.logo, settings.logo_type, settings.logo_fingerprint) == (file, "image/png", checked.fingerprint)
    assert len(file) < 100_000


def test_the_sample_accent_color_is_dark_enough_to_read_on_white():
    assert f"{schemas.contrast_on_white(SAMPLE_COMPANY['accent_color']):.2f}" == "6.83"


def test_the_sample_company_points_at_nothing_real():
    assert SAMPLE_COMPANY["email"].endswith(".example")
    assert re.fullmatch(r"\(\d{3}\) 555-01\d\d", SAMPLE_COMPANY["phone"])  # 555-0100 to 555-0199


@pytest.mark.parametrize(
    ("day", "months", "day_of_month", "expected"),
    [
        (date(2026, 10, 31), 1, None, date(2026, 11, 30)),  # A shorter month keeps to its last day.
        (date(2026, 10, 31), 3, None, date(2027, 1, 31)),  # Across the turn of a year.
        (date(2027, 1, 15), -2, None, date(2026, 11, 15)),  # And back across it.
        (date(2028, 1, 31), 1, None, date(2028, 2, 29)),  # A leap year's February.
        (date(2026, 10, 31), -12, 28, date(2025, 10, 28)),  # A chosen day of the month.
        (date(2026, 10, 5), 4, 31, date(2027, 2, 28)),  # A chosen day the month doesn't have.
    ],
)
def test_any_areas_sample_data_can_count_in_months(day, months, day_of_month, expected):
    assert sample.add_months(day, months, day_of_month) == expected


# Sample invoices and payments (IN35 to IN37)


class Billed:
    """One seeding day's invoices, with what each one's lines add up to, what's been paid and what it shows as."""

    def __init__(self, seeded: dict, billing: dict):
        self.today: date = seeded["today"]
        self.invoices = billing["invoices"]
        self.payments = billing["invoice_payments"]
        self.counters = billing["counters"]
        self.deals = {deal.id: deal for deal in seeded["deals"]}
        self.lines: dict[int, list] = {invoice.id: [] for invoice in self.invoices}
        for line in billing["invoice_lines"]:
            self.lines[line.invoice_id].append(line)
        self.paid = Counter()
        for payment in self.payments:
            self.paid[payment.invoice_id] += payment.amount_cents
        first = months.last_months(self.today)[0].key
        self.won = [
            deal for deal in seeded["deals"] if deal.stage == "won" and months.month_key(deal.close_date) >= first
        ]

    def shown(self, invoice) -> str:
        return invoice_rules.shows_as(invoice.status, invoice.due_on, self.paid[invoice.id], self.today)

    def showing(self, status: str) -> list:
        return [invoice for invoice in self.invoices if self.shown(invoice) == status]

    def balance(self, invoice) -> int:
        return invoice.total_cents - self.paid[invoice.id]

    def days_late(self, invoice) -> int:
        return (self.today - invoice.due_on).days

    def replacement(self):
        """The second invoice for the deal whose first one was voided."""
        [void] = self.showing("void")
        [other] = [invoice for invoice in self.invoices if invoice.deal_id == void.deal_id and invoice.id != void.id]
        return void, other


@pytest.fixture
def billed(seeded, seeded_days) -> Billed:
    return Billed(seeded, seeded_days.billed(seeded["today"]))


def test_every_won_deal_of_the_last_12_months_has_an_invoice(billed):
    assert len(billed.won) == 32
    per_deal = Counter(invoice.deal_id for invoice in billed.invoices)
    assert set(per_deal) == {deal.id for deal in billed.won}
    assert len(billed.invoices) == 33
    assert sorted(per_deal.values()) == [1] * 31 + [2]


def test_one_invoice_is_void_and_replaced_by_a_second_for_the_same_deal(billed):
    void, other = billed.replacement()
    assert billed.shown(other) != "void"
    assert void.issued_on < other.issued_on <= billed.today
    assert (billed.today - other.issued_on).days <= 30
    assert billed.paid[void.id] == 0
    assert [(line.description, line.quantity, line.unit_price_cents) for line in billed.lines[other.id]] == [
        (line.description, line.quantity, line.unit_price_cents) for line in billed.lines[void.id]
    ]


def test_each_invoice_has_two_to_four_lines_that_add_up_to_exactly_its_deals_value(billed, seeded):
    on_the_list = {product.id: product for product in seeded["products"]}
    for invoice in billed.invoices:
        lines = sorted(billed.lines[invoice.id], key=lambda line: line.position)
        assert 2 <= len(lines) <= 4, invoice.id
        assert [line.position for line in lines] == list(range(len(lines)))
        assert sum(line.quantity * line.unit_price_cents for line in lines) == billed.deals[invoice.deal_id].value * 100
        for line in lines:
            assert line.description == on_the_list[line.product_id].name
            assert line.quantity >= 1 and line.unit_price_cents > 0
        assert len({line.product_id for line in lines}) == len(lines)


def test_most_lines_are_at_the_price_list_and_one_on_each_invoice_is_adjusted(billed, seeded):
    list_price = {product.id: product.unit_price_cents for product in seeded["products"]}
    for invoice in billed.invoices:
        adjusted = [line for line in billed.lines[invoice.id] if line.unit_price_cents != list_price[line.product_id]]
        assert len(adjusted) <= 1, invoice.id


def test_issued_sample_invoices_keep_the_sample_companys_details_and_its_tax(billed, seeded):
    customers = {organization.name for organization in seeded["organizations"]}
    issued = [invoice for invoice in billed.invoices if invoice.status != "draft"]
    assert len(issued) == 30
    for invoice in issued:
        subtotal = billed.deals[invoice.deal_id].value * 100
        assert (invoice.company_name, invoice.tax_label, invoice.tax_rate) == ("Plainsong Systems", "Sales tax", 8875)
        assert invoice.subtotal_cents == subtotal
        assert invoice.tax_cents == tax.tax_on(subtotal, 8875)
        assert invoice.total_cents == subtotal + invoice.tax_cents
        assert invoice.due_on == invoice.issued_on + timedelta(days=30)
        assert invoice.bill_to.split("\n")[0] in customers


def test_each_is_issued_on_its_deals_close_date_or_within_a_few_days_and_never_after_today(billed):
    _void, replacement = billed.replacement()
    for invoice in billed.invoices:
        if invoice.status == "draft" or invoice.id == replacement.id:
            continue
        after = (invoice.issued_on - billed.deals[invoice.deal_id].close_date).days
        assert 0 <= after <= 4, invoice.number
        assert invoice.issued_on <= billed.today


def test_sample_invoices_are_numbered_in_the_order_issued_with_no_gaps(billed):
    issued = sorted((invoice for invoice in billed.invoices if invoice.number), key=lambda invoice: invoice.number)
    assert [invoice.number for invoice in issued] == [f"INV-{number:04d}" for number in range(1, 31)]
    assert [invoice.issued_on for invoice in issued] == sorted(invoice.issued_on for invoice in issued)
    assert [(counter.kind, counter.last_number) for counter in billed.counters] == [("invoice", 30)]
    assert all(invoice.number is None and invoice.issued_on is None for invoice in billed.showing("draft"))


def test_every_status_is_there_with_most_of_them_paid(billed):
    counts = Counter(billed.shown(invoice) for invoice in billed.invoices)
    assert set(counts) == {"draft", "issued", "part_paid", "overdue", "paid", "void"}
    assert counts["paid"] > len(billed.invoices) / 2
    assert counts["draft"] >= 3
    assert counts["issued"] >= 2
    assert counts["part_paid"] >= 3
    assert counts["overdue"] >= 5
    assert counts["void"] == 1


def test_the_drafts_are_on_the_newest_wins(billed):
    drafts = {invoice.deal_id for invoice in billed.showing("draft")}
    oldest_draft = min(billed.deals[deal].close_date for deal in drafts)
    assert all(deal.close_date <= oldest_draft for deal in billed.won if deal.id not in drafts)


def test_the_overdue_invoices_owe_different_amounts_with_one_in_each_late_block(billed):
    overdue = billed.showing("overdue")
    balances = [billed.balance(invoice) for invoice in overdue]
    assert len(set(balances)) == len(balances)
    late = [billed.days_late(invoice) for invoice in overdue]
    assert [day for day in late if 1 <= day <= 30]
    assert [day for day in late if 31 <= day <= 60]
    assert [day for day in late if 61 <= day <= 90]
    assert [day for day in late if day > 90]
    assert any(billed.paid[invoice.id] for invoice in overdue) and not all(
        billed.paid[invoice.id] for invoice in overdue
    )


def test_what_is_owed_is_never_more_than_was_billed_and_a_paid_invoice_owes_nothing(billed):
    for invoice in billed.invoices:
        if invoice.status == "draft":
            assert billed.paid[invoice.id] == 0
        elif invoice.status == "paid":
            assert billed.balance(invoice) == 0
        else:
            assert 0 < billed.balance(invoice) <= invoice.total_cents, invoice.number


def test_about_thirty_payments_by_every_method_with_some_invoices_paid_in_two(billed):
    assert 25 <= len(billed.payments) <= 45
    assert {payment.method for payment in billed.payments} == set(METHODS)
    assert all(payment.amount_cents > 0 and payment.paid_on <= billed.today for payment in billed.payments)
    per_invoice = Counter(payment.invoice_id for payment in billed.payments)
    in_two = [invoice for invoice in billed.showing("paid") if per_invoice[invoice.id] == 2]
    assert len(in_two) >= 3
    assert any(payment.reference for payment in billed.payments)


def test_a_payment_in_each_of_the_last_12_months_this_month_included(billed):
    paid_in = {months.month_key(payment.paid_on) for payment in billed.payments}
    assert {month.key for month in months.last_months(billed.today)} <= paid_in


def test_sample_invoices_and_payments_are_put_down_to_the_teammates(billed):
    limit = datetime.combine(billed.today + timedelta(days=1), datetime.min.time()) + timedelta(hours=14)
    for rows in (billed.invoices, billed.payments):
        for row in rows:
            assert row.created_by in TEAMMATE_IDS and row.updated_by in TEAMMATE_IDS
            assert row.created_at <= row.updated_at < limit
        assert {row.created_by for row in rows} == TEAMMATE_IDS
