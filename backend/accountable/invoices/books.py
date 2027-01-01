"""What invoices and payments post to the books (J3)."""

from collections.abc import Mapping
from datetime import datetime
from typing import Any

from accountable import books


def _words(number: str, organization: str | None) -> str:
    return ", ".join(part for part in (number, organization) if part)


def issued(invoice: Mapping[str, Any], organization: str | None, user: str | None, now: datetime) -> books.Entry:
    """The organization is the one it was issued to."""
    return books.Entry(
        kind=books.INVOICE,
        record_id=invoice["id"],
        invoice_id=invoice["id"],
        event="issued",
        entry_date=invoice["issue_date"],
        label=_words(invoice["number"], organization),
        lines=(
            books.debit(books.RECEIVABLE, invoice["total_cents"]),
            books.credit(books.REVENUE, invoice["subtotal_cents"]),
            books.credit(books.TAX_PAYABLE, invoice["tax_cents"]),
        ),
        created_by=user,
        created_at=now,
    )


def recorded(
    payment: Mapping[str, Any], number: str, organization: str | None, user: str | None, now: datetime
) -> books.Entry:
    """The number and organization are those of the invoice it was paid against."""
    return books.Entry(
        kind=books.PAYMENT,
        record_id=payment["id"],
        invoice_id=payment["invoice_id"],
        event="recorded",
        entry_date=payment["paid_on"],
        label=f"Payment on {_words(number, organization)}",
        lines=(
            books.debit(books.CASH, payment["amount_cents"]),
            books.credit(books.RECEIVABLE, payment["amount_cents"]),
        ),
        created_by=user,
        created_at=now,
    )
