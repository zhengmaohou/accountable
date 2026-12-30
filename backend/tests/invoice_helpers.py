"""What the invoice tests share: a won deal to bill, products to pick lines from, and the saves."""

from dataclasses import dataclass
from datetime import date
from typing import Any, Literal

from accountable import db
from accountable.company.tables import company_settings
from accountable.invoices import rules
from accountable.invoices.tables import invoice_lines, invoice_payments, invoices
from accountable.users import TEAMMATES
from conftest import NOW, TODAY, Make
from sqlalchemy import func, select, update

INVOICES = "/api/invoices"
ALEX, DANA = TEAMMATES[0], TEAMMATES[1]
ALEX_PERSON = {"id": ALEX.id, "name": ALEX.name}
DANA_PERSON = {"id": DANA.id, "name": DANA.name}
SAVED_AT = "2026-10-31T15:00:00Z"  # conftest's NOW, as replies write it

BILL_TO = "Harbor & Pine\nSam Carter"
CHANGED = "This invoice has been issued, so it can't be changed. To fix a mistake, void it and create another."

# The sample company's tax, so sums match the "three lines" case in shared/totals-cases.json.
COMPANY = {
    "company_name": "Plainsong Systems",
    "address": "48 Orchard Row, Suite 210\nBrooklyn, NY 11201",
    "email": "accounts@plainsong.example",
    "phone": "(718) 555-0142",
    "tax_label": "Sales tax",
    "tax_rate": 8875,
    "payment_terms_days": 30,
}


def set_settings(**values: Any) -> None:
    with db.writing() as conn:
        conn.execute(update(company_settings).values(**values))


class Billing:
    """A won deal at an organization, with three products on the price list."""

    def __init__(self, make: Make):
        self.make = make
        self.organization = make.organization("Harbor & Pine")
        self.contact = make.contact("Sam Carter", organization_id=self.organization, status="customer")
        self.deal = self.won_deal("Annual support")
        self.license = make.product("Standard license", unit_price_cents=48000)
        self.support = make.product("Annual support plan", unit_price_cents=360000)
        self.seat = make.product("Extra user seat", unit_price_cents=4950)

    def won_deal(self, name: str, **values: Any) -> int:
        row: dict[str, Any] = {
            "stage": "won",
            "value": 5000,
            "close_date": date(2026, 10, 20),
            "organization_id": self.organization,
            "main_contact_id": self.contact,
            **values,
        }
        return self.make.deal(name, **row)

    def three_lines(self) -> list[dict]:
        """Subtotal $4,708.50, tax $417.88 at 8.875%, total $5,126.38."""
        return [
            line(self.license, "Standard license", 2, 48000),
            line(self.support, "Annual support plan", 1, 360000),
            line(self.seat, "Extra user seat", 3, 4950),
        ]


SUBTOTAL, TAX, TOTAL = 470850, 41788, 512638


@dataclass(frozen=True)
class Picked:
    """A line as the rules take one."""

    product_id: int
    description: str
    quantity: int
    unit_price_cents: int


def quick(
    billing: Billing,
    status: Literal["draft", "issued", "paid", "void"] = "issued",
    *,
    lines: list[dict] | None = None,
    today: date = TODAY,
) -> int:
    """An invoice in this status, made by Alex through the rules in one save, for tests about something else."""
    picked = [Picked(**item) for item in lines or billing.three_lines()]
    with db.writing() as conn:
        invoice = rules.add_draft(conn, deal_id=billing.deal, bill_to=BILL_TO, lines=picked, user_id=ALEX.id, now=NOW)
        if status != "draft":
            rules.issue(conn, invoice, today=today, user_id=ALEX.id, now=NOW)
        if status == "paid":
            total = stored_in(conn, invoice)["total_cents"]
            rules.record_payment(
                conn,
                invoice,
                paid_on=today,
                amount_cents=total,
                method="card",
                reference=None,
                today=today,
                user_id=ALEX.id,
                now=NOW,
            )
        if status == "void":
            rules.void(conn, invoice, user_id=ALEX.id, now=NOW)
    return invoice


def stored_in(conn, invoice_id: int) -> dict:
    return dict(conn.execute(select(invoices).where(invoices.c.id == invoice_id)).one()._mapping)


def line(product_id: int, description: str = "Standard license", quantity: int = 1, unit_price_cents: int = 48000):
    return {
        "product_id": product_id,
        "description": description,
        "quantity": quantity,
        "unit_price_cents": unit_price_cents,
    }


def ok(reply, status: int = 200) -> Any:
    assert reply.status_code == status, reply.text
    return reply.json() if reply.content else None


def error_fields(reply) -> dict[str, str]:
    assert reply.status_code == 422, reply.text
    assert reply.json()["detail"] == "Check the form."
    return reply.json()["fields"]


def refused(reply) -> str:
    assert reply.status_code == 409, reply.text
    return reply.json()["detail"]


def add_draft(api, billing: Billing, lines: list[dict] | None = None, **values: Any) -> dict:
    body = {"deal_id": billing.deal, "bill_to": BILL_TO, "lines": lines or billing.three_lines(), **values}
    return ok(api.post(INVOICES, json=body), 201)


def step(api, invoice_id: int, name: str):
    """Issue or void, which send nothing but still have to say they're JSON, as the page's requests do."""
    return api.post(f"{INVOICES}/{invoice_id}/{name}", headers={"content-type": "application/json"})


def issue(api, invoice_id: int) -> dict:
    return ok(step(api, invoice_id, "issue"))


def add_issued(api, billing: Billing, lines: list[dict] | None = None, **values: Any) -> dict:
    return issue(api, add_draft(api, billing, lines, **values)["id"])


def pay(api, invoice_id: int, amount_cents: int, **values: Any):
    body = {"paid_on": "2026-10-31", "amount_cents": amount_cents, "method": "bank_transfer", **values}
    sent = {name: value for name, value in body.items() if value is not ...}
    return api.post(f"{INVOICES}/{invoice_id}/payments", json=sent)


def read(api, invoice_id: int) -> dict:
    return ok(api.get(f"{INVOICES}/{invoice_id}"))


def stored(invoice_id: int) -> dict:
    with db.reading() as conn:
        return stored_in(conn, invoice_id)


def count(table=invoices) -> int:
    with db.reading() as conn:
        return conn.execute(select(func.count()).select_from(table)).scalar_one()


def everything() -> dict[str, list[tuple]]:
    """Every row of the invoices' three tables, to show that a refusal changed nothing."""
    with db.reading() as conn:
        return {
            table.name: [tuple(row) for row in conn.execute(select(table).order_by(table.c.id))]
            for table in (invoices, invoice_lines, invoice_payments)
        }
