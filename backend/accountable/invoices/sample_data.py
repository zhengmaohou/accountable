"""The sample invoices and payments (IN35 to IN37), and the made-up invoice the Company
settings page previews (IN33).

There's an invoice for every deal won in the last 12 months, each adding up to its deal's
value, made through rules.py, so each is issued, paid and voided the way a real one is and
takes its number as a real one does. What each one shows as comes from its own dates, never
from its place in a list, so every status, every block of how late the money is and every
month of payments has an example whatever day the database is made.

The previewed invoice is never saved and counts nowhere. Its customer, lines and part
payment are made up here, and its company's details, tax and prefix are the saved ones.
"""

from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta

from sqlalchemy import Connection, Row, select

from accountable.company import tax
from accountable.company.documents import DIGITS
from accountable.company.layout import Company, PaperLine
from accountable.crm.tables import contacts, deals, organizations
from accountable.invoices import rules
from accountable.invoices.paper import Content
from accountable.invoices.tables import METHODS
from accountable.months import last_months, month_key
from accountable.products.tables import products
from accountable.sample import moment
from accountable.users import add_missing_teammates, teammate

DRAFTS = 3
"""The newest wins, not issued yet."""
NOT_YET_PAID = 2
"""Of the invoices not yet due, the newest two have nothing paid, and the next three are part paid."""
PART_PAID = 3
ISSUED_WITHIN_DAYS = 4
"""A month's newest win is invoiced this long after it closes, and each one before it a day sooner."""
REPLACED_AFTER_DAYS = 9
"""How long after a void invoice its replacement is issued, as a correction would be."""
MOST_OF_A_LINE = 40
"""No line bills for more of a thing than this."""
DAYS_LATE = {"Brightwater Solar": 45, "Ironwood Joinery": 24, "Juniper Health": 12}
"""The customers who pay after the due date, by how long. Everyone else pays before it."""


@dataclass(frozen=True)
class _Picked:
    """A line as the rules take one."""

    product_id: int
    description: str
    quantity: int
    unit_price_cents: int


@dataclass
class _Invoice:
    """One sample invoice in the making."""

    number: int
    """Its turn among the sample invoices, which decides whose it is and how it's paid."""
    deal: Row
    issued_on: date
    role: str = "paid"
    """draft, void, unpaid, part_paid, overdue or paid."""
    payments: list[tuple[date, int]] = field(default_factory=list)
    """Each payment's date and its share of the total, as a percentage. 100 is whatever is left."""

    @property
    def due_on(self) -> date:
        return self.issued_on + timedelta(days=30)


def _won_deals(conn: Connection, today: date) -> Sequence[Row]:
    """The deals won in the last 12 months, oldest first, each with who it's for."""
    first_year, first_month = (int(part) for part in last_months(today)[0].key.split("-"))
    return conn.execute(
        select(
            deals.c.id,
            deals.c.value,
            deals.c.close_date,
            organizations.c.name.label("organization"),
            contacts.c.name.label("contact"),
        )
        .outerjoin(organizations, deals.c.organization_id == organizations.c.id)
        .outerjoin(contacts, deals.c.main_contact_id == contacts.c.id)
        .where(deals.c.stage == "won", deals.c.close_date >= date(first_year, first_month, 1))
        .order_by(deals.c.close_date, deals.c.id)
    ).all()


