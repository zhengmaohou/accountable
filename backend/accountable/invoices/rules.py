"""What can happen to an invoice: saving a draft, issuing, payments and voiding, and what
it shows as (IN2).

Each step runs inside the caller's db.writing(), so it's one transaction under the write
lock, and takes today's date and the person as arguments, so tests can fix them. The routes
and the sample data both come through here, so a sample invoice is issued and paid the way
a real one is. A step the invoice's status doesn't allow changes nothing and gets a 409, in
the words the page shows.
"""

from collections.abc import Sequence
from datetime import date, datetime, timedelta
from typing import Protocol

from fastapi import HTTPException
from sqlalchemy import Connection, Row, delete, func, insert, select, update

from accountable import api, who
from accountable.company import documents, tax
from accountable.crm.tables import deals
from accountable.invoices import schemas
from accountable.invoices.tables import invoice_lines, invoice_payments, invoices
from accountable.products.tables import products

CHANGED_MESSAGE = "This invoice has been issued, so it can't be changed. To fix a mistake, void it and create another."
ALREADY_ISSUED = "This invoice has already been issued."
NO_COMPANY_NAME = "Enter the company name in Company settings before issuing an invoice."
HAS_PAYMENTS = "This invoice has payments, so it can't be voided."
ONLY_ISSUED = "Only an issued invoice can be voided."
NOT_ISSUED = "Issue the invoice before recording a payment."
NOTHING_LEFT = "This invoice has nothing left to pay."


class NewLine(Protocol):
    """A line to save, as a request or the sample data gives it: only read here."""

    @property
    def product_id(self) -> int: ...

    @property
    def description(self) -> str: ...

    @property
    def quantity(self) -> int: ...

    @property
    def unit_price_cents(self) -> int: ...


def shows_as(status: str, due_on: date | None, paid_cents: int, today: date) -> schemas.ShownAs:
    """What an invoice shows as (IN2). Only an issued one depends on the day and on what's been paid:
    it's overdue once its due date has passed, part paid or not, and one due today isn't."""
    if status == "issued" and due_on is not None:
        if due_on < today:
            return "overdue"
        return "part_paid" if paid_cents else "issued"
    return "draft" if status == "draft" else "paid" if status == "paid" else "void"


def find(conn: Connection, invoice_id: int) -> Row:
    row = conn.execute(select(invoices).where(invoices.c.id == invoice_id)).one_or_none()
    if row is None:
        raise HTTPException(404, "Invoice not found")
    return row


def _a_draft(conn: Connection, invoice_id: int) -> Row:
    """Only a draft can be changed or deleted (IN14)."""
    invoice = find(conn, invoice_id)
    if invoice.status != "draft":
        raise HTTPException(409, CHANGED_MESSAGE)
    return invoice


def check_sums(lines: Sequence[tax.Line]) -> None:
    """An invoice bills for something, and for no more than a deal can be worth (IN8)."""
    subtotal = sum(tax.line_amount(line.quantity, line.unit_price_cents) for line in lines)
    if subtotal == 0:
        raise api.FieldError({"lines": schemas.NOTHING_TO_PAY})
    if subtotal > tax.MAX_SUBTOTAL_CENTS:
        raise api.FieldError({"lines": tax.SUBTOTAL_MESSAGE})


def _check_products(conn: Connection, lines: Sequence[NewLine], already_on_it: frozenset[int] = frozenset()) -> None:
    """Each line is picked from a product on the price list. An archived one isn't offered, though a line
    already on the draft stays when its product is archived after (IN7)."""
    wanted = {line.product_id for line in lines}
    active = {
        row.id: row.active
        for row in conn.execute(select(products.c.id, products.c.active).where(products.c.id.in_(wanted)))
    }
    problems = {}
    for position, line in enumerate(lines):
        if line.product_id not in active:
            problems[f"lines.{position}.product_id"] = schemas.PRODUCT_MESSAGE
        elif not active[line.product_id] and line.product_id not in already_on_it:
            problems[f"lines.{position}.product_id"] = schemas.ARCHIVED_MESSAGE
    if problems:
        raise api.FieldError(problems)


def _lines_of(conn: Connection, invoice_id: int) -> Sequence[Row]:
    return conn.execute(
        select(invoice_lines).where(invoice_lines.c.invoice_id == invoice_id).order_by(invoice_lines.c.position)
    ).all()


def _what_a_line_says(line: NewLine) -> tuple[int, str, int, int]:
    return (line.product_id, line.description, line.quantity, line.unit_price_cents)


def _put_lines(conn: Connection, invoice_id: int, lines: Sequence[NewLine]) -> None:
    conn.execute(delete(invoice_lines).where(invoice_lines.c.invoice_id == invoice_id))
    conn.execute(
        insert(invoice_lines),
        [
            {
                "invoice_id": invoice_id,
                "position": position,
                "product_id": line.product_id,
                "description": line.description,
                "quantity": line.quantity,
                "unit_price_cents": line.unit_price_cents,
            }
            for position, line in enumerate(lines)
        ],
    )


def add_draft(
    conn: Connection, *, deal_id: int, bill_to: str, lines: Sequence[NewLine], user_id: str | None, now: datetime
) -> int:
    """A draft for a deal that's Won at this moment (IN3). Nothing is worked out to keep."""
    stage = conn.execute(select(deals.c.stage).where(deals.c.id == deal_id)).scalar_one_or_none()
    if stage != "won":
        raise api.FieldError({"deal_id": schemas.DEAL_MESSAGE})
    _check_products(conn, lines)
    check_sums(lines)
    values = {"deal_id": deal_id, "status": "draft", "bill_to": bill_to, **who.added(user_id, now)}
    invoice_id = conn.execute(insert(invoices).values(**values).returning(invoices.c.id)).scalar_one()
    _put_lines(conn, invoice_id, lines)
    return invoice_id


