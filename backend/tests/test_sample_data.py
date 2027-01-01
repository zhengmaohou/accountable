import base64
import re
import shutil
import statistics
from collections import Counter
from datetime import date, datetime, timedelta
from itertools import pairwise
from pathlib import Path
from typing import Any

import pytest
from accountable import cli, db, months, sample
from accountable.bills import sample_data as bill_samples
from accountable.bills.tables import CATEGORIES, bills, number_key
from accountable.cash_flow import forecast, queries
from accountable.cash_flow import schemas as cash_flow_schemas
from accountable.company import documents, logo, schemas, tax
from accountable.company import sample_data as company_samples
from accountable.company.tables import company_settings, number_counters
from accountable.crm import rules, sample_data
from accountable.crm.tables import activities, contacts, deals, organizations, stage_changes
from accountable.invoices import rules as invoice_rules
from accountable.invoices import sample_data as invoice_samples
from accountable.invoices.tables import METHODS, invoice_lines, invoice_payments, invoices
from accountable.products import sample_data as product_samples
from accountable.products.tables import name_key as product_name_key
from accountable.products.tables import products
from accountable.quotes import sample_data as quote_samples
from accountable.quotes.tables import quote_lines, quotes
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


def fill_all_but_the_invoices(conn, today: date) -> None:
    """In cli.fill_sample's order: the quotes after the CRM, the price list and the company, which they read."""
    sample_data.fill(conn, today)
    product_samples.fill(conn, today)
    company_samples.fill(conn, today, datetime.combine(today, datetime.min.time()))
    bill_samples.fill(conn, today)
    quote_samples.fill(conn, today)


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
        """Every area's sample data for the day but the invoices', filled the first time it's asked for."""
        if today not in self.rows:
            shutil.copyfile(self.migrated_file, self.database(today))
            with using_database(self.database(today)):
                with db.writing() as conn:
                    fill_all_but_the_invoices(conn, today)
                with db.reading() as conn:
                    self.rows[today] = {
                        "today": today,
                        "organizations": rows_of(conn, organizations),
                        "contacts": rows_of(conn, contacts),
                        "deals": rows_of(conn, deals),
                        "activities": rows_of(conn, activities),
                        "stage_changes": rows_of(conn, stage_changes),
                        "products": rows_of(conn, products),
                        "bills": rows_of(conn, bills),
                        "quotes": rows_of(conn, quotes),
                        "quote_lines": rows_of(conn, quote_lines),
                        "users": rows_of(conn, users),
                    }
        return self.rows[today]

    def billed(self, today: date) -> dict:
        """The day's sample invoices, added to its database the first time they're asked for.

        They go in last, as cli.fill_sample has them, and apart from the rest, so that no one test waits for both.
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
                        "cash_flow": forecast.cash_flow(queries.read(conn), today),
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
    assert len(seeded["organizations"]) == 29
    assert len(seeded["contacts"]) == 75
    assert len(seeded["deals"]) == 80
    assert len(seeded["activities"]) == 300
    assert len(seeded["products"]) == 12
    assert len(seeded["bills"]) == 72
    assert len(seeded["quotes"]) == 40


def test_products_have_cents_and_archived_ones_and_fit_the_sample_deals(seeded):
    rows = seeded["products"]
    assert sum(row.unit_price_cents % 100 != 0 for row in rows) >= 3
    assert sum(not row.active for row in rows) == 2
    largest_deal = max(row.value for row in seeded["deals"])
    assert all(0 < row.unit_price_cents < largest_deal * 100 for row in rows)


def test_product_names_are_unique_and_keyed(seeded):
    rows = seeded["products"]
    assert all(row.name_key == product_name_key(row.name) for row in rows)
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
            [
                tuple(row)
                for row in conn.execute(
                    select(
                        bills.c.number,
                        bills.c.bill_date,
                        bills.c.due_date,
                        bills.c.amount_cents,
                        bills.c.tax_cents,
                        bills.c.category,
                        bills.c.notes,
                        bills.c.paid_on,
                        bills.c.created_by,
                        bills.c.updated_at,
                    )
                )
            ],
            [
                tuple(row)
                for row in conn.execute(
                    select(quotes.c.number, quotes.c.status, quotes.c.quote_date, quotes.c.subtotal_cents)
                )
            ],
            [
                tuple(row)
                for row in conn.execute(
                    select(quote_lines.c.name, quote_lines.c.quantity, quote_lines.c.unit_price_cents)
                )
            ],
        )

    day = date(2026, 10, 31)
    with db.writing() as conn:
        fill_all_but_the_invoices(conn, day)
        first = snapshot(conn)
        assert len(first[-3]) == 72  # The bills, ahead of the quotes and their lines.
        cli._wipe(conn)
        fill_all_but_the_invoices(conn, day)
        assert snapshot(conn) == first
    assert first[-2] and first[-1]


def test_won_and_lost_columns_start_newest_first(seeded):
    for stage in ("won", "lost"):
        column = sorted((row for row in seeded["deals"] if row.stage == stage), key=lambda row: row.position)
        dates = [row.close_date for row in column]
        assert dates == sorted(dates, reverse=True)


TEAMMATE_IDS = {teammate.id for teammate in TEAMMATES}
RECORDS = ("organizations", "contacts", "deals", "activities", "products", "bills", "quotes")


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


@pytest.mark.parametrize("kind", ["organizations", "contacts", "deals", "products", "bills", "quotes"])
def test_some_records_were_last_changed_by_another_teammate_since(seeded, kind):
    changed = [row for row in seeded[kind] if row.updated_by != row.created_by]
    assert len(changed) >= (4 if kind == "products" else 5)
    assert all(row.updated_at > row.created_at for row in changed)


@pytest.mark.parametrize("kind", RECORDS)
def test_nothing_was_changed_before_it_was_added_or_after_today(seeded, kind):
    limit = datetime.combine(seeded["today"] + timedelta(days=1), datetime.min.time()) + timedelta(hours=14)
    for row in seeded[kind]:
        assert row.created_at <= row.updated_at < limit


@pytest.mark.parametrize("kind", ["organizations", "contacts", "deals", "products", "bills", "quotes"])
def test_records_nobody_changed_have_one_moment_for_both_times(seeded, kind):
    unchanged = [row for row in seeded[kind] if row.updated_at == row.created_at]
    assert unchanged
    assert all(row.updated_by == row.created_by for row in unchanged)


# Bills and their suppliers (M3)

SUPPLIERS = {"Lumen Stack", "Tern & Co Design", "Orchard Row Properties", "Wayfarer Travel Desk", "Signal Yard"}
ALSO_A_CUSTOMER = "Stonebridge Accounting"


def supplier_names(seeded) -> dict[int, str]:
    """Each bill's supplier, by the bill's id."""
    names = {row.id: row.name for row in seeded["organizations"]}
    return {row.id: names[row.organization_id] for row in seeded["bills"]}


def total(row) -> int:
    return row.amount_cents + row.tax_cents


def year_and_month(day: date) -> tuple[int, int]:
    return day.year, day.month


def test_five_suppliers_join_the_24_customers_with_no_contacts_or_deals(seeded):
    suppliers = {row.id for row in seeded["organizations"] if row.name in SUPPLIERS}
    assert len(suppliers) == 5
    linked = {row.organization_id for row in [*seeded["contacts"], *seeded["deals"]]}
    assert linked == {row.id for row in seeded["organizations"]} - suppliers
    assert len(linked) == 24
    assert len({row.industry for row in seeded["organizations"] if row.id in suppliers}) == 5


def test_bills_come_from_the_five_suppliers_and_one_customer_who_is_both(seeded):
    billed_by = Counter(supplier_names(seeded).values())
    assert set(billed_by) == SUPPLIERS | {ALSO_A_CUSTOMER}
    assert billed_by[ALSO_A_CUSTOMER] == 4  # One a quarter.
    [accountant] = [row.id for row in seeded["organizations"] if row.name == ALSO_A_CUSTOMER]
    assert any(row.organization_id == accountant for row in seeded["contacts"])


def test_every_category_has_bills_and_each_supplier_keeps_to_one(seeded):
    assert {row.category for row in seeded["bills"]} == set(CATEGORIES)
    names = supplier_names(seeded)
    kept = {(names[row.id], row.category) for row in seeded["bills"]}
    assert len(kept) == 6
    assert (ALSO_A_CUSTOMER, "other") in kept and ("Orchard Row Properties", "office") in kept


def test_bill_numbers_are_unique_for_a_supplier_and_in_each_suppliers_own_style(seeded):
    rows = seeded["bills"]
    assert all(row.number_key == number_key(row.number) for row in rows)
    assert len({(row.organization_id, row.number_key) for row in rows}) == len(rows)
    names = supplier_names(seeded)
    styles: dict[str, set[str]] = {}
    for row in rows:
        styles.setdefault(names[row.id], set()).add(re.sub(r"\d", "0", row.number))
    assert all(len(shapes) == 1 for shapes in styles.values()), styles
    assert len({next(iter(shapes)) for shapes in styles.values()}) == 6
    assert "LS-20418" in {row.number for row in rows}  # The one the spec's examples name.


def test_bills_are_dated_across_the_past_12_months_and_never_in_the_future(seeded):
    today = seeded["today"]
    rows = seeded["bills"]
    assert all(today - timedelta(days=366) < row.bill_date <= today for row in rows)
    assert all(row.bill_date <= row.due_date for row in rows)

    months = set(months_back(today, 12))
    names = supplier_names(seeded)
    billed_in: dict[str, set] = {}
    categories_in: dict[tuple[int, int], set] = {month: set() for month in months}
    for row in rows:
        billed_in.setdefault(names[row.id], set()).add(year_and_month(row.bill_date))
        if year_and_month(row.bill_date) in months:
            categories_in[year_and_month(row.bill_date)].add(row.category)
    assert sum(months <= billed for billed in billed_in.values()) >= 3
    assert all(len(categories) >= 3 for categories in categories_in.values()), categories_in
    assert sum(year_and_month(row.bill_date) == year_and_month(today) for row in rows) >= 2


def test_at_least_four_bills_are_several_times_their_suppliers_usual(seeded):
    names = supplier_names(seeded)
    usual = {
        name: statistics.median(total(row) for row in seeded["bills"] if names[row.id] == name)
        for name in set(names.values())
    }
    large = [row for row in seeded["bills"] if total(row) >= 3 * usual[names[row.id]]]
    assert len(large) >= 4
    assert len({names[row.id] for row in large}) >= 4


def test_at_least_three_quarters_of_the_bills_are_paid_between_their_bill_date_and_today(seeded):
    today = seeded["today"]
    paid = [row for row in seeded["bills"] if row.paid_on is not None]
    assert len(paid) * 4 >= len(seeded["bills"]) * 3
    assert all(row.bill_date <= row.paid_on <= today for row in paid)


def test_three_unpaid_bills_are_overdue_by_different_numbers_of_days(seeded):
    today = seeded["today"]
    unpaid = [row for row in seeded["bills"] if row.paid_on is None]
    assert len(unpaid) >= 8
    assert sorted((today - row.due_date).days for row in unpaid if row.due_date < today) == [4, 12, 27]


def test_at_least_five_unpaid_bills_fall_due_in_the_next_30_days_on_four_days_or_more(seeded):
    today = seeded["today"]
    due_soon = [
        row.due_date
        for row in seeded["bills"]
        if row.paid_on is None and today <= row.due_date <= today + timedelta(days=30)
    ]
    assert len(due_soon) >= 5
    assert len(set(due_soon)) >= 4


def test_a_bill_whose_due_date_has_passed_is_paid_apart_from_the_three_overdue(seeded):
    today = seeded["today"]
    assert all(row.paid_on is None for row in seeded["bills"] if row.due_date >= today)
    assert sum(row.paid_on is None for row in seeded["bills"] if row.due_date < today) == 3


def test_some_bills_have_tax_at_more_than_one_rate_and_rent_has_none(seeded):
    rows = seeded["bills"]
    taxed = [row for row in rows if row.tax_cents > 0]
    assert taxed and len(taxed) < len(rows)
    # In tenths of a percent, which the rounding of a bill's tax to the cent can't move.
    rates = {round(row.tax_cents * 1000 / row.amount_cents) for row in taxed}
    assert rates == {89, 60}  # 8.875% and 6%
    assert all(row.tax_cents == 0 for row in rows if row.category == "office")
    assert sum(total(row) % 100 != 0 for row in rows) >= 10


def test_a_paid_bill_was_last_changed_when_it_was_paid_and_an_unpaid_one_never(seeded):
    for row in seeded["bills"]:
        if row.paid_on is None:
            assert (row.updated_by, row.updated_at) == (row.created_by, row.created_at), row.number
        else:
            assert row.updated_by != row.created_by, row.number
            assert row.created_at < row.updated_at, row.number


# The sample quotes (M3, M4, M8)

THIRTY_DAYS = timedelta(days=30)


def lines_of(seeded) -> dict[int, list]:
    lines: dict[int, list] = {quote.id: [] for quote in seeded["quotes"]}
    for line in sorted(seeded["quote_lines"], key=lambda line: line.position):
        lines[line.quote_id].append(line)
    return lines


def quotes_by_deal(seeded) -> dict[int, list]:
    found: dict[int, list] = {}
    for quote in sorted(seeded["quotes"], key=lambda quote: quote.id):
        found.setdefault(quote.deal_id, []).append(quote)
    return found


def is_expired(quote, today: date) -> bool:
    return quote.status == "sent" and quote.valid_until < today


def recently_won(seeded) -> list:
    """The deals won in this month or the two before."""
    recent = months_back(seeded["today"], 3)
    return [
        deal
        for deal in seeded["deals"]
        if deal.stage == "won" and (deal.close_date.year, deal.close_date.month) in recent
    ]


def test_the_quotes_statuses_fill_every_figure_above_the_table(seeded):
    today = seeded["today"]
    shown = Counter("expired" if is_expired(quote, today) else quote.status for quote in seeded["quotes"])
    assert shown == {"draft": 9, "sent": 13, "expired": 2, "accepted": 15, "declined": 1}


def test_quotes_are_built_from_the_sample_products_with_some_prices_changed_by_hand(seeded):
    listed = {product.id: product for product in seeded["products"]}
    lines = seeded["quote_lines"]
    assert all(line.name == listed[line.product_id].name for line in lines)
    assert all(line.description == listed[line.product_id].description for line in lines)
    at_list_price = [line for line in lines if line.unit_price_cents == listed[line.product_id].unit_price_cents]
    assert len(at_list_price) > len(lines) / 2
    assert len(lines) - len(at_list_price) >= 15
    assert len({line.product_id for line in lines}) >= 8
    assert any(line.unit_price_cents % 100 for line in lines)


def test_most_quotes_have_at_least_three_lines_in_order_and_add_up(seeded):
    lines = lines_of(seeded)
    assert all(lines.values())
    assert sum(len(each) >= 3 for each in lines.values()) >= 30
    for quote in seeded["quotes"]:
        own = lines[quote.id]
        assert [line.position for line in own] == list(range(1, len(own) + 1))
        assert all(1 <= line.quantity <= 1_000_000 and line.unit_price_cents >= 0 for line in own)
        assert quote.subtotal_cents == sum(line.quantity * line.unit_price_cents for line in own)


def test_every_proposal_and_negotiation_deal_has_a_quote_and_no_other_open_deal_does(seeded):
    by_deal = quotes_by_deal(seeded)
    stages = {deal.id: deal.stage for deal in seeded["deals"]}
    being_quoted = [deal.id for deal in seeded["deals"] if deal.stage in ("proposal", "negotiation")]
    assert len(being_quoted) == 16
    assert all(deal in by_deal for deal in being_quoted)
    assert {stages[deal] for deal in by_deal} == {"proposal", "negotiation", "won"}
    on_open_deals = [quote for deal in being_quoted for quote in by_deal[deal]]
    assert Counter(quote.status for quote in on_open_deals) == {"draft": 9, "sent": 15, "declined": 1}
    assert sum(len(by_deal[deal]) > 1 for deal in being_quoted) >= 6


def test_a_quotes_value_is_near_its_open_deals(seeded):
    values = {deal.id: deal.value for deal in seeded["deals"]}
    for quote in seeded["quotes"]:
        if quote.status != "accepted":
            assert 0.8 <= quote.subtotal_cents / (values[quote.deal_id] * 100) <= 1.2, quote.number


def test_the_declined_quote_has_a_newer_one_on_its_deal(seeded):
    [declined] = [quote for quote in seeded["quotes"] if quote.status == "declined"]
    newer = [quote for quote in quotes_by_deal(seeded)[declined.deal_id] if quote.id > declined.id]
    assert newer and all(quote.quote_date > declined.quote_date for quote in newer)
    assert declined.sent_on < declined.decided_on <= seeded["today"]


def test_every_deal_won_in_the_last_three_months_has_one_accepted_quote_at_its_value(seeded):
    by_deal = quotes_by_deal(seeded)
    won = recently_won(seeded)
    assert len(won) == 15
    for deal in won:
        [accepted] = by_deal[deal.id]
        assert accepted.status == "accepted"
        assert (accepted.subtotal_cents + 50) // 100 == deal.value
        assert accepted.quote_date <= accepted.sent_on < deal.close_date
        assert accepted.decided_on == deal.close_date
    assert sum(quote.status == "accepted" for quote in seeded["quotes"]) == 15


def test_each_accepted_quote_was_accepted_by_whoever_won_its_deal_at_that_moment(seeded):
    """M4: accepting is what moves a deal to Won, so the two can't disagree."""
    won_moves = {change.deal_id: change for change in seeded["stage_changes"] if change.to_stage == "won"}
    owners = {deal.id: deal.created_by for deal in seeded["deals"]}
    for quote in seeded["quotes"]:
        if quote.status == "accepted":
            move = won_moves[quote.deal_id]
            assert (quote.updated_by, quote.updated_at) == (move.created_by, move.changed_at)
            assert move.changed_at.date() >= quote.decided_on - timedelta(days=1)
            assert quote.created_by == owners[quote.deal_id]


