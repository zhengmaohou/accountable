import re
import statistics
from collections import Counter
from datetime import date, datetime, timedelta
from itertools import pairwise
from typing import Any

import pytest
from accountable import cli, db, sample
from accountable.bills import sample_data as bill_samples
from accountable.bills.tables import CATEGORIES, bills, number_key
from accountable.company.tables import company_settings
from accountable.crm import rules, sample_data
from accountable.crm.tables import activities, contacts, deals, organizations, stage_changes
from accountable.products import sample_data as product_samples
from accountable.products.tables import name_key as product_name_key
from accountable.products.tables import products
from accountable.users import TEAMMATES, users
from sqlalchemy import select

DAYS = [date(2027, 1, 1), date(2027, 3, 1), date(2028, 2, 29), date(2027, 1, 31), date(2026, 10, 31), date(2026, 7, 14)]


def rows_of(conn, table):
    return conn.execute(select(table)).all()


@pytest.fixture(scope="module")
def rows_by_day() -> dict:
    return {}


@pytest.fixture(params=DAYS, ids=str)
def seeded(request, rows_by_day, database):
    """The rows for one seeding day. The tests only read them, so each day is seeded once."""
    today = request.param
    if today not in rows_by_day:
        with db.writing() as conn:
            sample_data.fill(conn, today)
            product_samples.fill(conn, today)
            bill_samples.fill(conn, today)
        with db.reading() as conn:
            rows_by_day[today] = {
                "today": today,
                "organizations": rows_of(conn, organizations),
                "contacts": rows_of(conn, contacts),
                "deals": rows_of(conn, deals),
                "activities": rows_of(conn, activities),
                "stage_changes": rows_of(conn, stage_changes),
                "products": rows_of(conn, products),
                "bills": rows_of(conn, bills),
                "users": rows_of(conn, users),
            }
    return rows_by_day[today]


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
    assert len(seeded["bills"]) == 70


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
        )

    day = date(2026, 10, 31)
    with db.writing() as conn:
        sample_data.fill(conn, day)
        product_samples.fill(conn, day)
        bill_samples.fill(conn, day)
        first = snapshot(conn)
        assert len(first[-1]) == 70
        for table in (bills, activities, stage_changes, deals, contacts, organizations, products):
            conn.execute(table.delete())
        sample_data.fill(conn, day)
        product_samples.fill(conn, day)
        bill_samples.fill(conn, day)
        assert snapshot(conn) == first


def test_won_and_lost_columns_start_newest_first(seeded):
    for stage in ("won", "lost"):
        column = sorted((row for row in seeded["deals"] if row.stage == stage), key=lambda row: row.position)
        dates = [row.close_date for row in column]
        assert dates == sorted(dates, reverse=True)


TEAMMATE_IDS = {teammate.id for teammate in TEAMMATES}
RECORDS = ("organizations", "contacts", "deals", "activities", "products", "bills")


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


@pytest.mark.parametrize("kind", ["organizations", "contacts", "deals", "products", "bills"])
def test_some_records_were_last_changed_by_another_teammate_since(seeded, kind):
    changed = [row for row in seeded[kind] if row.updated_by != row.created_by]
    assert len(changed) >= (4 if kind == "products" else 5)
    assert all(row.updated_at > row.created_at for row in changed)


@pytest.mark.parametrize("kind", RECORDS)
def test_nothing_was_changed_before_it_was_added_or_after_today(seeded, kind):
    limit = datetime.combine(seeded["today"] + timedelta(days=1), datetime.min.time()) + timedelta(hours=14)
    for row in seeded[kind]:
        assert row.created_at <= row.updated_at < limit


@pytest.mark.parametrize("kind", ["organizations", "contacts", "deals", "products", "bills"])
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
