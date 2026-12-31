"""What the characterization tests share: quotes and invoices made and read only through the API,
and their PDFs read back from the bytes a customer gets.

Nothing here imports the quotes' or the invoices' own code, so that code can be moved, renamed
or merged and these tests still run as they are. If one fails, what someone sees has changed.
"""

import base64
import io
from dataclasses import dataclass
from typing import Any

from conftest import Make
from fastapi.testclient import TestClient
from PIL import Image
from pypdf import PageObject, PdfReader

QUOTES, INVOICES, SETTINGS = "/api/quotes", "/api/invoices", "/api/settings"
BILL_TO = "Harbor & Pine\nSam Carter"
COMPANY = {
    "company_name": "Plainsong Systems",
    "address": "48 Orchard Row, Suite 210\nBrooklyn, NY 11201",
    "email": "accounts@plainsong.example",
    "phone": "(718) 555-0142",
    "tax_label": "Sales tax",
    "tax_rate": "8.875",
    "payment_terms_days": 30,
}

Priced = tuple[int, int]
"""A line's quantity and its unit price in cents."""


@dataclass(frozen=True)
class Item:
    """A line with words of its own. A quote has the product's name with a description under it,
    where an invoice has only a description, so an invoice's line says the name."""

    name: str
    description: str | None
    quantity: int
    unit_price_cents: int


def ok(reply, status: int = 200) -> Any:
    assert reply.status_code == status, reply.text
    return reply.json()


def refusal(reply) -> tuple[int, Any]:
    """A refusal's status with the messages beside its fields, or its one message."""
    said = reply.json()
    return reply.status_code, said.get("fields", said["detail"])


class Desk:
    """An open deal to quote on and a won one to invoice, for the same customer."""

    def __init__(self, api: TestClient, make: Make):
        self.api, self.make = api, make
        self.settings(**COMPANY)
        organization = make.organization("Harbor & Pine")
        who: dict[str, Any] = {"organization_id": organization, "main_contact_id": make.contact("Sam Carter")}
        self.open_deal = make.deal("Renewal and upgrade", stage="proposal", **who)
        self.won_deal = make.deal("Annual support", stage="won", **who)
        self.products: dict[str, int] = {}

    def settings(self, **values: Any) -> None:
        ok(self.api.patch(SETTINGS, json=values))

    def product(self, name: str) -> int:
        if name not in self.products:
            self.products[name] = self.make.product(name)
        return self.products[name]

    def act(self, address: str, status: int = 200) -> dict:
        """A step that sends nothing, such as Issue, which still has to say it's JSON."""
        return ok(self.api.post(address, headers={"content-type": "application/json"}), status)

    # Quotes

    def try_quote(self, lines: list[dict]):
        return self.api.post(QUOTES, json={"deal_id": self.open_deal, "lines": lines})

    def quote(self, *priced: Priced) -> dict:
        return ok(self.try_quote(self.priced(priced)), 201)

    def quote_of(self, *items: Item) -> dict:
        lines = [
            {
                "product_id": self.product(item.name),
                "description": item.description,
                "quantity": item.quantity,
                "unit_price_cents": item.unit_price_cents,
            }
            for item in items
        ]
        return ok(self.try_quote(lines), 201)

    def send(self, quote: dict) -> dict:
        return self.act(f"{QUOTES}/{quote['id']}/send")

    # Invoices

    def try_invoice(self, lines: list[dict], bill_to: str = BILL_TO):
        return self.api.post(INVOICES, json={"deal_id": self.won_deal, "bill_to": bill_to, "lines": lines})

    def invoice(self, *priced: Priced) -> dict:
        return ok(self.try_invoice(self.priced(priced)), 201)

    def invoice_of(self, *items: Item, bill_to: str = BILL_TO) -> dict:
        lines = [
            {
                "product_id": self.product("Anything"),
                "description": item.name,
                "quantity": item.quantity,
                "unit_price_cents": item.unit_price_cents,
            }
            for item in items
        ]
        return ok(self.try_invoice(lines, bill_to), 201)

    def issue(self, invoice: dict) -> dict:
        return self.act(f"{INVOICES}/{invoice['id']}/issue")

    def pay(self, invoice: dict, cents: int) -> dict:
        payment = {"paid_on": "2026-10-31", "amount_cents": cents, "method": "card"}
        return ok(self.api.post(f"{INVOICES}/{invoice['id']}/payments", json=payment), 201)

    # Both

    def priced(self, priced: tuple[Priced, ...] | list[Priced]) -> list[dict]:
        """Lines for a test about their figures, all of one product."""
        return [
            {
                "product_id": self.product("Anything"),
                "description": "Anything",
                "quantity": quantity,
                "unit_price_cents": cents,
            }
            for quantity, cents in priced
        ]

    def read(self, address: str, document: dict) -> dict:
        return ok(self.api.get(f"{address}/{document['id']}"))

    def listed(self, address: str, document: dict) -> dict:
        [row] = [row for row in ok(self.api.get(address)) if row["id"] == document["id"]]
        return row

    def pdf(self, address: str, document: dict) -> "Pdf":
        reply = self.api.get(f"{address}/{document['id']}/pdf")
        assert reply.status_code == 200, reply.text
        return Pdf(reply.content, dict(reply.headers))


