"""What an invoice shows as, how late it is and what's owed on it (V3, V29), with today passed in,
and the Bill to a new draft starts with (V5).

Worked out from what's stored, never kept, so the page, the table and the dashboard agree,
and an invoice moves into Overdue, and along the groups of How late, as the days pass (V31).
"""

from datetime import date
from typing import Literal

from accountable.aged import days_past_due
from accountable.invoices.tables import DRAFT, VOID

ShowsAs = Literal["draft", "issued", "part_paid", "overdue", "paid", "void"]


def owed(status: str, total_cents: int | None, paid_cents: int) -> int:
    """Nothing is owed on a draft or a void invoice."""
    if status in (DRAFT, VOID) or total_cents is None:
        return 0
    return total_cents - paid_cents


def shows_as(status: str, total_cents: int | None, paid_cents: int, due_date: date | None, today: date) -> ShowsAs:
    """The first of the six in V3 that fits."""
    if status == DRAFT or total_cents is None or due_date is None:
        return "draft"
    if status == VOID:
        return "void"
    if paid_cents >= total_cents:
        return "paid"
    if today > due_date:
        return "overdue"
    return "part_paid" if paid_cents > 0 else "issued"


def days_late(shown: ShowsAs, due_date: date | None, today: date) -> int | None:
    """Days past the due date, for an overdue invoice only."""
    if shown != "overdue" or due_date is None:
        return None
    return days_past_due(due_date, today)


def bill_to(organization: str | None, contact: str | None, email: str | None) -> str | None:
    """The organization's name, then Attn: and the main contact's name, then their email, each on
    its own line, leaving out any that's blank (V5)."""
    parts = [organization, f"Attn: {contact}" if contact else None, email]
    return "\n".join(part for part in parts if part) or None
