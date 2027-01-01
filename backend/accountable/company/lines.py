"""The lines on a quote or an invoice: how many there can be, reading them back, and how their
figures read. tax.py adds them up. Each area keeps its lines in a table of its own, with the
rules only it has, such as which words a line can hold.
"""

from collections.abc import Iterable, Sequence
from typing import Any

from sqlalchemy import Column, Connection, Row, select

from accountable import api
from accountable.company import tax

MAX_LINES = 100
PRICE_MESSAGE = "Enter a price in dollars and cents, such as 49.50"

# For a figure of the wrong kind in a line.
FIGURE_MESSAGES = {"quantity": tax.QUANTITY_MESSAGE, "unit_price_cents": PRICE_MESSAGE}


def money(cents: int) -> str:
    """$1,200.00: every amount carries its $ and its cents."""
    return f"${cents // 100:,}.{cents % 100:02d}"


def tax_label(label: str | None, rate: str) -> str:
    """Sales tax (8.875%), with Tax for a blank label."""
    return f"{(label or '').strip() or 'Tax'} ({rate}%)"


def in_order(conn: Connection, belongs_to: Column[int], document_id: int) -> Sequence[Row]:
    """One document's lines, first to last. belongs_to is the lines' own column that names their document."""
    lines = belongs_to.table
    return conn.execute(select(lines).where(belongs_to == document_id).order_by(lines.c.position)).all()


def with_amount(line: Row) -> dict[str, Any]:
    """A line as a reply shows it: what's saved, and its amount, which never is."""
    return {**line._mapping, "amount_cents": tax.line_amount(line.quantity, line.unit_price_cents)}


def checked_subtotal(lines: Iterable[tax.Line]) -> int:
    """The lines' amounts added up, refused past $1 trillion before anything is written (B17)."""
    subtotal = sum(tax.line_amount(line.quantity, line.unit_price_cents) for line in lines)
    if subtotal > tax.MAX_SUBTOTAL_CENTS:
        raise api.FieldError({"lines": tax.SUBTOTAL_MESSAGE})
    return subtotal