def logo() -> dict:
    """A small picture, as the Company settings page sends one."""
    file = io.BytesIO()
    Image.new("RGB", (120, 40), "#3B4CCA").save(file, format="PNG")
    return {"data": base64.b64encode(file.getvalue()).decode()}


# What a PDF shows


@dataclass(frozen=True)
class Mark:
    """One thing drawn on a page: a piece of text or a shape. Its places are in points from the
    page's top left. A text's are its start and its baseline, and a shape's its left, top, width and height."""

    kind: str
    places: tuple[float, ...]
    looks: str
    """The color, and for text the font and its size too."""
    text: str = ""

    def __str__(self) -> str:
        """As the lists of what a PDF shows write it."""
        places = " ".join(f"{place:.1f}" for place in self.places)
        return f"{self.kind} {places} {self.looks}" + (f" | {self.text}" if self.text else "")


def _hex(parts: list[Any]) -> str:
    return "#" + "".join(f"{round(float(part) * 255):02x}" for part in parts)


def _font(font: Any) -> str:
    """InstrumentSansSemiBold, whichever library embedded it."""
    return str(font["/BaseFont"]).split("+")[-1].lstrip("/").replace("-", "").removesuffix("Regular")


class _Reader:
    """Follows a page's drawing in order. pypdf hands over a text after the drawing that follows
    it, so each text keeps its place in the order from when it was drawn."""

    def __init__(self, page: PageObject):
        self.height = float(page.mediabox.height)
        self.fill = self.stroke = "#000000"
        self.saved: list[tuple[str, str]] = []
        self.path: list[tuple[float, float]] = []
        self.marks: list[Mark | str] = []
        """In the order drawn. A text is only its color until its words arrive."""
        self.texts: list[Mark] = []
        page.extract_text(visitor_operand_before=self.operand, visitor_text=self.text)

    def at(self, x: float, y: float, matrix: list[float]) -> tuple[float, float]:
        a, b, c, d, e, f = matrix
        return a * x + c * y + e, self.height - (b * x + d * y + f)

    def operand(self, operator: bytes, operands: list[Any], matrix: list[float], _text_matrix: Any) -> None:
        match operator:
            case b"q":
                self.saved.append((self.fill, self.stroke))
            case b"Q":
                self.fill, self.stroke = self.saved.pop()
            case b"rg":
                self.fill = _hex(operands)
            case b"RG":
                self.stroke = _hex(operands)
            case b"g":
                self.fill = _hex(operands * 3)
            case b"G":
                self.stroke = _hex(operands * 3)
            case b"re":
                x, y, width, height = map(float, operands)
                self.path += [self.at(x, y, matrix), self.at(x + width, y + height, matrix)]
            case b"m" | b"l" | b"c":
                numbers = [float(number) for number in operands]
                self.path += [self.at(x, y, matrix) for x, y in zip(numbers[::2], numbers[1::2], strict=True)]
            case b"f" | b"f*":
                self.shape("fill", self.fill)
            case b"S":
                self.shape("line", self.stroke)
            case b"n":
                self.path = []
            case b"Do":
                self.path = [self.at(0, 0, matrix), self.at(1, 1, matrix)]
                self.shape("picture", "")
            case b"Tj":
                self.marks.append(self.fill)

    def shape(self, kind: str, color: str) -> None:
        across, down = zip(*self.path, strict=True)
        places = (min(across), min(down), max(across) - min(across), max(down) - min(down))
        self.marks.append(Mark(kind, places, color))
        self.path = []

    def text(self, text: str, matrix: list[float], text_matrix: list[float], font: Any, size: float) -> None:
        if text.strip():
            places = self.at(text_matrix[4], text_matrix[5], matrix)
            self.texts.append(Mark("text", places, f"{_font(font)} {size:g}", text.strip()))

    def in_order(self) -> list[Mark]:
        texts = iter(self.texts)
        drawn: list[Mark] = []
        for mark in self.marks:
            if isinstance(mark, str):
                said = next(texts)
                mark = Mark(said.kind, said.places, f"{said.looks} {mark}", said.text)
            drawn.append(mark)
        assert next(texts, None) is None, "a text was read that wasn't seen drawn"
        return drawn


class Pdf:
    """A PDF as downloaded."""

    def __init__(self, data: bytes, headers: dict[str, str]):
        self.headers = headers
        reader = PdfReader(io.BytesIO(data))
        assert reader.metadata is not None
        self.title, self.creator = reader.metadata.title, reader.metadata.creator
        self.sizes = {(float(page.mediabox.width), float(page.mediabox.height)) for page in reader.pages}
        self.pages = [_Reader(page).in_order() for page in reader.pages]

    def words(self) -> list[list[str]]:
        """Each page's texts, in the order they're drawn."""
        return [[mark.text for mark in page if mark.kind == "text"] for page in self.pages]

    def said(self) -> list[str]:
        """The texts of a PDF of one page."""
        [page] = self.words()
        return page

    def pictures(self) -> int:
        return sum(mark.kind == "picture" for page in self.pages for mark in page)
