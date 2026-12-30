"""The sample quotes, dated from a given day, built from the sample products on the sample deals (M3, M8).

They read what the other areas' sample data left: the deals and who won them, the price
list, and the company's settings. So this is filled last.
"""

from collections.abc import Mapping, Sequence
from datetime import date, timedelta
from typing import Any

from sqlalchemy import Connection, Row, insert, select

from accountable import who
from accountable.company import documents, tax
from accountable.crm.tables import deals, stage_changes
from accountable.products.tables import products
from accountable.quotes.document import VALID_FOR_DAYS, as_things_are_now
from accountable.quotes.tables import quote_lines, quotes
from accountable.sample import add_months, moment
from accountable.users import add_missing_teammates, teammate

# The quotes on each deal in Proposal or Negotiation, in the order the deals were added:
# each one's status, and how many days before the seeding day it was made. A sent quote
# made more than 30 days ago has expired. The declined one has a newer quote on its deal,
# as copying it would leave.
ON_OPEN_DEALS = [
    [("sent", 9)],
    [("sent", 16), ("draft", 2)],
    [("draft", 1)],
    [("sent", 44), ("draft", 3)],
    [("sent", 6)],
    [("declined", 27), ("sent", 11)],
    [("sent", 19), ("draft", 0)],
    [("draft", 4)],
    [("sent", 13)],
    [("sent", 21), ("draft", 5)],
    [("sent", 38), ("sent", 2)],
    [("sent", 7)],
    [("draft", 2)],
    [("sent", 24), ("draft", 6)],
    [("sent", 15), ("sent", 14)],
    [("sent", 4), ("draft", 1)],
]

# What a quote is built from: the product that makes up the rest of it, in whatever
# quantity reaches the deal's value, then what's sold beside it, then the most dollars a
# quote of this kind sensibly comes to. The first is priced by the seat, so a quote comes
# within a few hundred dollars of its deal. The last is always one of something, so its
# price can be set by hand.
RECIPES = [
    ("Extra user seat, per month", [("Training day, remote", 1), ("Setup and configuration", 1)], 9_000),
    ("Standard license, per user per year", [("Annual support plan", 1), ("Setup and configuration", 1)], 40_000),
    (
        "Standard license, per user per year",
        [("Front desk kiosk", 2), ("Training day, remote", 1), ("Setup and configuration", 1)],
        30_000,
    ),
    (
        "Standard license, per user per year",
        [("Training day, on site", 2), ("Data migration, per system", 1), ("Annual support plan", 1)],
        90_000,
    ),
    (
        "Standard license, per user per year",
        [("Group-wide license, per site per year", 1), ("Data migration, per system", 2), ("Premium support plan", 1)],
        1_000_000,
    ),
]

# An open deal's quote comes to about its deal's value, as a percentage of it.
NEAR_THE_DEALS_VALUE = [100, 96, 108, 92, 104]

RECENT_MONTHS = 3
"""Deals won in this month or the two before have an accepted quote."""


def _fits(recipe: tuple[str, list[tuple[str, int]], int], target_cents: int, priced: Mapping[str, Row]) -> bool:
    """Whether a quote of this kind can come to the target: at least one of its first
    product with what's beside it, and no more than the kind sensibly comes to."""
    main, beside, most_dollars = recipe
    least = priced[main].unit_price_cents + sum(priced[name].unit_price_cents * count for name, count in beside)
    return least <= target_cents <= most_dollars * 100


