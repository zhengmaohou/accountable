"""The invoices' reads: one invoice with its lines, payments and sums, the list, and the
dashboard's Money section.

A draft's sums are worked out on each read, at the settings' rate as it is then (IN9). An
issued invoice's are the ones it kept (IN13). What each invoice shows as, and its balance,
are worked out here too, from today as the caller gives it, so nothing is kept that a day
or a payment could put out of date. The list reads the payments and the drafts' lines in
one grouped query each, never a query for each invoice, and the Money section's figures
come from two grouped queries.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from fastapi import HTTPException
from sqlalchemy import Connection, Row, Select, case, extract, func, select

from accountable import who
from accountable.company import documents, tax
from accountable.company.schemas import rate_text
from accountable.crm.tables import deals, organizations
from accountable.invoices import layout, rules, schemas
from accountable.invoices.tables import invoice_lines, invoice_payments, invoices
from accountable.months import last_months
from accountable.users import person, users

_WITH_DEAL = (
    select(
        invoices,
        deals.c.name.label("deal_name"),
        deals.c.organization_id,
        organizations.c.name.label("organization_name"),
    )
    .join(deals, invoices.c.deal_id == deals.c.id)
    .outerjoin(organizations, deals.c.organization_id == organizations.c.id)
)
_WITH_NAMES = who.with_names(_WITH_DEAL, invoices)


def _row(invoice: Row, total_cents: int, paid_cents: int, today: date) -> dict[str, Any]:
    """What every invoice reply starts with. An invoice's organization is its deal's, as the deal has it today (IN3)."""
    owes = invoice.status in ("issued", "paid")
    return {
        "id": invoice.id,
        "number": invoice.number,
        "status": rules.shows_as(invoice.status, invoice.due_on, paid_cents, today),
        "deal": schemas.Named(id=invoice.deal_id, name=invoice.deal_name),
        "organization": (
            None
            if invoice.organization_id is None
            else schemas.Named(id=invoice.organization_id, name=invoice.organization_name)
        ),
        "issued_on": invoice.issued_on,
        "due_on": invoice.due_on,
        "total_cents": total_cents,
        "paid_cents": paid_cents,
        "balance_cents": total_cents - paid_cents if owes else None,
    }


def _days_overdue(shown: str, due_on: date | None, today: date) -> int | None:
    return (today - due_on).days if shown == "overdue" and due_on is not None else None


def _payments(conn: Connection, invoice_id: int) -> Sequence[Row]:
    """Newest first, each with who recorded it (IN17)."""
    return conn.execute(
        select(invoice_payments, users.c.name.label("created_by_name"), users.c.email.label("created_by_email"))
        .outerjoin(users, invoice_payments.c.created_by == users.c.id)
        .where(invoice_payments.c.invoice_id == invoice_id)
        .order_by(invoice_payments.c.paid_on.desc(), invoice_payments.c.id.desc())
    ).all()


@dataclass(frozen=True)
class _Read:
    """One invoice as the database has it: its own row with its deal's and its people's names, its lines
    and its payments. Three queries, whatever is made of them."""

    invoice: Row
    lines: Sequence[Row]
    payments: Sequence[Row]


def _read(conn: Connection, invoice_id: int) -> _Read:
    invoice = conn.execute(_WITH_NAMES.where(invoices.c.id == invoice_id)).one_or_none()
    if invoice is None:
        raise HTTPException(404, "Invoice not found")
    lines = conn.execute(
        select(invoice_lines).where(invoice_lines.c.invoice_id == invoice_id).order_by(invoice_lines.c.position)
    ).all()
    return _Read(invoice, lines, _payments(conn, invoice_id))


def _detail(read: _Read, settings_now: Row | None, today: date) -> schemas.InvoiceDetail:
    """The invoice as its replies send it. A draft is given the settings as they stand, for its tax and sums (IN9)."""
    invoice = read.invoice
    if settings_now is not None:
        label, rate = settings_now.tax_label, settings_now.tax_rate
        sums = tax.totals(read.lines, rate)
    else:
        label, rate = invoice.tax_label, invoice.tax_rate
        sums = tax.Totals(invoice.subtotal_cents, invoice.tax_cents, invoice.total_cents)
    row = _row(invoice, sums.total_cents, sum(payment.amount_cents for payment in read.payments), today)
    return schemas.InvoiceDetail(
        **row,
        **who.authorship(invoice),
        bill_to=invoice.bill_to,
        lines=[
            schemas.Line(**line._mapping, amount_cents=tax.line_amount(line.quantity, line.unit_price_cents))
            for line in read.lines
        ],
        subtotal_cents=sums.subtotal_cents,
        tax_cents=sums.tax_cents,
        tax_label=label,
        tax_rate=rate_text(rate),
        days_overdue=_days_overdue(row["status"], invoice.due_on, today),
        payments=[
            schemas.Payment.model_validate(
                {
                    **payment._mapping,
                    "created_by": person(payment.created_by, payment.created_by_name, payment.created_by_email),
                }
            )
            for payment in read.payments
        ],
    )


def one(conn: Connection, invoice_id: int, today: date) -> schemas.InvoiceDetail:
    read = _read(conn, invoice_id)
    is_draft = read.invoice.status == "draft"
    return _detail(read, documents.current_settings(conn) if is_draft else None, today)


def _paid(conn: Connection) -> dict[int, int]:
    """What's been paid on each invoice that has payments, in one query."""
    paid = conn.execute(
        select(invoice_payments.c.invoice_id, func.sum(invoice_payments.c.amount_cents)).group_by(
            invoice_payments.c.invoice_id
        )
    )
    # Postgres adds 64-bit numbers up as a decimal.
    return {invoice_id: int(total) for invoice_id, total in paid}


