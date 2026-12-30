"""The quotes' routes and their queries (QT1 to QT33).

Every write runs in one transaction under the write lock, and checks the quote's status
and its deal's stage inside it, so a teammate's send or a move on the board can't slip in
between. Quotes are never deleted, so there's no delete route, and DELETE gets a 405 (QT22).
"""

from collections.abc import Collection, Mapping, Sequence
from datetime import date, datetime, timedelta
from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Query, Response
from sqlalchemy import Connection, Row, bindparam, delete, insert, select, update

from accountable import api, db, who
from accountable.auth import CurrentUser
from accountable.company import documents, tax
from accountable.company.tables import company_settings
from accountable.crm import rules
from accountable.crm.tables import deals, organizations
from accountable.products.tables import products
from accountable.quotes import pdf, schemas
from accountable.quotes.document import (
    VALID_FOR_DAYS,
    Document,
    accepted_number,
    as_things_are_now,
    for_new,
    read,
    tax_rate_of,
)
from accountable.quotes.tables import quote_lines, quotes

router = APIRouter(prefix="/quotes")

DealId = Annotated[int, Query(ge=1, le=api.MAX_ID)]
OnlyThisDeal = Annotated[int | None, Query(ge=1, le=api.MAX_ID)]
OnlyThisOrganization = Annotated[int | None, Query(ge=1, le=api.MAX_ID)]

CLOSED_TO_NEW_QUOTES = "This deal is closed, so it can't take a new quote."
CLOSED_TO_SENDING = "This deal is closed, so its quotes can't be sent."
CLOSED_TO_ACCEPTING = "This deal is closed, so its quotes can't be accepted."
NO_ORGANIZATION = "Give the deal an organization before sending its quote."
NO_LINES = "Add a line before sending the quote."
NO_COMPANY_NAME = "Add the company's name in Company settings first."

# What a line's boxes hold, which is all a save can change on a line already on the quote (QT8).
TYPED = ("description", "quantity", "unit_price_cents")

_rows = (
    select(
        quotes.c.id,
        quotes.c.number,
        quotes.c.status,
        quotes.c.quote_date,
        quotes.c.valid_until,
        quotes.c.subtotal_cents,
        quotes.c.tax_rate,
        deals.c.id.label("deal_id"),
        deals.c.name.label("deal_name"),
        organizations.c.id.label("organization_id"),
        organizations.c.name.label("organization_name"),
        # A draft's tax follows the settings, read here to save a second trip to the database.
        company_settings.c.tax_rate.label("settings_rate"),
    )
    .select_from(
        quotes.join(deals, quotes.c.deal_id == deals.c.id)
        .outerjoin(organizations, deals.c.organization_id == organizations.c.id)
        .join(company_settings, company_settings.c.id == 1)
    )
    .order_by(quotes.c.id.desc())
)


def _document(conn: Connection, quote_id: int) -> Document:
    document = read(conn, quote_id)
    if document is None:
        raise HTTPException(404, "Quote not found")
    return document


def _row(row: Row) -> schemas.QuoteRow:
    """A draft's tax follows the settings, and any other quote's is its own (QT13)."""
    tax_cents = tax.tax_on(row.subtotal_cents, tax_rate_of(row, row.settings_rate))
    organization = None
    if row.organization_id is not None:
        organization = schemas.Link(id=row.organization_id, name=row.organization_name)
    return schemas.QuoteRow(
        id=row.id,
        number=row.number,
        status=row.status,
        deal=schemas.Link(id=row.deal_id, name=row.deal_name),
        organization=organization,
        quote_date=row.quote_date,
        valid_until=row.valid_until,
        subtotal_cents=row.subtotal_cents,
        tax_cents=tax_cents,
        total_cents=row.subtotal_cents + tax_cents,
    )


def _quote(conn: Connection, quote_id: int) -> Row:
    quote = conn.execute(select(quotes).where(quotes.c.id == quote_id)).one_or_none()
    if quote is None:
        raise HTTPException(404, "Quote not found")
    return quote


def _draft(conn: Connection, quote_id: int) -> Row:
    """The quote, if it's still a draft. Only a draft can be changed (QT17)."""
    quote = _quote(conn, quote_id)
    if quote.status != "draft":
        raise HTTPException(
            409, f"{quote.number} has been {quote.status}, so it can't be changed. Copy it to make a new draft."
        )
    return quote


def _sent(conn: Connection, quote_id: int) -> Row:
    """The quote, if it's sent, which is the only status a quote is accepted or declined from (QT2).
    Expired is only how a sent quote shows, so an expired one still can be (QT3)."""
    quote = _quote(conn, quote_id)
    if quote.status == "draft":
        raise HTTPException(409, f"{quote.number} is still a draft. Mark it as sent first.")
    if quote.status != "sent":
        raise HTTPException(409, f"{quote.number} has already been {quote.status}.")
    return quote


