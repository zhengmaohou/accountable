import re
from collections import Counter
from datetime import date, datetime, timedelta
from itertools import pairwise
from typing import Any

import pytest
from accountable import cli, db, sample
from accountable.company import documents
from accountable.company import sample_data as company_samples
from accountable.company.tables import company_settings
from accountable.crm import rules, sample_data
from accountable.crm.tables import activities, contacts, deals, organizations, stage_changes
from accountable.products import sample_data as product_samples
from accountable.products.tables import name_key, products
from accountable.quotes import sample_data as quote_samples
from accountable.quotes.tables import quote_lines, quotes
from accountable.users import TEAMMATES, users
from sqlalchemy import select

DAYS = [date(2027, 1, 1), date(2027, 3, 1), date(2028, 2, 29), date(2027, 1, 31), date(2026, 10, 31), date(2026, 7, 14)]


def rows_of(conn, table):
    return conn.execute(select(table)).all()


def fill_every_area(conn, today: date) -> None:
    """In cli.fill_sample's order: the quotes last, because they read the other three."""
    sample_data.fill(conn, today)
    product_samples.fill(conn, today)
    company_samples.fill(conn, datetime.combine(today, datetime.min.time()))
    quote_samples.fill(conn, today)


@pytest.fixture(scope="module")
def rows_by_day() -> dict:
    return {}


@pytest.fixture(params=DAYS, ids=str)
def seeded(request, rows_by_day, database):
    """The rows for one seeding day. The tests only read them, so each day is seeded once."""
    today = request.param
    if today not in rows_by_day:
        with db.writing() as conn:
            fill_every_area(conn, today)
        with db.reading() as conn:
            rows_by_day[today] = {
                "today": today,
                "organizations": rows_of(conn, organizations),
                "contacts": rows_of(conn, contacts),
                "deals": rows_of(conn, deals),
                "activities": rows_of(conn, activities),
                "stage_changes": rows_of(conn, stage_changes),
                "products": rows_of(conn, products),
                "quotes": rows_of(conn, quotes),
                "quote_lines": rows_of(conn, quote_lines),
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
    assert len(seeded["organizations"]) == 24
    assert len(seeded["contacts"]) == 75
    assert len(seeded["deals"]) == 80
    assert len(seeded["activities"]) == 300
    assert len(seeded["products"]) == 12
    assert len(seeded["quotes"]) == 40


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
        fill_every_area(conn, day)
        first = snapshot(conn)
        cli._wipe(conn)
        fill_every_area(conn, day)
        assert snapshot(conn) == first
    assert first[-2] and first[-1]


def test_won_and_lost_columns_start_newest_first(seeded):
    for stage in ("won", "lost"):
        column = sorted((row for row in seeded["deals"] if row.stage == stage), key=lambda row: row.position)
        dates = [row.close_date for row in column]
        assert dates == sorted(dates, reverse=True)


TEAMMATE_IDS = {teammate.id for teammate in TEAMMATES}
RECORDS = ("organizations", "contacts", "deals", "activities", "products", "quotes")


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


@pytest.mark.parametrize("kind", ["organizations", "contacts", "deals", "products", "quotes"])
def test_some_records_were_last_changed_by_another_teammate_since(seeded, kind):
    changed = [row for row in seeded[kind] if row.updated_by != row.created_by]
    assert len(changed) >= (4 if kind == "products" else 5)
    assert all(row.updated_at > row.created_at for row in changed)


@pytest.mark.parametrize("kind", RECORDS)
def test_nothing_was_changed_before_it_was_added_or_after_today(seeded, kind):
    limit = datetime.combine(seeded["today"] + timedelta(days=1), datetime.min.time()) + timedelta(hours=14)
    for row in seeded[kind]:
        assert row.created_at <= row.updated_at < limit


@pytest.mark.parametrize("kind", ["organizations", "contacts", "deals", "products", "quotes"])
def test_records_nobody_changed_have_one_moment_for_both_times(seeded, kind):
    unchanged = [row for row in seeded[kind] if row.updated_at == row.created_at]
    assert unchanged
    assert all(row.updated_by == row.created_by for row in unchanged)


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
        fill_every_area(conn, date(2027, 3, 1))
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


def test_the_sample_data_is_filled_with_the_quotes_last(database, monkeypatch):
    monkeypatch.setattr(db, "local_today", lambda: date(2027, 3, 1))
    with db.writing() as conn:
        cli.fill_sample(conn)
        assert len(rows_of(conn, quotes)) == 40
        assert {quote.company_name for quote in rows_of(conn, quotes)} == {None, "Plainsong Systems"}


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