def _draft_totals(conn: Connection) -> dict[int, int]:
    """Each draft's total at the settings' rate as it is now, from one query of their lines (IN9, IN25)."""
    subtotals = conn.execute(
        select(invoice_lines.c.invoice_id, func.sum(invoice_lines.c.quantity * invoice_lines.c.unit_price_cents))
        .join(invoices, invoice_lines.c.invoice_id == invoices.c.id)
        .where(invoices.c.status == "draft")
        .group_by(invoice_lines.c.invoice_id)
    ).all()
    if not subtotals:
        return {}
    rate = documents.current_settings(conn).tax_rate
    return {invoice_id: int(subtotal) + tax.tax_on(int(subtotal), rate) for invoice_id, subtotal in subtotals}


def _filtered(query: Select, deal_id: int | None, organization_id: int | None) -> Select:
    if deal_id is not None:
        query = query.where(invoices.c.deal_id == deal_id)
    if organization_id is not None:
        query = query.where(deals.c.organization_id == organization_id)
    return query


def rows(
    conn: Connection, today: date, *, deal_id: int | None = None, organization_id: int | None = None
) -> list[schemas.InvoiceRow]:
    """Every invoice, newest first, or one deal's, or those of one organization's deals (IN27, IN28)."""
    found = conn.execute(_filtered(_WITH_DEAL, deal_id, organization_id).order_by(invoices.c.id.desc())).all()
    paid, draft_totals = _paid(conn), _draft_totals(conn)
    return [
        schemas.InvoiceRow(
            **_row(
                invoice,
                draft_totals.get(invoice.id, 0) if invoice.status == "draft" else invoice.total_cents,
                paid.get(invoice.id, 0),
                today,
            )
        )
        for invoice in found
    ]


LATE_BLOCKS = ("not_due", "1_30", "31_60", "61_90", "over_90")
"""How late the money owed is, in the order the dashboard shows it (IN30)."""


def _owed_by_block(conn: Connection, today: date) -> dict[str, tuple[int, int]]:
    """The balances of the issued invoices, added up and counted by how late each is.

    An invoice's days are today less its due date, so one due today is not yet due. The
    edges are dates worked out here, so both databases only compare dates.
    """
    paid = (
        select(invoice_payments.c.invoice_id, func.sum(invoice_payments.c.amount_cents).label("paid_cents"))
        .group_by(invoice_payments.c.invoice_id)
        .subquery()
    )
    block = case(
        (invoices.c.due_on >= today, "not_due"),
        (invoices.c.due_on >= today - timedelta(days=30), "1_30"),
        (invoices.c.due_on >= today - timedelta(days=60), "31_60"),
        (invoices.c.due_on >= today - timedelta(days=90), "61_90"),
        else_="over_90",
    )
    owed = (
        select(
            block.label("block"),
            (invoices.c.total_cents - func.coalesce(paid.c.paid_cents, 0)).label("balance_cents"),
        )
        .outerjoin(paid, paid.c.invoice_id == invoices.c.id)
        # Drafts, paid and void invoices owe nothing (IN29).
        .where(invoices.c.status == "issued")
        .subquery()
    )
    found = conn.execute(
        select(owed.c.block, func.sum(owed.c.balance_cents), func.count()).group_by(owed.c.block)
    ).all()
    return {name: (int(cents), count) for name, cents, count in found}


