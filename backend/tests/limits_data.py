"""Fills a database to the Q1 limits: 1,000 contacts, 500 deals, 5,000 activities, 500 products, 2,000 bills,
and 1,000 quotes with 5,000 lines between them, one of them a draft with 100 lines.

Run on its own, it replaces everything in the ACCOUNTABLE_DB database, for the
end-to-end stress tests. It refuses to touch the real data folder.
"""

import os
import sys
from datetime import date, timedelta
from pathlib import Path

from sqlalchemy import Connection, insert

ORGANIZATIONS = 120
CONTACTS = 1000
DEALS = 500
ACTIVITIES = 5000
PRODUCTS = 500
BILLS = 2000
QUOTES = 1000
QUOTE_LINES = 5000
LONGEST_QUOTE = 100
# The 100-line quote is the newest, a draft on an open deal, so the stress tests can type in it.
OPEN_DEAL = 150
# Every deal has two quotes. Only the first can be accepted, and only if its deal was won.
FIRST_STATUSES = ["draft", "sent", "sent", "declined", "accepted"]
SECOND_STATUSES = ["draft", "sent", "declined"]

# Won and Lost get long columns, the worst case for dragging.
STAGE_SHARE = (
    ["new"] * 60 + ["qualified"] * 60 + ["proposal"] * 50 + ["negotiation"] * 30 + ["won"] * 240 + ["lost"] * 60
)


def fill(conn: Connection, today: date) -> None:
    """Every record is put down to one of the made-up teammates, as in the sample data."""
    from accountable import sample, users, who
    from accountable.bills.tables import CATEGORIES, bills, number_key
    from accountable.company import sample_data as company_sample_data
    from accountable.crm import rules
    from accountable.crm.tables import activities, contacts, organizations
    from accountable.products.tables import name_key, products

    now = sample.moment(today - timedelta(days=1), 3)
    users.add_missing_teammates(conn)
    # A quote's PDF needs the company's name.
    company_sample_data.fill(conn, now)

    organization_ids = conn.scalars(
        insert(organizations).returning(organizations.c.id, sort_by_parameter_order=True),
        [
            {
                "name": f"Organization {number:03d} and Partners Holdings",
                "website": f"https://org{number}.example",
                "industry": f"Industry {number % 12}",
                **who.added(users.teammate(number), now),
            }
            for number in range(ORGANIZATIONS)
        ],
    ).all()

    contact_ids = conn.scalars(
        insert(contacts).returning(contacts.c.id, sort_by_parameter_order=True),
        [
            {
                "name": f"Contact {number:04d}",
                "email": f"contact{number}@limits.example",
                "phone": f"555-{number:04d}",
                "job_title": f"Job title {number % 20}",
                "organization_id": organization_ids[number % ORGANIZATIONS],
                "status": ("lead", "qualified", "customer")[number % 3],
                **who.added(users.teammate(number), now),
            }
            for number in range(CONTACTS)
        ],
    ).all()

    deal_ids = []
    for number in range(DEALS):
        stage = STAGE_SHARE[number]
        steps = [*rules.OPEN_STAGES[: 1 + number % 4]]
        close = (
            today - timedelta(days=number % 330)
            if stage in rules.CLOSED_STAGES
            else today + timedelta(days=number % 90 - 10)
        )
        deal_id = rules.add_deal(
            conn,
            {
                "name": f"Deal {number:03d} for a long stretch of work",
                "organization_id": organization_ids[number % ORGANIZATIONS],
                "main_contact_id": contact_ids[number % CONTACTS],
                "stage": "new",
                "value": 5000 + number * 137 % 90000,
                "close_date": close,
            },
            today=today,
            now=now,
            user_id=users.teammate(number),
        )
        path = [
            step
            for step in steps[1:]
            if stage not in rules.OPEN_STAGES or rules.OPEN_STAGES.index(step) <= rules.OPEN_STAGES.index(stage)
        ]
        for step in [*path, stage]:
            rules.change_stage(
                conn,
                deal_id,
                step,
                today=close if step == stage else today,
                now=now,
                user_id=users.teammate(number + 1),
            )
        deal_ids.append(deal_id)

    rows = []
    for number in range(ACTIVITIES):
        on_deal = number % 2 == 0
        waiting = number % 25 == 0
        rows.append(
            {
                "type": ("note", "call", "email")[number % 3],
                "deal_id": deal_ids[number % DEALS] if on_deal else None,
                "contact_id": None if on_deal else contact_ids[number % CONTACTS],
                "description": f"Activity number {number}",
                "occurred_at": now - timedelta(minutes=number * 37),
                "follow_up_date": today + timedelta(days=number % 40 - 20) if waiting else None,
                "follow_up_done": False,
                **who.added(users.teammate(number), now),
            }
        )
    conn.execute(insert(activities), rows)

    listed = [
        {
            "name": f"Product {number:03d} for a long stretch of work",
            "name_key": name_key(f"Product {number:03d} for a long stretch of work"),
            "description": f"Description of product {number}, long enough to be cut short in the table",
            "unit_price_cents": _price(number),
            "active": number % 10 != 0,
            **who.added(users.teammate(number), now),
        }
        for number in range(PRODUCTS)
    ]
    product_ids = conn.scalars(insert(products).returning(products.c.id, sort_by_parameter_order=True), listed).all()

    # A quarter are unpaid: most of those overdue, and the newest due in the next 30 days.
    rows = []
    for number in range(BILLS):
        billed_on = today - timedelta(days=number % 400)
        due = billed_on + timedelta(days=30)
        rows.append(
            {
                "organization_id": organization_ids[number % ORGANIZATIONS],
                "number": f"BILL-{number:05d}",
                "number_key": number_key(f"BILL-{number:05d}"),
                "bill_date": billed_on,
                "due_date": due,
                "amount_cents": 4950 + number * 13_757 % 900_000,
                "tax_cents": number * 211 % 9000,
                "category": CATEGORIES[number % len(CATEGORIES)],
                "notes": f"Bill number {number}" if number % 3 == 0 else None,
                "paid_on": None if number % 4 == 0 else min(due, today),
                **who.added(users.teammate(number), now),
            }
        )
    conn.execute(insert(bills), rows)

    _fill_quotes(conn, today, deal_ids, [{**product, "id": id} for product, id in zip(listed, product_ids)])