def _lines(priced: Sequence[Row], cents: int, number: int) -> list[_Picked]:
    """Two to four lines from the price list that add up to exactly this much: all but the last at the
    list's own prices, and the last with its price adjusted to close the gap (IN35)."""
    picked: list[_Picked] = []
    left = cents
    for step in range(1 + number % 3):
        # Half of what's left at most, so there's always something for the lines after it.
        affordable = [
            product
            for product in priced
            if product.unit_price_cents <= left // 2 and product.id not in {line.product_id for line in picked}
        ]
        if not affordable:
            break
        product = affordable[(number + step * 3) % len(affordable)]
        quantity = min(MOST_OF_A_LINE, left // 2 // product.unit_price_cents)
        picked.append(_Picked(product.id, product.name, quantity, product.unit_price_cents))
        left -= quantity * product.unit_price_cents
    others = [product for product in priced if product.id not in {line.product_id for line in picked}]
    closing = others[number % len(others)]
    return [*picked, _Picked(closing.id, closing.name, 1, left)]


def _invoices(won: Sequence[Row], today: date) -> list[_Invoice]:
    """An invoice for each win, issued on its close date or within a few days of it, never after today."""
    newest_first: dict[str, list[Row]] = {}
    for deal in reversed(won):
        newest_first.setdefault(month_key(deal.close_date), []).append(deal)
    made = []
    for number, deal in enumerate(won):
        place = newest_first[month_key(deal.close_date)].index(deal)
        after = timedelta(days=max(0, ISSUED_WITHIN_DAYS - place))
        made.append(_Invoice(number, deal, min(deal.close_date + after, today)))
    return made


def _late_block(invoice: _Invoice, today: date) -> int:
    """Which block of how late the money is: 1 for 1 to 30 days, up to 4 for over 90 (IN30)."""
    return min(4, ((today - invoice.due_on).days + 29) // 30)


def _give_roles(invoices: list[_Invoice], today: date) -> _Invoice:
    """Decides what each invoice shows as, from its own dates, and returns the void one's replacement (IN36)."""
    newest_first = sorted(invoices, key=lambda invoice: (invoice.deal.close_date, invoice.deal.id), reverse=True)
    for invoice in newest_first[:DRAFTS]:
        invoice.role = "draft"
    # The void one is from before this month, so its replacement has had time to be issued since.
    this_month = month_key(today)
    older = [invoice for invoice in newest_first[DRAFTS:] if month_key(invoice.deal.close_date) != this_month]
    void = older[min(1, len(older) - 1)]
    void.role = "void"
    replaced_on = min(void.issued_on + timedelta(days=REPLACED_AFTER_DAYS), today)
    replacement = _Invoice(len(invoices), void.deal, replaced_on)

    billed = [invoice for invoice in [*invoices, replacement] if invoice.role == "paid"]
    billed.sort(key=lambda invoice: (invoice.issued_on, invoice.number), reverse=True)
    not_yet_due = [invoice for invoice in billed if invoice.due_on >= today]
    for invoice in not_yet_due[:NOT_YET_PAID]:
        invoice.role = "unpaid"
    for invoice in not_yet_due[NOT_YET_PAID : NOT_YET_PAID + PART_PAID]:
        invoice.role = "part_paid"
    # Two overdue in each of the two nearest blocks, and one in each of the two furthest.
    room = {1: 2, 2: 2, 3: 1, 4: 1}
    for invoice in billed:
        block = _late_block(invoice, today)
        if invoice.due_on < today and room[block]:
            room[block] -= 1
            invoice.role = "overdue"
    return replacement


def _paid_off_on(invoice: _Invoice, today: date) -> date:
    """When the last of a paid invoice came in, which can't be later than today."""
    days_late = DAYS_LATE.get(invoice.deal.organization)
    if days_late is None:
        return min(invoice.issued_on + timedelta(days=9 + invoice.number % 12), today)
    return min(invoice.due_on + timedelta(days=days_late), today)


def _plan_payments(invoices: list[_Invoice], today: date) -> None:
    """Decides each invoice's payments: every method, some invoices paid in two payments, an overdue one
    part paid, three customers who pay late, and a payment in each of the last 12 months (IN36)."""
    for invoice in invoices:
        if invoice.role == "paid":
            if invoice.number % 4 == 0:
                # A deposit the day the deal closed, ahead of the invoice, and the rest once it's issued.
                invoice.payments.append((invoice.deal.close_date, 40))
            invoice.payments.append((_paid_off_on(invoice, today), 100))
        if invoice.role == "part_paid":
            invoice.payments.append((invoice.issued_on, 45))
    overdue = [invoice for invoice in invoices if invoice.role == "overdue"]
    if overdue:
        # Overdue whether or not some of it is paid (IN2).
        overdue[0].payments.append((overdue[0].issued_on, 30))
    _pay_in_every_month(invoices, today)


def _pay_in_every_month(invoices: list[_Invoice], today: date) -> None:
    """A month with no payment gets a deposit on one of its wins, the day that deal closed."""
    paid_in = {month_key(paid_on) for invoice in invoices for paid_on, _share in invoice.payments}
    for month in last_months(today):
        if month.key in paid_in:
            continue
        closed_then = [invoice for invoice in invoices if month_key(invoice.deal.close_date) == month.key]
        takes_it = [invoice for invoice in closed_then if invoice.role == "paid"] or [
            invoice for invoice in closed_then if invoice.role == "overdue"
        ]
        if takes_it:
            takes_it[0].payments.insert(0, (takes_it[0].deal.close_date, 40))


class _Clock:
    """A working-hours time for each thing done to an invoice, never earlier than the last."""

    def __init__(self) -> None:
        self.last = datetime.min

    def at(self, day: date, number: int) -> datetime:
        self.last = max(moment(day, number), self.last + timedelta(minutes=7))
        return self.last


def _write(conn: Connection, invoice: _Invoice, priced: Sequence[Row], today: date, paid_so_far: int) -> int:
    """Makes one invoice through the rules, as far as its role takes it. Returns how many payments it recorded."""
    clock = _Clock()
    owner = teammate(invoice.number)
    bill_to = "\n".join(name for name in (invoice.deal.organization, invoice.deal.contact) if name)
    lines = _lines(priced, invoice.deal.value * 100, invoice.deal.id)
    added_on = invoice.deal.close_date if invoice.role == "draft" else invoice.issued_on
    invoice_id = rules.add_draft(
        conn,
        deal_id=invoice.deal.id,
        bill_to=bill_to,
        lines=lines,
        user_id=owner,
        now=clock.at(added_on, invoice.number),
    )
    if invoice.role == "draft":
        return 0
    rules.issue(
        conn, invoice_id, today=invoice.issued_on, user_id=owner, now=clock.at(invoice.issued_on, invoice.number)
    )
    if invoice.role == "void":
        voided_on = min(invoice.issued_on + timedelta(days=REPLACED_AFTER_DAYS - 1), today)
        rules.void(conn, invoice_id, user_id=teammate(invoice.number + 1), now=clock.at(voided_on, invoice.number))
        return 0
    total = rules.find(conn, invoice_id).total_cents
    left = total
    for count, (paid_on, share) in enumerate(invoice.payments, start=paid_so_far):
        # A share is rounded to whole dollars, and the last payment of a paid invoice is whatever is left.
        amount = left if share == 100 else total * share // 10000 * 100
        method = METHODS[count % len(METHODS)]
        rules.record_payment(
            conn,
            invoice_id,
            paid_on=paid_on,
            amount_cents=amount,
            method=method,
            reference=f"Check {1040 + count}" if method == "check" else None,
            today=today,
            user_id=teammate(invoice.number + count),
            now=clock.at(max(paid_on, invoice.issued_on), invoice.number + count),
        )
        left -= amount
    return len(invoice.payments)


def fill(conn: Connection, today: date) -> None:
    """The sample invoices and payments, dated from this day, after the deals, the products and the company
    they read. The invoices are issued in date order, so their numbers run in the order they were issued,
    with no gaps, and the count is left at the last (IN35)."""
    add_missing_teammates(conn)
    priced = conn.execute(select(products).where(products.c.active).order_by(products.c.id)).all()
    invoices = _invoices(_won_deals(conn, today), today)
    if not invoices or not priced:
        return
    invoices.append(_give_roles(invoices, today))
    _plan_payments(invoices, today)
    # Drafts are added last, as the newest things there are. They have no date of issue to order them by.
    in_order = sorted(invoices, key=lambda invoice: (invoice.role == "draft", invoice.issued_on, invoice.number))
    recorded = 0
    for invoice in in_order:
        recorded += _write(conn, invoice, priced, today, recorded)


SAMPLE_BILL_TO = "Larkspur Dental\nPriya Raman\n19 Mill Lane\nBeacon, NY 12508"
# Three lines, one of them priced with cents.
SAMPLE_LINES = (
    PaperLine("Standard license, per user per year", 12, 48000),
    PaperLine("Annual support plan", 1, 360000),
    PaperLine("Extra user seat, per month", 6, 4950),
)
SAMPLE_PAID_CENTS = 400000
SAMPLE_ISSUED_DAYS_AGO = 12


def sample_content(settings: Row, today: date) -> Content:
    """What the sample invoice says, as the settings stand: issued a few days ago, and part paid."""
    issued_on = today - timedelta(days=SAMPLE_ISSUED_DAYS_AGO)
    sums = tax.totals(SAMPLE_LINES, settings.tax_rate)
    return Content(
        company=Company(settings.company_name, settings.address, settings.email, settings.phone),
        number=f"{settings.invoice_prefix}{0:0{DIGITS}d}",
        issued_on=issued_on,
        due_on=issued_on + timedelta(days=settings.payment_terms_days),
        bill_to=SAMPLE_BILL_TO,
        lines=SAMPLE_LINES,
        tax_label=settings.tax_label,
        tax_rate=settings.tax_rate,
        subtotal_cents=sums.subtotal_cents,
        tax_cents=sums.tax_cents,
        total_cents=sums.total_cents,
        paid_cents=SAMPLE_PAID_CENTS,
        shown="part_paid",
    )