def test_some_organizations_have_quotes_on_more_than_one_deal(seeded):
    organization_of = {deal.id: deal.organization_id for deal in seeded["deals"]}
    deals_quoted: dict[int, set[int]] = {}
    for quote in seeded["quotes"]:
        deals_quoted.setdefault(organization_of[quote.deal_id], set()).add(quote.deal_id)
    assert sum(len(quoted) > 1 for quoted in deals_quoted.values()) >= 5


def test_quote_numbers_run_from_1_in_the_order_the_quotes_were_made(seeded):
    in_order = sorted(seeded["quotes"], key=lambda quote: quote.id)
    assert [quote.number for quote in in_order] == [f"QT-{number:04d}" for number in range(1, 41)]
    assert all(before.quote_date <= after.quote_date for before, after in pairwise(in_order))


def test_the_next_quote_carries_on_after_the_sample_ones(database):
    with db.writing() as conn:
        fill_all_but_the_invoices(conn, date(2027, 3, 1))
        assert documents.take_number(conn, "quote") == "QT-0041"


def test_quote_dates_make_sense_on_any_seeding_day(seeded):
    today = seeded["today"]
    for quote in seeded["quotes"]:
        assert quote.quote_date <= today
        assert quote.valid_until == quote.quote_date + THIRTY_DAYS
        assert quote.created_at.date() >= quote.quote_date - timedelta(days=1)
        if quote.status == "draft":
            assert (quote.sent_on, quote.decided_on) == (None, None)
        else:
            assert quote.quote_date <= quote.sent_on <= today
        if quote.status in ("accepted", "declined"):
            assert quote.sent_on <= quote.decided_on <= today
        else:
            assert quote.decided_on is None