def _price(product: int) -> int:
    """A product's unit price in cents, by its number."""
    return 4950 + product * 13_757 % 9_000_000


def _lines_on(number: int) -> int:
    """How many lines each quote has: 100 on the last, and 4 or 5 on the rest, 5,000 in all."""
    if number == QUOTES - 1:
        return LONGEST_QUOTE
    return 5 if number < QUOTE_LINES - LONGEST_QUOTE - 4 * (QUOTES - 1) else 4


def _status(number: int, deal_stage: str) -> str:
    if number == QUOTES - 1:
        return "draft"
    if number >= DEALS:
        return SECOND_STATUSES[number % len(SECOND_STATUSES)]
    status = FIRST_STATUSES[number % len(FIRST_STATUSES)]
    return status if status != "accepted" or deal_stage == "won" else "sent"


def _fill_quotes(conn: Connection, today: date, deal_ids: list[int], listed: list[dict]) -> None:
    """Numbered QT-0001 to QT-1000 in one go, with the count left where the next quote carries on."""
    from accountable import sample, users, who
    from accountable.company.tables import number_counters
    from accountable.quotes.document import as_things_are_now
    from accountable.quotes.tables import quote_lines, quotes

    now = sample.moment(today - timedelta(days=1), 3)
    fixed = as_things_are_now(conn, deal_ids[0])
    rows, lines = [], []
    for number in range(QUOTES):
        deal = OPEN_DEAL if number == QUOTES - 1 else number % DEALS
        status = _status(number, STAGE_SHARE[deal])
        # One sent quote in three was made long enough ago to have expired.
        made = today - timedelta(days=40 if status == "sent" and number % 3 == 0 else number % 25)
        chosen = [(1 + (number + place) % 7, (number * 7 + place) % PRODUCTS) for place in range(_lines_on(number))]
        lines += [
            {
                "quote": number,
                "position": place,
                "product_id": listed[product]["id"],
                "name": listed[product]["name"],
                "description": listed[product]["description"],
                "quantity": quantity,
                "unit_price_cents": _price(product),
                "created_at": now,
                "updated_at": now,
            }
            for place, (quantity, product) in enumerate(chosen, start=1)
        ]
        rows.append(
            {
                "number": f"QT-{number + 1:04d}",
                "deal_id": deal_ids[deal],
                "status": status,
                "quote_date": made,
                "valid_until": made + timedelta(days=30),
                "subtotal_cents": sum(quantity * _price(product) for quantity, product in chosen),
                "sent_on": None if status == "draft" else made,
                "decided_on": made if status in ("accepted", "declined") else None,
                **({name: None for name in fixed} if status == "draft" else fixed),
                **who.added(users.teammate(number), now),
            }
        )
    quote_ids = conn.scalars(insert(quotes).returning(quotes.c.id, sort_by_parameter_order=True), rows).all()
    conn.execute(insert(quote_lines), [{**line, "quote_id": quote_ids[line.pop("quote")]} for line in lines])
    conn.execute(insert(number_counters).values(kind="quote", last_number=QUOTES))


def main() -> int:
    from accountable import cli, db

    path = db.database_path()
    if "ACCOUNTABLE_DB" not in os.environ or path.is_relative_to((db.ROOT / "data").resolve()):
        print(f"Refusing to fill {path}.", file=sys.stderr)
        return 2
    db.prepare_database(lambda _conn: None)
    with db.writing() as conn:
        cli._wipe(conn)
        fill(conn, date.today())
    print(f"Filled {Path(path).name} to the limits.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
