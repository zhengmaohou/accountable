"""The invoice routes (IN1 to IN34). Every one starts with /api/invoices, the payments' included.

Each save is one transaction under the write lock, and what can be done to an invoice is
decided inside it, by the invoice's status as the database has it (rules.py). The routes
with words of their own, such as /money, come before /{invoice_id}, so a word is never read
as an id.
"""

from collections.abc import Sequence
from dataclasses import asdict
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response

from accountable import api, db
from accountable.auth import CurrentUser
from accountable.company import documents
from accountable.invoices import layout, pdf, queries, rules, sample_data, schemas

router = APIRouter(prefix="/invoices")

RecordFilter = Annotated[int | None, Query(ge=1, le=api.MAX_ID)]

NO_PDF = "Issue the invoice to download its PDF."


def _pages(pages: Sequence[layout.Page]) -> list[dict]:
    """The pages as JSON, for the browser to draw (IN20)."""
    return [asdict(page) for page in pages]


@router.get("")
def list_invoices(
    today: api.Today, deal_id: RecordFilter = None, organization_id: RecordFilter = None
) -> list[schemas.InvoiceRow]:
    with db.reading() as conn:
        return queries.rows(conn, today, deal_id=deal_id, organization_id=organization_id)


@router.post("", status_code=201)
def add_invoice(
    body: schemas.InvoiceCreate, user: CurrentUser, today: api.Today, now: api.Now
) -> schemas.InvoiceDetail:
    with db.writing() as conn:
        invoice_id = rules.add_draft(
            conn, deal_id=body.deal_id, bill_to=body.bill_to, lines=body.lines, user_id=user, now=now
        )
        return queries.one(conn, invoice_id, today)


@router.get("/money")
def get_money(today: api.Today) -> schemas.Money:
    """The dashboard's Money section (IN29 to IN31)."""
    with db.reading() as conn:
        return queries.money(conn, today)


@router.post("/preview")
def preview_typed_draft(body: schemas.DraftPreview, today: api.Today) -> schemas.DraftPaper:
    """The paper of a draft as typed, with its sums. It checks what a save would, and saves nothing (IN20)."""
    rules.check_sums(body.lines)
    with db.reading() as conn:
        settings = documents.current_settings(conn)
    content = queries.typed_content(settings, body.bill_to, body.lines, today)
    return schemas.DraftPaper(
        pages=_pages(layout.lay_out(content, queries.look(settings))),
        subtotal_cents=content.subtotal_cents,
        tax_cents=content.tax_cents,
        total_cents=content.total_cents,
    )


@router.post("/sample-preview")
def preview_sample(body: schemas.SamplePreview, today: api.Today) -> schemas.Paper:
    """The sample invoice in the look as chosen on the Company settings page, before anything is saved (IN33)."""
    with db.reading() as conn:
        settings = documents.current_settings(conn)
    look = layout.Look(design=body.design, accent_color=body.accent_color, has_logo=body.logo)
    return schemas.Paper(pages=_pages(layout.lay_out(sample_data.sample_content(settings, today), look)))


@router.get("/{invoice_id}")
def get_invoice(invoice_id: api.PathId, today: api.Today) -> schemas.InvoiceDetail:
    with db.reading() as conn:
        return queries.one(conn, invoice_id, today)


@router.patch("/{invoice_id}")
def save_draft(
    invoice_id: api.PathId, body: schemas.InvoiceUpdate, user: CurrentUser, today: api.Today, now: api.Now
) -> schemas.InvoiceDetail:
    with db.writing() as conn:
        rules.save_draft(
            conn,
            invoice_id,
            # Whatever wasn't sent is left as it is.
            bill_to=body.bill_to if isinstance(body.bill_to, str) else None,
            lines=body.lines if isinstance(body.lines, list) else None,
            user_id=user,
            now=now,
        )
        return queries.one(conn, invoice_id, today)


@router.delete("/{invoice_id}", status_code=204)
def delete_draft(invoice_id: api.PathId) -> None:
    with db.writing() as conn:
        rules.delete_draft(conn, invoice_id)


@router.post("/{invoice_id}/issue")
def issue_invoice(invoice_id: api.PathId, user: CurrentUser, today: api.Today, now: api.Now) -> schemas.InvoiceDetail:
    with db.writing() as conn:
        rules.issue(conn, invoice_id, today=today, user_id=user, now=now)
        return queries.one(conn, invoice_id, today)


@router.post("/{invoice_id}/void")
def void_invoice(invoice_id: api.PathId, user: CurrentUser, today: api.Today, now: api.Now) -> schemas.InvoiceDetail:
    with db.writing() as conn:
        rules.void(conn, invoice_id, user_id=user, now=now)
        return queries.one(conn, invoice_id, today)


@router.post("/{invoice_id}/payments", status_code=201)
def record_payment(
    invoice_id: api.PathId, body: schemas.PaymentCreate, user: CurrentUser, today: api.Today, now: api.Now
) -> schemas.InvoiceDetail:
    """Replies with the invoice, so the page has its new balance and status at once."""
    with db.writing() as conn:
        rules.record_payment(conn, invoice_id, **body.model_dump(), today=today, user_id=user, now=now)
        return queries.one(conn, invoice_id, today)


@router.delete("/{invoice_id}/payments/{payment_id}")
def delete_payment(
    invoice_id: api.PathId, payment_id: api.PathId, user: CurrentUser, today: api.Today, now: api.Now
) -> schemas.InvoiceDetail:
    with db.writing() as conn:
        rules.delete_payment(conn, invoice_id, payment_id, user_id=user, now=now)
        return queries.one(conn, invoice_id, today)


@router.get("/{invoice_id}/preview")
def preview_invoice(invoice_id: api.PathId, today: api.Today) -> schemas.Paper:
    """The invoice's paper as its PDF would be drawn at this moment, in the look the settings have now (IN20)."""
    with db.reading() as conn:
        content, look = queries.paper(conn, invoice_id, today)
    return schemas.Paper(pages=_pages(layout.lay_out(content, look)))


@router.get("/{invoice_id}/pdf")
def download_pdf(invoice_id: api.PathId, today: api.Today) -> Response:
    """The PDF, made at this moment and never stored, as a file named by the invoice's number (IN23)."""
    with db.reading() as conn:
        content, look = queries.paper(conn, invoice_id, today)
        if content.number is None:
            raise HTTPException(409, NO_PDF)
        logo = documents.logo(conn) if look.has_logo else None
    data = pdf.pdf(layout.lay_out(content, look), logo, f"Invoice {content.number}")
    # A number holds only the prefix's letters, digits and hyphens and the count's digits, so it can't carry a path.
    disposition = f'attachment; filename="{content.number}.pdf"'
    return Response(data, media_type="application/pdf", headers={"Content-Disposition": disposition})