def save_draft(
    conn: Connection,
    invoice_id: int,
    *,
    bill_to: str | None = None,
    lines: Sequence[NewLine] | None = None,
    user_id: str | None,
    now: datetime,
) -> None:
    """Changes a draft's Bill to, replaces its lines whole, or both. A save that alters nothing isn't a change (U10)."""
    invoice = _a_draft(conn, invoice_id)
    altered = bill_to is not None and bill_to != invoice.bill_to
    if lines is not None:
        current = _lines_of(conn, invoice_id)
        _check_products(conn, lines, frozenset(line.product_id for line in current))
        check_sums(lines)
        if [_what_a_line_says(line) for line in lines] != [_what_a_line_says(line) for line in current]:
            _put_lines(conn, invoice_id, lines)
            altered = True
    if altered:
        values = {"bill_to": invoice.bill_to if bill_to is None else bill_to, **who.changed(user_id, now)}
        conn.execute(update(invoices).where(invoices.c.id == invoice_id).values(**values))


def delete_draft(conn: Connection, invoice_id: int) -> None:
    """A draft has no number, so deleting one leaves no gap (IN11). Its lines go with it."""
    _a_draft(conn, invoice_id)
    conn.execute(delete(invoices).where(invoices.c.id == invoice_id))


def _alter(conn: Connection, invoice_id: int, user_id: str | None, now: datetime, **values: object) -> None:
    """Every step counts as a change to the invoice by whoever made it (IN5)."""
    conn.execute(update(invoices).where(invoices.c.id == invoice_id).values(**values, **who.changed(user_id, now)))


def issue(conn: Connection, invoice_id: int, *, today: date, user_id: str | None, now: datetime) -> str:
    """Gives a draft its number, its dates and everything it says from then on, and returns the number (IN12, IN13).

    The number is taken inside this same save, so two issued at the same moment can't share
    one, and a save that fails gives its number back (B15).
    """
    invoice = find(conn, invoice_id)
    if invoice.status != "draft":
        raise HTTPException(409, ALREADY_ISSUED)
    settings = documents.current_settings(conn)
    if settings.company_name is None:
        raise HTTPException(409, NO_COMPANY_NAME)
    sums = tax.totals(_lines_of(conn, invoice_id), settings.tax_rate)
    number = documents.take_number(conn, "invoice")
    _alter(
        conn,
        invoice_id,
        user_id,
        now,
        status="issued",
        number=number,
        issued_on=today,
        due_on=today + timedelta(days=settings.payment_terms_days),
        company_name=settings.company_name,
        company_address=settings.address,
        company_email=settings.email,
        company_phone=settings.phone,
        tax_label=settings.tax_label,
        tax_rate=settings.tax_rate,
        subtotal_cents=sums.subtotal_cents,
        tax_cents=sums.tax_cents,
        total_cents=sums.total_cents,
    )
    return number


def _paid(conn: Connection, invoice_id: int) -> int:
    paid = conn.execute(
        select(func.sum(invoice_payments.c.amount_cents)).where(invoice_payments.c.invoice_id == invoice_id)
    ).scalar_one()
    return int(paid or 0)


def record_payment(
    conn: Connection,
    invoice_id: int,
    *,
    paid_on: date,
    amount_cents: int,
    method: str,
    reference: str | None,
    today: date,
    user_id: str | None,
    now: datetime,
) -> int:
    """Records money received against an issued invoice, which becomes paid in the same save if nothing is left (IN16, IN17).

    The amount is checked against the balance as it stands inside the write lock, so two
    payments recorded at the same moment can't add up to more than is owed.
    """
    invoice = find(conn, invoice_id)
    if invoice.status == "draft":
        raise HTTPException(409, NOT_ISSUED)
    if invoice.status != "issued":
        raise HTTPException(409, NOTHING_LEFT)
    if paid_on > today:
        # The dashboard would count money that hasn't arrived.
        raise api.FieldError({"paid_on": schemas.DATE_FUTURE})
    balance = invoice.total_cents - _paid(conn, invoice_id)
    if amount_cents > balance:
        raise api.FieldError({"amount_cents": schemas.too_much(balance)})
    values = {"invoice_id": invoice_id, "paid_on": paid_on, "amount_cents": amount_cents, "method": method}
    payment_id = conn.execute(
        insert(invoice_payments)
        .values(**values, reference=reference, **who.added(user_id, now))
        .returning(invoice_payments.c.id)
    ).scalar_one()
    _alter(conn, invoice_id, user_id, now, status="paid" if amount_cents == balance else "issued")
    return payment_id


def delete_payment(conn: Connection, invoice_id: int, payment_id: int, *, user_id: str | None, now: datetime) -> None:
    """Takes back a payment entered by mistake. A paid invoice becomes issued again (IN18)."""
    find(conn, invoice_id)
    this_payment = (invoice_payments.c.id == payment_id) & (invoice_payments.c.invoice_id == invoice_id)
    if conn.execute(delete(invoice_payments).where(this_payment)).rowcount == 0:
        # Another invoice's payment is missing here too, so an address can only delete what's under it.
        raise HTTPException(404, "Payment not found")
    _alter(conn, invoice_id, user_id, now, status="issued")


def void(conn: Connection, invoice_id: int, *, user_id: str | None, now: datetime) -> None:
    """Cancels an issued invoice with no payments. It keeps its number and owes nothing (IN15)."""
    invoice = find(conn, invoice_id)
    if invoice.status != "issued":
        raise HTTPException(409, ONLY_ISSUED)
    if _paid(conn, invoice_id):
        raise HTTPException(409, HAS_PAYMENTS)
    _alter(conn, invoice_id, user_id, now, status="void")