def _fixed_by_sending(conn: Connection, quote: Row, today: date) -> dict[str, Any]:
    """What sending writes onto the quote, once QT16's conditions are met, checked in its order."""
    deal = conn.execute(select(deals.c.stage, deals.c.organization_id).where(deals.c.id == quote.deal_id)).one()
    if deal.stage not in rules.OPEN_STAGES:
        raise HTTPException(409, CLOSED_TO_SENDING)
    if deal.organization_id is None:
        raise HTTPException(409, NO_ORGANIZATION)
    if not _lines_of(conn, quote.id):
        raise HTTPException(409, NO_LINES)
    if quote.valid_until < today:
        raise api.FieldError({"valid_until": schemas.BEFORE_TODAY})
    fixed = as_things_are_now(conn, quote.deal_id)
    if not fixed["company_name"]:
        raise HTTPException(409, NO_COMPANY_NAME)
    return fixed


def _open_deal(conn: Connection, deal_id: int) -> None:
    """A quote is added or copied only while its deal is open (QT6)."""
    stage = conn.scalar(select(deals.c.stage).where(deals.c.id == deal_id))
    if stage is None:
        raise api.FieldError({"deal_id": schemas.DEAL_MESSAGE})
    if stage not in rules.OPEN_STAGES:
        raise HTTPException(409, CLOSED_TO_NEW_QUOTES)


def _removed_meanwhile(conn: Connection, sent: Sequence[schemas.LineIn], current: Mapping[int, Row]) -> set[int]:
    """The ids, among those sent, of lines that are on no quote any more.

    A form filled before a teammate removed a line still sends it, by its id, with its
    product beside it. An id that names another quote's line isn't one of these (QT15).
    """
    missing = {
        line.id for line in sent if line.id is not None and line.id not in current and line.product_id is not None
    }
    if not missing:
        return set()
    elsewhere = conn.scalars(select(quote_lines.c.id).where(quote_lines.c.id.in_(missing)))
    return missing - set(elsewhere)


def _lines_to_save(
    conn: Connection,
    sent: Sequence[schemas.LineIn],
    current: Mapping[int, Row],
    put_back: Collection[int] = (),
) -> list[dict[str, Any]]:
    """Each line as it will be saved, in the order sent, placed from 1.

    A line already on the quote keeps its product and name. A new one has to name an
    active product, and takes its name from the price list, never from the request (QT7, QT9).
    So does a line in put_back, which a teammate removed after the form was filled: it's
    saved as a new line, so that the last save wins (QT15).
    """
    known = set(current) | set(put_back)
    new_products = {
        line.product_id for line in sent if line.product_id is not None and (line.id is None or line.id in put_back)
    }
    listed = {
        product.id: product
        for product in conn.execute(
            select(products.c.id, products.c.name, products.c.active).where(products.c.id.in_(new_products))
        )
    }
    rows: list[dict[str, Any]] = []
    fields: dict[str, str] = {}
    seen: set[int] = set()
    for place, line in enumerate(sent):
        typed = {"position": place + 1, **{name: getattr(line, name) for name in TYPED}}
        if line.id is not None:
            if line.id in seen or line.id not in known:
                fields[f"lines.{place}.id"] = schemas.NOT_THIS_QUOTES_LINE
                continue
            seen.add(line.id)
        existing = current.get(line.id) if line.id is not None else None
        if existing is not None:
            rows.append({"id": existing.id, "product_id": existing.product_id, "name": existing.name, **typed})
            continue
        product = listed.get(line.product_id) if line.product_id is not None else None
        if product is None:
            fields[f"lines.{place}.product_id"] = schemas.PRODUCT_MESSAGE
        elif not product.active:
            fields[f"lines.{place}.product_id"] = schemas.ARCHIVED_PRODUCT
        else:
            rows.append({"id": None, "product_id": product.id, "name": product.name, **typed})
    if fields:
        raise api.FieldError(fields)
    return rows


def _subtotal(lines: Sequence[tax.Line]) -> int:
    """The lines' amounts added up, refused past $1 trillion before anything is written (QT10)."""
    subtotal = tax.totals(lines, 0).subtotal_cents
    if subtotal > tax.MAX_SUBTOTAL_CENTS:
        raise api.FieldError({"lines": tax.SUBTOTAL_MESSAGE})
    return subtotal


def _write_lines(conn: Connection, quote_id: int, rows: Sequence[Mapping[str, Any]], now: datetime) -> None:
    """Adds these lines to the quote, each at its place."""
    if not rows:
        return
    conn.execute(
        insert(quote_lines),
        [
            {
                "quote_id": quote_id,
                "position": row["position"],
                "product_id": row["product_id"],
                "name": row["name"],
                **{name: row[name] for name in TYPED},
                "created_at": now,
                "updated_at": now,
            }
            for row in rows
        ],
    )