def _paid_by_month(conn: Connection, since: date) -> dict[str, int]:
    """The payments received from this day on, added up by the month of each payment's own date (IN31)."""
    dated = (
        select(
            extract("year", invoice_payments.c.paid_on).label("year"),
            extract("month", invoice_payments.c.paid_on).label("month"),
            invoice_payments.c.amount_cents,
        )
        .where(invoice_payments.c.paid_on >= since)
        .subquery()
    )
    found = conn.execute(
        select(dated.c.year, dated.c.month, func.sum(dated.c.amount_cents)).group_by(dated.c.year, dated.c.month)
    ).all()
    return {f"{int(year)}-{int(month):02d}": int(cents) for year, month, cents in found}


def money(conn: Connection, today: date) -> schemas.Money:
    """What customers owe, how much of it is overdue and how late, and the payments by month, in one reply."""
    owed = _owed_by_block(conn, today)
    late = [
        schemas.LateBlock(block=name, cents=owed.get(name, (0, 0))[0], count=owed.get(name, (0, 0))[1])
        for name in LATE_BLOCKS
    ]
    overdue = late[1:]
    months = last_months(today)
    first_year, first_month = (int(part) for part in months[0].key.split("-"))
    paid = _paid_by_month(conn, date(first_year, first_month, 1))
    return schemas.Money(
        owed_cents=sum(block.cents for block in late),
        overdue_cents=sum(block.cents for block in overdue),
        overdue_count=sum(block.count for block in overdue),
        late=late,
        months=[schemas.MonthPaid(key=month.key, label=month.label, cents=paid.get(month.key, 0)) for month in months],
    )


def look(settings: Row, has_logo: bool | None = None) -> layout.Look:
    """How the company's invoices look, as the settings stand when the paper is drawn (B18)."""
    return layout.Look(
        design=settings.design,
        accent_color=settings.accent_color,
        has_logo=settings.logo_type is not None if has_logo is None else has_logo,
    )


def _company_now(settings: Row) -> layout.Company:
    return layout.Company(settings.company_name, settings.address, settings.email, settings.phone)


def paper(conn: Connection, invoice_id: int, today: date) -> tuple[layout.Content, layout.Look]:
    """What an invoice's paper says, and the look to draw it in. It says what it kept at issue, with its
    payments and status at this moment, or for a draft, how it would read if issued today (IN13, IN19).
    The look is the settings' as they stand, whenever the invoice was issued (B18)."""
    read = _read(conn, invoice_id)
    settings = documents.current_settings(conn)
    kept = read.invoice
    if kept.status == "draft":
        invoice = _detail(read, settings, today)
        company, tax_rate = _company_now(settings), settings.tax_rate
        issued_on, due_on = today, today + timedelta(days=settings.payment_terms_days)
    else:
        invoice = _detail(read, None, today)
        company = layout.Company(kept.company_name, kept.company_address, kept.company_email, kept.company_phone)
        tax_rate, issued_on, due_on = kept.tax_rate, kept.issued_on, kept.due_on
    content = layout.Content(
        company=company,
        number=invoice.number,
        issued_on=issued_on,
        due_on=due_on,
        bill_to=invoice.bill_to,
        lines=[layout.PaperLine(line.description, line.quantity, line.unit_price_cents) for line in invoice.lines],
        tax_label=invoice.tax_label,
        tax_rate=tax_rate,
        subtotal_cents=invoice.subtotal_cents,
        tax_cents=invoice.tax_cents,
        total_cents=invoice.total_cents,
        paid_cents=invoice.paid_cents,
        shown=invoice.status,
    )
    return content, look(settings)


def typed_content(settings: Row, bill_to: str, lines: Sequence[schemas.TypedLine], today: date) -> layout.Content:
    """A draft as typed, not yet saved: how it would read if issued today, at the settings as they stand."""
    described = [layout.PaperLine(line.description, line.quantity, line.unit_price_cents) for line in lines]
    sums = tax.totals(lines, settings.tax_rate)
    return layout.Content(
        company=_company_now(settings),
        number=None,
        issued_on=today,
        due_on=today + timedelta(days=settings.payment_terms_days),
        bill_to=bill_to,
        lines=described,
        tax_label=settings.tax_label,
        tax_rate=settings.tax_rate,
        subtotal_cents=sums.subtotal_cents,
        tax_cents=sums.tax_cents,
        total_cents=sums.total_cents,
        paid_cents=0,
        shown="draft",
    )
