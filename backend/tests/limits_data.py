"""Fills a database to the Q1 limits: 1,000 contacts, 500 deals, 5,000 activities, 500 products, 2,000 bills,
1,000 quotes with 5,000 lines between them, one of them a draft with 100 lines, and 500 invoices with
1,500 lines and 1,000 payments.

Run on its own, it replaces everything in the ACCOUNTABLE_DB database, for the
end-to-end stress tests. It refuses to touch the real data folder.
"""

import os
import sys
from collections.abc import Sequence
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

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
INVOICES = 500
INVOICE_LINES = 1500
PAYMENTS = 1000
LONGEST_INVOICE = 100
"""One invoice has this many lines, the most an invoice can, so its paper runs onto further pages."""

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
    # A quote's PDF and an invoice's paper need the company's name.
    company_sample_data.fill(conn, today, now)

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

    won = [deal_id for deal_id, stage in zip(deal_ids, STAGE_SHARE, strict=True) if stage == "won"]
    fill_invoices(conn, today, now, won, product_ids)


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


# What each invoice in every ten is: a draft, a void one, one with nothing paid, two part paid and five paid.
KINDS = ["draft", "void", "unpaid", "part_paid", "part_paid", "paid", "paid", "paid", "paid", "paid"]
LONGEST = 2
"""The first invoice with nothing paid has the most lines, so it has a preview and a PDF to time."""


def line_counts() -> list[int]:
    """One invoice of 100 lines, and two or three on each of the rest, 1,500 in all."""
    short = INVOICES - 1
    threes = INVOICE_LINES - LONGEST_INVOICE - 2 * short
    counts = [3 if number < threes else 2 for number in range(short)]
    return [*counts[:LONGEST], LONGEST_INVOICE, *counts[LONGEST:]]


def payment_shares(kind: str, paid_rank: int) -> list[int]:
    """How an invoice is paid, as shares of its total in percent: 1,000 payments in all."""
    if kind == "part_paid":
        return [30, 20]
    if kind == "paid":
        return [25, 25, 25, 25] if paid_rank < 50 else [40, 30, 30]
    return []


def fill_invoices(conn: Connection, today: date, now: datetime, won: Sequence[int], product_ids: Sequence[int]) -> None:
    """Put straight in the tables, as the other records are, adding up as the rules would have made them."""
    from accountable import users, who
    from accountable.company import sample_data as company_samples
    from accountable.company import tax
    from accountable.company.tables import number_counters
    from accountable.invoices.tables import invoice_lines, invoice_payments, invoices

    rate = 8875  # The sample company's 8.875%, in thousandths of a percent.
    invoice_rows, line_rows, payment_rows = [], [], []
    issued = paid_rank = 0
    for number, lines in enumerate(line_counts()):
        kind = KINDS[number % len(KINDS)]
        priced = [(1 + (number + line) % 5, 5000 + (number * 37 + line * 911) % 200_000) for line in range(lines)]
        subtotal = sum(quantity * cents for quantity, cents in priced)
        total = subtotal + tax.tax_on(subtotal, rate)
        # Spread over the whole of the last 12 months, so every month has payments and every late block has invoices.
        issued_on = today - timedelta(days=number * 7 % 361)
        row: dict[str, Any] = {
            "id": number + 1,
            "deal_id": won[number % len(won)],
            "status": "draft",
            "bill_to": f"Organization {number % ORGANIZATIONS:03d} and Partners Holdings\nContact {number:04d}",
            **who.added(users.teammate(number), now),
        }
        if kind != "draft":
            issued += 1
            row |= {
                "status": {"void": "void", "paid": "paid"}.get(kind, "issued"),
                "number": f"INV-{issued:04d}",
                "issued_on": issued_on,
                "due_on": issued_on + timedelta(days=30),
                "company_name": company_samples.SAMPLE_COMPANY["company_name"],
                "company_address": company_samples.SAMPLE_COMPANY["address"],
                "tax_label": "Sales tax",
                "tax_rate": rate,
                "subtotal_cents": subtotal,
                "tax_cents": total - subtotal,
                "total_cents": total,
            }
        invoice_rows.append(row)
        line_rows += [
            {
                "invoice_id": number + 1,
                "product_id": product_ids[(number + line) % len(product_ids)],
                "position": line,
                "description": f"Line {line + 1} of invoice {number}, long enough to be cut short in a column",
                "quantity": quantity,
                "unit_price_cents": cents,
            }
            for line, (quantity, cents) in enumerate(priced)
        ]
        shares = payment_shares(kind, paid_rank)
        paid_rank += kind == "paid"
        left = total
        for step, share in enumerate(shares):
            last_of_all = kind == "paid" and step == len(shares) - 1
            amount = left if last_of_all else total * share // 100
            left -= amount
            payment_rows.append(
                {
                    "invoice_id": number + 1,
                    "paid_on": min(issued_on + timedelta(days=5 * (step + 1)), today),
                    "amount_cents": amount,
                    "method": ("bank_transfer", "card", "check", "cash", "other")[(number + step) % 5],
                    "reference": f"Reference {number}-{step}" if step % 2 else None,
                    **who.added(users.teammate(number + step), now),
                }
            )
    blank = {name: None for row in invoice_rows for name in row}
    conn.execute(insert(invoices), [{**blank, **row} for row in invoice_rows])
    conn.execute(insert(invoice_lines), line_rows)
    conn.execute(insert(invoice_payments), payment_rows)
    conn.execute(insert(number_counters).values(kind="invoice", last_number=issued))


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