def _lines_of(conn: Connection, quote_id: int) -> list[Row]:
    return list(
        conn.execute(select(quote_lines).where(quote_lines.c.quote_id == quote_id).order_by(quote_lines.c.position))
    )


def _differs(row: Mapping[str, Any], saved: Row) -> bool:
    return any(row[name] != getattr(saved, name) for name in ("position", *TYPED))


def _save_lines(conn: Connection, quote_id: int, sent: Sequence[schemas.LineIn], now: datetime) -> int | None:
    """Makes the quote's lines these, whole and in order, and returns the new subtotal.

    A line left out is removed. None means the lines are already as sent, so nothing was
    written, and the save isn't a change (U10).
    """
    current = {line.id: line for line in _lines_of(conn, quote_id)}
    rows = _lines_to_save(conn, sent, current, _removed_meanwhile(conn, sent, current))
    subtotal = _subtotal(sent)
    kept = [row for row in rows if row["id"] is not None]
    altered = [row for row in kept if _differs(row, current[row["id"]])]
    if len(rows) == len(kept) == len(current) and not altered:
        return None

    removed = set(current) - {row["id"] for row in kept}
    if removed:
        conn.execute(delete(quote_lines).where(quote_lines.c.id.in_(removed)))
    if altered:
        conn.execute(
            update(quote_lines)
            .where(quote_lines.c.id == bindparam("line_id"))
            .values(
                position=bindparam("new_position"),
                description=bindparam("new_description"),
                quantity=bindparam("new_quantity"),
                unit_price_cents=bindparam("new_unit_price_cents"),
                updated_at=now,
            ),
            [{"line_id": row["id"], **{f"new_{name}": row[name] for name in ("position", *TYPED)}} for row in altered],
        )
    _write_lines(conn, quote_id, [row for row in rows if row["id"] is None], now)
    return subtotal


def _add_draft(
    conn: Connection,
    deal_id: int,
    valid_until: date,
    rows: Sequence[Mapping[str, Any]],
    subtotal_cents: int,
    *,
    user: str,
    today: date,
    now: datetime,
) -> int:
    """A new draft with the next number, taken here so a save that fails gives it back (B15)."""
    quote_id = conn.execute(
        insert(quotes)
        .values(
            number=documents.take_number(conn, "quote"),
            deal_id=deal_id,
            status="draft",
            quote_date=today,
            valid_until=valid_until,
            subtotal_cents=subtotal_cents,
            **who.added(user, now),
        )
        .returning(quotes.c.id)
    ).scalar_one()
    _write_lines(conn, quote_id, rows, now)
    return quote_id


@router.get("")
def list_quotes(deal_id: OnlyThisDeal = None, organization_id: OnlyThisOrganization = None) -> list[schemas.QuoteRow]:
    """Every quote, newest first, or only one deal's, or those on one organization's deals (QT32, QT33)."""
    query = _rows
    if deal_id is not None:
        query = query.where(quotes.c.deal_id == deal_id)
    if organization_id is not None:
        query = query.where(deals.c.organization_id == organization_id)
    with db.reading() as conn:
        rows = conn.execute(query).all()
    return [_row(row) for row in rows]


@router.get("/new")
def new_quote(deal_id: DealId, today: api.Today) -> Document:
    """What a new draft on the deal starts with. Nothing is saved, and no number taken (QT5)."""
    with db.reading() as conn:
        document = for_new(conn, deal_id, today)
    if document is None:
        raise HTTPException(404, "Deal not found")
    return document


@router.post("", status_code=201)
def add_quote(body: schemas.QuoteCreate, user: CurrentUser, today: api.Today, now: api.Now) -> Document:
    fields = body.model_dump(exclude_unset=True)
    valid_until = fields.get("valid_until", today + timedelta(days=VALID_FOR_DAYS))
    if valid_until < today:
        raise api.FieldError({"valid_until": schemas.BEFORE_THE_QUOTES_DATE})
    sent = schemas.checked_lines(body.lines)
    with db.writing() as conn:
        _open_deal(conn, body.deal_id)
        rows = _lines_to_save(conn, sent, {})
        quote_id = _add_draft(conn, body.deal_id, valid_until, rows, _subtotal(sent), user=user, today=today, now=now)
        return _document(conn, quote_id)


@router.get("/{quote_id}")
def get_quote(quote_id: api.PathId) -> Document:
    with db.reading() as conn:
        return _document(conn, quote_id)


