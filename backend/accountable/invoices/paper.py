"""What an invoice's paper says (IN19, IN22). company/layout.py decides how it looks and where it all goes."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date

from accountable.company import layout
from accountable.company.lines import money, tax_label
from accountable.company.schemas import rate_text

# Each mark has a color of its own, whatever the accent color, all dark enough to read on white (IN22).
MARKS = {"paid": ("PAID", "#047A5B"), "overdue": ("OVERDUE", "#D23E62"), "void": ("VOID", "#4A6B76")}


@dataclass(frozen=True)
class Content:
    """An invoice as its paper has it. A draft's is how it would read if issued today (IN19)."""

    company: layout.Company
    number: str | None
    """None on a draft, which reads Draft where the number goes."""
    issued_on: date
    due_on: date
    bill_to: str
    lines: Sequence[layout.PaperLine]
    tax_label: str | None
    tax_rate: int
    """Thousandths of a percent."""
    subtotal_cents: int
    tax_cents: int
    total_cents: int
    paid_cents: int
    shown: str
    """What the invoice shows as (IN2), which decides its mark."""


def _sums(content: Content) -> list[tuple[str, str]]:
    """Each sum down to the total. A rate of 0% leaves the tax out, and what's been paid shows only once
    something has (IN19)."""
    rows = [("Subtotal", money(content.subtotal_cents))]
    if content.tax_rate:
        rows.append((tax_label(content.tax_label, rate_text(content.tax_rate)), money(content.tax_cents)))
    rows.append(("Total", money(content.total_cents)))
    if content.paid_cents:
        rows.append(("Paid", money(content.paid_cents)))
    return rows


def _balance(content: Content) -> tuple[str, str] | None:
    """What's still owed. A void invoice owes nothing, and says nothing about it."""
    if content.shown == "void":
        return None
    return "Balance due", money(content.total_cents - content.paid_cents)


def lay_out(content: Content, look: layout.Look) -> list[layout.Page]:
    """The invoice's pages in the look given, for its preview and its PDF (IN20)."""
    document = layout.Document(
        title="Invoice",
        company=content.company,
        number=content.number or "Draft",
        dates=(("Issued", content.issued_on), ("Due", content.due_on)),
        recipient_label="Bill to",
        recipient=content.bill_to,
        item_heading="Description",
        lines=content.lines,
        sums=_sums(content),
        due=_balance(content),
        mark=MARKS.get(content.shown),
    )
    return layout.lay_out(document, look)