def test_a_sent_quote_keeps_the_sample_company_the_tax_and_who_it_was_for(seeded):
    """M8: as sending would have fixed them, and a draft has none of them."""
    deals_by_id = {deal.id: deal for deal in seeded["deals"]}
    organization_names = {row.id: row.name for row in seeded["organizations"]}
    contact_names = {row.id: row.name for row in seeded["contacts"]}
    company = company_samples.SAMPLE_COMPANY
    for quote in seeded["quotes"]:
        fixed = (
            quote.company_name,
            quote.company_address,
            quote.company_email,
            quote.company_phone,
            quote.tax_label,
            quote.tax_rate,
            quote.prepared_for_organization,
            quote.prepared_for_contact,
        )
        if quote.status == "draft":
            assert fixed == (None,) * 8
            continue
        deal = deals_by_id[quote.deal_id]
        assert fixed == (
            company["company_name"],
            company["address"],
            company["email"],
            company["phone"],
            "Sales tax",
            8875,
            organization_names[deal.organization_id],
            contact_names[deal.main_contact_id],
        )


def test_the_sample_data_is_filled_with_the_quotes_and_the_invoices_after_the_company(database, monkeypatch):
    """Each keeps the company's name once it's sent or issued, so one filled before the company would have none."""
    monkeypatch.setattr(db, "local_today", lambda: date(2027, 3, 1))
    with db.writing() as conn:
        cli.fill_sample(conn)
        assert len(rows_of(conn, quotes)) == 40
        assert {quote.company_name for quote in rows_of(conn, quotes)} == {None, "Plainsong Systems"}
        assert len(rows_of(conn, invoices)) == 33
        assert {invoice.company_name for invoice in rows_of(conn, invoices)} == {None, "Plainsong Systems"}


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
    "opening_balance_cents": 4500000,
    "opening_balance_on": date(2026, 4, 1),  # The first of the 12 months that end in March 2027.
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
        company_samples.fill(conn, date(2027, 3, 1), datetime(2027, 3, 1, 14, 3))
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
    # The sample quotes took their own numbers first, and the invoices' count is apart from theirs (B15).
    assert {counter.kind: counter.last_number for counter in billed.counters} == {"quote": 40, "invoice": 30}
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