def _agreed_by_hand(list_price: int) -> int:
    """A price knocked down in the negotiation, to a round figure."""
    return (list_price - list_price // 16) // 500 * 500


def _lines(target_cents: int, number: int, priced: Mapping[str, Row], *, to_the_cent: bool) -> list[dict[str, Any]]:
    """A quote's lines, coming to about the target, at list prices but for one changed by hand.

    An accepted quote has to come to its deal's value exactly, so its last line's price
    makes up the difference. Every third of the others has its first line's price knocked down.
    """
    fitting = [recipe for recipe in RECIPES if _fits(recipe, target_cents, priced)]
    main, beside, _most = fitting[number % len(fitting)]
    main_price = priced[main].unit_price_cents
    if not to_the_cent and number % 3 == 0:
        main_price = _agreed_by_hand(main_price)
    rest = [(name, count, priced[name].unit_price_cents) for name, count in beside]
    left_for_main = target_cents - sum(count * price for _name, count, price in rest)
    chosen = [(main, left_for_main // main_price, main_price), *rest]
    if to_the_cent:
        name, count, price = chosen[-1]
        short_by = target_cents - sum(count * price for _name, count, price in chosen)
        chosen[-1] = (name, count, price + short_by)
    return [
        {
            "position": place,
            "product_id": priced[name].id,
            "name": name,
            "description": priced[name].description,
            "quantity": count,
            "unit_price_cents": price,
        }
        for place, (name, count, price) in enumerate(chosen, start=1)
    ]


def _on_open_deals(conn: Connection, today: date, priced: Mapping[str, Row]) -> list[dict[str, Any]]:
    """Drafts, sent quotes and the declined one, on the deals in Proposal and Negotiation."""
    being_quoted = conn.execute(
        select(deals.c.id, deals.c.value).where(deals.c.stage.in_(["proposal", "negotiation"])).order_by(deals.c.id)
    ).all()
    made: list[dict[str, Any]] = []
    for place, (deal, listed) in enumerate(zip(being_quoted, ON_OPEN_DEALS, strict=True)):
        for status, days_ago in listed:
            number = len(made)
            target = deal.value * NEAR_THE_DEALS_VALUE[number % len(NEAR_THE_DEALS_VALUE)]
            quote_date = today - timedelta(days=days_ago)
            quote: dict[str, Any] = {
                "deal_id": deal.id,
                "status": status,
                "quote_date": quote_date,
                "lines": _lines(target, place, priced, to_the_cent=False),
                **who.added(teammate(number), moment(quote_date, number)),
            }
            if status == "draft":
                # Every third draft has been worked on by a colleague since.
                if number % 3 == 0 and days_ago:
                    quote.update(who.changed(teammate(number + 1), moment(quote_date + timedelta(days=1), number)))
            else:
                sent_on = quote_date + timedelta(days=1)
                sender = teammate(number + 1) if number % 4 == 0 else teammate(number)
                quote.update(sent_on=sent_on, **who.changed(sender, moment(sent_on, number + 1)))
            if status == "declined":
                decided_on = quote_date + timedelta(days=13)
                quote.update(decided_on=decided_on, **who.changed(teammate(number), moment(decided_on, number + 2)))
            made.append(quote)
    return made


def _on_won_deals(conn: Connection, today: date, priced: Mapping[str, Row]) -> list[dict[str, Any]]:
    """One accepted quote on each deal won lately, at the deal's value, sent before its close
    date and accepted on it by whoever moved the deal to Won, at that moment (M4)."""
    won = conn.execute(
        select(
            deals.c.id,
            deals.c.value,
            deals.c.close_date,
            deals.c.created_by,
            stage_changes.c.created_by.label("won_by"),
            stage_changes.c.changed_at.label("won_at"),
        )
        .join(stage_changes, stage_changes.c.deal_id == deals.c.id)
        .where(
            deals.c.stage == "won",
            stage_changes.c.to_stage == "won",
            deals.c.close_date >= add_months(today, 1 - RECENT_MONTHS, 1),
        )
        .order_by(deals.c.id)
    ).all()
    made = []
    for number, deal in enumerate(won):
        sent_on = deal.close_date - timedelta(days=2 + number % 4)
        quote_date = sent_on - timedelta(days=1 + number % 3)
        made.append(
            {
                "deal_id": deal.id,
                "status": "accepted",
                "quote_date": quote_date,
                "sent_on": sent_on,
                "decided_on": deal.close_date,
                "lines": _lines(deal.value * 100, number, priced, to_the_cent=True),
                **who.added(deal.created_by, moment(quote_date, number)),
                **who.changed(deal.won_by, deal.won_at),
            }
        )
    return made


def _add(conn: Connection, quote: dict[str, Any]) -> None:
    """Saves a quote with the next number, and what sending would have fixed on it (M8)."""
    lines: Sequence[dict[str, Any]] = quote.pop("lines")
    fixed = {} if quote["status"] == "draft" else as_things_are_now(conn, quote["deal_id"])
    quote_id = conn.execute(
        insert(quotes)
        .values(
            number=documents.take_number(conn, "quote"),
            valid_until=quote["quote_date"] + timedelta(days=VALID_FOR_DAYS),
            subtotal_cents=sum(tax.line_amount(line["quantity"], line["unit_price_cents"]) for line in lines),
            **quote,
            **fixed,
        )
        .returning(quotes.c.id)
    ).scalar_one()
    added_at = quote["created_at"]
    conn.execute(
        insert(quote_lines),
        [{**line, "quote_id": quote_id, "created_at": added_at, "updated_at": added_at} for line in lines],
    )


def fill(conn: Connection, today: date) -> None:
    """Numbered in the order they were made, so the next new quote carries on after them (M8)."""
    add_missing_teammates(conn)
    priced = {product.name: product for product in conn.execute(select(products))}
    made = _on_won_deals(conn, today, priced) + _on_open_deals(conn, today, priced)
    for quote in sorted(made, key=lambda quote: quote["quote_date"]):
        _add(conn, quote)