@router.patch("/{quote_id}")
def save_quote(quote_id: api.PathId, body: schemas.QuoteUpdate, user: CurrentUser, now: api.Now) -> Document:
    """Changes a draft's valid-until date, its lines, or both. A save that alters nothing writes nothing (U10)."""
    fields = body.model_dump(exclude_unset=True)
    with db.writing() as conn:
        quote = _draft(conn, quote_id)
        altered: dict[str, Any] = {}
        if "valid_until" in fields:
            if fields["valid_until"] < quote.quote_date:
                raise api.FieldError({"valid_until": schemas.BEFORE_THE_QUOTES_DATE})
            altered = who.alterations({"valid_until": fields["valid_until"]}, quote)
        if "lines" in fields:
            subtotal = _save_lines(conn, quote_id, schemas.checked_lines(fields["lines"]), now)
            if subtotal is not None:
                altered["subtotal_cents"] = subtotal
        if altered:
            conn.execute(update(quotes).where(quotes.c.id == quote_id).values(**altered, **who.changed(user, now)))
        return _document(conn, quote_id)


@router.post("/{quote_id}/send")
def send_quote(quote_id: api.PathId, user: CurrentUser, today: api.Today, now: api.Now) -> Document:
    """Marks a draft as sent, fixing the company's details, the tax and Prepared for on it (QT16)."""
    with db.writing() as conn:
        quote = _quote(conn, quote_id)
        if quote.status != "draft":
            raise HTTPException(409, f"{quote.number} has already been sent.")
        fixed = _fixed_by_sending(conn, quote, today)
        conn.execute(
            update(quotes)
            .where(quotes.c.id == quote_id)
            .values(status="sent", sent_on=today, **fixed, **who.changed(user, now))
        )
        return _document(conn, quote_id)


@router.post("/{quote_id}/accept")
def accept_quote(quote_id: api.PathId, user: CurrentUser, today: api.Today, now: api.Now) -> schemas.AcceptResult:
    """Accepts a sent quote and wins its deal at the quote's value, all in one save (QT18)."""
    with db.writing() as conn:
        quote = _sent(conn, quote_id)
        deal = conn.execute(select(deals.c.name, deals.c.stage).where(deals.c.id == quote.deal_id)).one()
        # In this order, so the refusal names the accepted quote when there is one (QT19).
        accepted = accepted_number(conn, quote.deal_id)
        if accepted is not None:
            raise HTTPException(409, f"This deal already has an accepted quote, {accepted}.")
        if deal.stage not in rules.OPEN_STAGES:
            raise HTTPException(409, CLOSED_TO_ACCEPTING)

        conn.execute(
            update(quotes)
            .where(quotes.c.id == quote_id)
            .values(status="accepted", decided_on=today, **who.changed(user, now))
        )
        # Whole dollars, with halves rounding up, as tax and expected revenue round.
        value = (quote.subtotal_cents + 50) // 100
        won = rules.change_stage(conn, quote.deal_id, "won", today=today, now=now, user_id=user, value=value)
        return schemas.AcceptResult(
            quote=_document(conn, quote_id),
            changes=schemas.AcceptChanges(
                deal_name=deal.name, deal_value=value, close_date=won.close_date, new_customer=won.new_customer
            ),
        )


@router.post("/{quote_id}/decline")
def decline_quote(quote_id: api.PathId, user: CurrentUser, today: api.Today, now: api.Now) -> Document:
    """Declines a sent quote. Nothing on the deal changes, whatever its stage (QT20)."""
    with db.writing() as conn:
        _sent(conn, quote_id)
        conn.execute(
            update(quotes)
            .where(quotes.c.id == quote_id)
            .values(status="declined", decided_on=today, **who.changed(user, now))
        )
        return _document(conn, quote_id)


@router.post("/{quote_id}/copy", status_code=201)
def copy_quote(quote_id: api.PathId, user: CurrentUser, today: api.Today, now: api.Now) -> Document:
    """A new draft on the same deal, with the original's lines as they are, archived products' included (QT21)."""
    with db.writing() as conn:
        original = _quote(conn, quote_id)
        _open_deal(conn, original.deal_id)
        lines = [line._mapping for line in _lines_of(conn, quote_id)]
        valid_until = today + timedelta(days=VALID_FOR_DAYS)
        copy_id = _add_draft(
            conn, original.deal_id, valid_until, lines, original.subtotal_cents, user=user, today=today, now=now
        )
        return _document(conn, copy_id)


@router.get("/{quote_id}/pdf", response_class=Response)
def quote_pdf(quote_id: api.PathId) -> Response:
    """The quote as a PDF, made at this moment from the quote as saved, and named after its number (QT26)."""
    with db.reading() as conn:
        document = _document(conn, quote_id)
    # Only a draft can lack one: sending needs it, and fixes it on the quote (QT16).
    if not document.company.name:
        raise HTTPException(409, NO_COMPANY_NAME)
    return Response(
        pdf.render(document),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{document.number}.pdf"'},
    )