# The cash flow (CF18)


@pytest.fixture
def flow(seeded, seeded_days) -> cash_flow_schemas.CashFlow:
    return seeded_days.billed(seeded["today"])["cash_flow"]


def test_the_cash_flow_has_a_balance_in_every_month_that_never_falls_below_zero(flow):
    balances = [month.balance_cents for month in flow.months]
    assert len(balances) == 15
    assert all(balance is not None and balance >= 0 for balance in [flow.balance_cents, *balances]), balances


def test_every_finished_month_has_money_in_and_money_out(flow):
    assert all(month.in_cents > 0 and month.out_cents > 0 for month in flow.months[:11])


def test_the_forecast_months_have_money_expected_out_in_and_likely(flow):
    ahead = flow.months[12:]
    assert all(month.expected_out_cents > 0 for month in ahead)
    assert sum(month.expected_in_cents > 0 for month in ahead) >= 2
    assert sum(month.likely_cents > 0 for month in ahead) >= 2


def test_each_months_money_is_the_sample_payments_and_paid_bills_dated_in_it(flow, billed, seeded):
    """Counted here from the rows themselves, to the cent."""
    money_in, money_out = Counter(), Counter()
    for payment in billed.payments:
        money_in[months.month_key(payment.paid_on)] += payment.amount_cents
    for bill in seeded["bills"]:
        if bill.paid_on is not None:
            money_out[months.month_key(bill.paid_on)] += total(bill)
    for month in flow.months[:12]:
        assert (month.in_cents, month.out_cents) == (money_in[month.key], money_out[month.key]), month.key


def test_a_bill_falls_due_in_each_forecast_month(seeded):
    due_in = {months.month_key(row.due_date) for row in seeded["bills"] if row.paid_on is None}
    assert {month.key for month in months.next_months(seeded["today"])} <= due_in


def test_three_customers_usually_pay_late_and_still_owe_after_the_next_30_days(flow, billed, seeded):
    """Most invoices are paid on time all the same (IN36)."""
    names = {row.id: row.name for row in seeded["organizations"]}
    last_paid = {}
    for payment in billed.payments:
        last_paid[payment.invoice_id] = max(payment.paid_on, last_paid.get(payment.invoice_id, date.min))
    late: dict[str, list[int]] = {}
    for invoice in billed.showing("paid"):
        customer = names[billed.deals[invoice.deal_id].organization_id]
        late.setdefault(customer, []).append((last_paid[invoice.id] - invoice.due_on).days)
    every = [days for found in late.values() for days in found]
    assert sum(days <= 0 for days in every) > len(every) / 2

    usually_late = {name: statistics.mean(days) for name, days in late.items() if statistics.mean(days) > 0}
    assert len(usually_late) >= 3
    assert len(set(usually_late.values())) == len(usually_late), usually_late
    assert max(usually_late.values()) > 30

    owed = [item for month in flow.months[11:] if month.expected for item in month.expected.invoices]
    month_away = billed.today + timedelta(days=30)
    assert any(item.organization in usually_late and item.expected_on > month_away for item in owed)


def test_a_late_payer_still_pays_by_today_when_the_usual_wait_isnt_over(seeded_days):
    """On this day a paid invoice of theirs is due too lately for all the days they usually take."""
    today = date(2027, 4, 8)
    payments = seeded_days.billed(today)["invoice_payments"]
    assert max(payment.paid_on for payment in payments) == today
