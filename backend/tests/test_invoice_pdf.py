"""The PDF and the previews (IN20, IN23, IN33): the PDF draws exactly what the layout says, and
the preview routes send those same pages for the browser to draw."""

import io
import json
import re
from dataclasses import asdict, fields, replace
from datetime import date
from typing import Any

import pytest
from accountable import db
from accountable.company import fonts, layout, pdf
from accountable.company.layout import Fill, LogoBox, Mark, Page, Rule, Text
from accountable.company.logo import Logo
from accountable.invoices import paper
from invoice_helpers import (
    BILL_TO,
    COMPANY,
    INVOICES,
    SUBTOTAL,
    TAX,
    TOTAL,
    Billing,
    add_draft,
    count,
    error_fields,
    everything,
    ok,
    pay,
    quick,
    refused,
    set_settings,
)
from PIL import Image
from test_invoice_layout import AWKWARD, DESIGNS, INVOICE, look

KINDS = {"text": Text, "fill": Fill, "rule": Rule, "logo": LogoBox, "mark": Mark}
SHARED = json.loads((db.ROOT / "shared" / "paper-cases.json").read_text(encoding="utf-8"))


def picture(kind: str, mode: str = "RGB", size: tuple[int, int] = (120, 40)) -> Logo:
    file = io.BytesIO()
    Image.new(mode, size, "#3B4CCA").save(file, format=kind)
    return Logo(data=file.getvalue(), type=f"image/{kind.lower()}")


PNG = picture("PNG", "RGBA")


def shared_pages() -> list[Page]:
    """The pages in shared/paper-cases.json, which the frontend's Paper draws in its own test."""
    return [
        Page(page["width"], page["height"], tuple(KINDS[item["kind"]](**item) for item in page["items"]))
        for page in SHARED["pages"]
    ]


# The shape both drawers are held to


def test_the_shared_pages_hold_an_item_of_each_kind_with_every_place_the_layout_gives_one():
    [page] = SHARED["pages"]
    assert {item["kind"] for item in page["items"]} == set(KINDS)
    for item in page["items"]:
        assert set(item) == {field.name for field in fields(KINDS[item["kind"]])}, item["kind"]
    assert {item["anchor"] for item in page["items"] if item["kind"] == "text"} == {"start", "end"}


@pytest.mark.parametrize("design", DESIGNS)
def test_a_real_layout_has_only_those_kinds_of_item(design):
    pages = paper.lay_out(replace(INVOICE, shown="overdue"), look(design))
    assert {type(item) for page in pages for item in page.items} <= set(KINDS.values())
    kinds = {item.kind for page in pages for item in page.items}
    assert kinds == set(KINDS) - ({"rule"} if design == "minimal" else set())


# Drawn through a stand-in for the library's canvas


def hex_of(color: Any) -> str:
    return "#" + color.hexval()[2:].upper()


class StandIn:
    """Notes what's drawn on it, back in the layout's own terms: places from the top left, colors as text."""

    def __init__(self):
        self.pages: list[list[Any]] = []
        self.size = (0.0, 0.0)
        self.state: dict[str, Any] = {"fill": None, "stroke": None, "line": None, "font": None}
        self.saved: list[dict] = []
        self.turned: dict[str, Any] | None = None
        self.items: list[Any] = []
        self.finished = False

    def setPageSize(self, size):
        self.size = size

    def top(self, y: float) -> float:
        return self.size[1] - y

    def setFillColor(self, color):
        self.state["fill"] = hex_of(color)

    def setStrokeColor(self, color):
        self.state["stroke"] = hex_of(color)

    def setLineWidth(self, width):
        self.state["line"] = width

    def setFont(self, name, size):
        self.state["font"] = (name, size)

    def saveState(self):
        self.saved.append(dict(self.state))

    def restoreState(self):
        self.state = self.saved.pop()
        self.turned = None

    def translate(self, x, y):
        self.turned = {"x": x, "y": self.top(y), "degrees": 0, "outline": None}

    def rotate(self, degrees):
        assert self.turned is not None, "turned without being moved first"
        self.turned["degrees"] = -degrees

    def _text(self, x, y, text, anchor, spacing=0):
        font, size = self.state["font"]
        if self.turned:
            outline = self.turned["outline"]
            wide = fonts.width(text, font, size) + spacing * (len(text) - 1)
            assert x == pytest.approx(-wide / 2), "the mark's word isn't centered"
            assert -size / 2 < y < 0, "the mark's word isn't level with its outline"
            assert self.state["fill"] == outline["color"]
            turned = {name: self.turned[name] for name in ("x", "y", "degrees")}
            self.items.append(Mark(text=text, font=font, size=size, spacing=spacing, **turned, **outline))
        else:
            self.items.append(Text(x, self.top(y), text, font, size, self.state["fill"], anchor))

    def drawString(self, x, y, text, charSpace=0):
        self._text(x, y, text, "start", charSpace)

    def drawRightString(self, x, y, text):
        self._text(x, y, text, "end")

    def rect(self, x, y, width, height, stroke, fill):
        assert (stroke, fill) == (0, 1)
        self.items.append(Fill(x, self.top(y) - height, width, height, self.state["fill"], 0))

    def roundRect(self, x, y, width, height, radius, stroke, fill):
        if self.turned:
            assert (stroke, fill) == (1, 0)
            assert (x, y) == (-width / 2, -height / 2), "the mark's outline isn't about its center"
            self.turned["outline"] = {
                "width": width,
                "height": height,
                "radius": radius,
                "stroke": self.state["line"],
                "color": self.state["stroke"],
            }
        else:
            assert (stroke, fill) == (0, 1)
            self.items.append(Fill(x, self.top(y) - height, width, height, self.state["fill"], radius))

    def line(self, x1, y1, x2, y2):
        self.items.append(Rule(x1, self.top(y1), x2, self.top(y2), self.state["line"], self.state["stroke"]))

    def drawImage(self, image, x, y, width, height, preserveAspectRatio, anchor, mask):
        assert preserveAspectRatio is True, "the logo would be stretched"
        assert mask == "auto"
        align = {"w": "left", "c": "center", "e": "right"}[anchor]
        self.items.append(LogoBox(x, self.top(y) - height, width, height, align))

    def showPage(self):
        assert not self.saved, "a page ended with something still turned"
        self.pages.append(self.items)
        self.items = []

    def save(self):
        self.finished = True


def drawn(pages: list[Page], logo: Logo | None = PNG) -> list[list[Any]]:
    canvas = StandIn()
    pdf.draw_on(canvas, pages, logo)
    assert canvas.items == []  # Nothing is left over after the last page.
    return canvas.pages


def same(drawn_pages: list[list[Any]], pages: list[Page]) -> None:
    """Every item drawn once, in order, where the layout put it, and nothing else."""
    assert len(drawn_pages) == len(pages)
    for was_drawn, page in zip(drawn_pages, pages, strict=True):
        assert [item.kind for item in was_drawn] == [item.kind for item in page.items]
        for one, item in zip(was_drawn, page.items, strict=True):
            assert asdict(one) == pytest.approx(asdict(item)), item


def test_the_shared_pages_are_drawn_exactly_as_they_say():
    same(drawn(shared_pages()), shared_pages())


@pytest.mark.parametrize("design", DESIGNS)
@pytest.mark.parametrize("shown", ["issued", "overdue", "paid", "void"])
def test_every_item_of_a_layout_is_drawn_once_at_its_place_and_nothing_else_is(design, shown):
    pages = paper.lay_out(replace(INVOICE, shown=shown, paid_cents=80000), look(design))
    same(drawn(pages), pages)


@pytest.mark.parametrize("design", DESIGNS)
def test_a_hundred_lines_are_drawn_on_as_many_pages_as_the_layout_has(design):
    pages = paper.lay_out(AWKWARD["a hundred lines"], look(design))
    same(drawn(pages), pages)


def test_a_layout_with_a_logos_box_and_no_logo_draws_everything_else():
    pages = paper.lay_out(INVOICE, look("classic", has_logo=True))
    [without] = drawn(pages, logo=None)
    assert [item.kind for item in without] == [item.kind for item in pages[0].items if item.kind != "logo"]


# The real PDF


def pages_in(data: bytes) -> int:
    return len(re.findall(rb"/Type\s*/Page\b", data))


def fonts_in(data: bytes) -> set[str]:
    """The fonts the file carries, each named after its family with a few letters before it."""
    return {name.decode().split("+")[-1] for name in re.findall(rb"/BaseFont\s*/([A-Za-z0-9+\-]+)", data)}


def test_the_pdf_is_a_pdf_with_the_layouts_pages_and_carries_all_three_families_in_classic():
    pages = paper.lay_out(AWKWARD["a hundred lines"], look("classic"))
    data = pdf.pdf(pages, PNG, "Invoice INV-0042")
    assert data.startswith(b"%PDF-")
    assert data.rstrip().endswith(b"%%EOF")
    assert pages_in(data) == len(pages) >= 3
    assert fonts_in(data) == {
        "InstrumentSans-Regular",
        "InstrumentSans-SemiBold",
        "InstrumentSerif-Regular",
        "JetBrainsMono-Regular",
        "JetBrainsMono-Medium",
    }


@pytest.mark.parametrize("design", ["modern", "minimal"])
def test_the_other_designs_carry_the_fonts_they_use_and_no_font_from_outside(design):
    data = pdf.pdf(paper.lay_out(INVOICE, look(design)), PNG, "Invoice INV-0042")
    assert pages_in(data) == 1
    assert fonts_in(data) == {
        "InstrumentSans-Regular",
        "InstrumentSans-SemiBold",
        "JetBrainsMono-Regular",
        "JetBrainsMono-Medium",
    }


@pytest.mark.parametrize(
    "logo",
    [picture("PNG", "RGBA"), picture("PNG", "P"), picture("PNG", "L"), picture("JPEG"), picture("JPEG", "CMYK"), None],
    ids=["a see-through PNG", "a PNG of few colors", "a grey PNG", "a JPEG", "a JPEG for print", "no logo"],
)
def test_a_pdf_is_made_with_any_logo_the_settings_take(logo):
    pages = paper.lay_out(INVOICE, look("modern", has_logo=logo is not None))
    data = pdf.pdf(pages, logo, "Invoice INV-0042")
    assert data.startswith(b"%PDF-")
    assert (b"/Subtype /Image" in data) is (logo is not None)


@pytest.mark.parametrize("design", DESIGNS)
@pytest.mark.parametrize("case", ["a character the fonts lack", "long words everywhere", "the largest amounts"])
def test_awkward_text_still_gives_a_pdf(design, case):
    data = pdf.pdf(paper.lay_out(AWKWARD[case], look(design)), PNG, "Invoice INV-0042")
    assert data.startswith(b"%PDF-")
    assert pages_in(data) >= 1


def test_markup_typed_into_an_invoice_reaches_the_pdf_through_calls_that_take_plain_text():
    typed = replace(
        INVOICE, bill_to="<b>Harbor</b> & Pine", lines=(layout.PaperLine("<font size=40>Setup</font>", 1, 100),)
    )
    pages = paper.lay_out(typed, look("classic"))
    words = [item.text for page in drawn(pages) for item in page if item.kind == "text"]
    assert {"<b>Harbor</b> & Pine", "<font size=40>Setup</font>"} <= set(words)
    assert pdf.pdf(pages, None, "<b>Invoice</b>").startswith(b"%PDF-")


# The routes


@pytest.fixture
def billing(api, make) -> Billing:
    set_settings(**COMPANY, design="modern", accent_color="#3B4CCA")
    return Billing(make)


def words_of(paper: dict) -> list[str]:
    return [item["text"] for page in paper["pages"] for item in page["items"] if item["kind"] == "text"]


def kinds_of(paper: dict) -> set[str]:
    return {item["kind"] for page in paper["pages"] for item in page["items"]}


def colors_of(paper: dict) -> set[str]:
    return {item["color"] for page in paper["pages"] for item in page["items"] if "color" in item}


def test_an_invoices_preview_is_its_paper_as_pages_of_items(api, billing):
    invoice = quick(billing)
    paper = ok(api.get(f"{INVOICES}/{invoice}/preview"))

    assert set(paper) == {"pages"}
    [page] = paper["pages"]
    assert (page["width"], page["height"]) == (612, 792)
    said = words_of(paper)
    for text in (
        "INV-0001",
        "Oct 31, 2026",
        "Nov 30, 2026",
        "Plainsong Systems",
        "Harbor & Pine",
        "Sales tax (8.875%)",
    ):
        assert text in said, text
    assert said.count("$5,126.38") == 2
    for item in page["items"]:
        assert set(item) == {field.name for field in fields(KINDS[item["kind"]])}


def test_the_preview_is_in_the_look_the_settings_have_now(api, billing):
    invoice = quick(billing)
    address = f"{INVOICES}/{invoice}/preview"
    assert "#3B4CCA" in colors_of(ok(api.get(address)))
    assert "logo" not in kinds_of(ok(api.get(address)))

    set_settings(design="minimal", accent_color="#073B4C", logo=PNG.data, logo_type=PNG.type, logo_fingerprint="any")
    restyled = ok(api.get(address))
    assert "#3B4CCA" not in colors_of(restyled)
    assert kinds_of(restyled) == {"fill", "text", "logo"}
    assert "INV-0001" in words_of(restyled)


def test_a_new_look_restyles_an_issued_invoice_and_what_it_says_stays(api, billing):
    invoice = quick(billing)
    before = sorted(words_of(ok(api.get(f"{INVOICES}/{invoice}/preview"))))
    set_settings(design="classic", accent_color="#073B4C", company_name="Renamed Ltd", tax_rate=0, tax_label="VAT")
    assert sorted(words_of(ok(api.get(f"{INVOICES}/{invoice}/preview")))) == before


def test_a_saved_drafts_preview_is_how_it_would_read_if_issued_today(api, billing, local_app):
    draft = add_draft(api, billing)["id"]
    set_settings(payment_terms_days=14)
    local_app.dependency_overrides[db.local_today] = lambda: date(2026, 12, 20)

    said = words_of(ok(api.get(f"{INVOICES}/{draft}/preview")))

    assert said.count("Draft") == 2
    assert {"Dec 20, 2026", "Jan 3, 2027"} <= set(said)
    assert not [text for text in said if "INV-" in text]


def test_the_mark_is_worked_out_when_the_paper_is_drawn(api, billing, local_app):
    invoice = quick(billing)
    address = f"{INVOICES}/{invoice}/preview"

    def mark() -> list[str]:
        return [
            item["text"] for page in ok(api.get(address))["pages"] for item in page["items"] if item["kind"] == "mark"
        ]

    assert mark() == []
    local_app.dependency_overrides[db.local_today] = lambda: date(2026, 12, 1)
    assert mark() == ["OVERDUE"]
    ok(pay(api, invoice, TOTAL, paid_on="2026-11-30"), 201)
    assert mark() == ["PAID"]


def typed(billing: Billing, **changes) -> dict:
    return {"bill_to": BILL_TO, "lines": billing.three_lines(), **changes}


def test_a_drafts_preview_as_typed_has_its_sums_and_saves_nothing(api, billing):
    before = everything()

    paper = ok(api.post(f"{INVOICES}/preview", json=typed(billing, bill_to="Juniper Health\nHannah Okafor")))

    assert (paper["subtotal_cents"], paper["tax_cents"], paper["total_cents"]) == (SUBTOTAL, TAX, TOTAL)
    said = words_of(paper)
    assert {"Juniper Health", "Hannah Okafor", "Draft", "Standard license", "$4,708.50", "$417.88"} <= set(said)
    assert said.count("$5,126.38") == 2
    assert everything() == before
    assert count() == 0


def test_a_typed_draft_needs_no_products_to_be_previewed_and_ignores_sums_sent(api, billing):
    lines = [{"description": "Anything at all", "quantity": 2, "unit_price_cents": 1000, "amount_cents": 5}]
    paper = ok(api.post(f"{INVOICES}/preview", json={"bill_to": "Someone", "lines": lines, "total_cents": 1}))
    assert paper["subtotal_cents"] == 2000


def test_a_typed_draft_that_breaks_a_rule_gets_its_message_and_no_pages(api, billing):
    preview = f"{INVOICES}/preview"
    assert error_fields(api.post(preview, json=typed(billing, bill_to=""))) == {
        "bill_to": "Enter who the invoice is for"
    }
    assert error_fields(api.post(preview, json=typed(billing, lines=[]))) == {"lines": "Add at least one line"}
    lines = billing.three_lines()
    lines[2]["quantity"] = 0
    assert error_fields(api.post(preview, json=typed(billing, lines=lines))) == {
        "lines.2.quantity": "Enter a whole number from 1 to 1,000,000"
    }
    free = [{**line, "unit_price_cents": 0} for line in billing.three_lines()]
    assert error_fields(api.post(preview, json=typed(billing, lines=free))) == {
        "lines": "An invoice needs a total above $0.00"
    }


def test_the_sample_invoice_is_drawn_in_the_look_sent_with_the_saved_company_and_tax(api, billing):
    sample = f"{INVOICES}/sample-preview"
    before = everything()

    paper = ok(api.post(sample, json={"design": "classic", "accent_color": "#073B4C", "logo": True}))

    said = words_of(paper)
    assert {"Plainsong Systems", "INV-0000", "Sales tax (8.875%)", "Paid", "Balance due"} <= set(said)
    assert len([text for text in said if re.fullmatch(r"\$[\d,]+\.\d\d", text)]) >= 9
    assert [text for text in said if re.fullmatch(r"\$[\d,]+\.(?!00)\d\d", text)]  # One line is priced with cents.
    assert "#3B4CCA" not in colors_of(paper) and "#073B4C" in colors_of(paper)
    assert "logo" in kinds_of(paper)
    the_serif = [item for item in paper["pages"][0]["items"] if item.get("font") == "serif"]
    assert [item["text"] for item in the_serif] == ["Invoice"]
    assert everything() == before
    assert count() == 0


def test_the_sample_follows_each_choice_and_the_prefix_as_saved(api, billing):
    set_settings(invoice_prefix="BILL-")
    sample = f"{INVOICES}/sample-preview"
    modern = ok(api.post(sample, json={"design": "modern", "accent_color": "#3b4cca", "logo": False}))
    assert "BILL-0000" in words_of(modern)
    assert "#3B4CCA" in colors_of(modern)
    assert "logo" not in kinds_of(modern)
    minimal = ok(api.post(sample, json={"design": "minimal", "accent_color": "#3B4CCA"}))
    assert "rule" not in kinds_of(minimal)


def test_the_sample_shows_before_a_company_name_is_saved(api, billing):
    set_settings(company_name=None, address=None, email=None, phone=None)
    paper = ok(api.post(f"{INVOICES}/sample-preview", json={"design": "classic", "accent_color": "#073B4C"}))
    assert "INV-0000" in words_of(paper)


def test_a_look_the_settings_would_refuse_gets_the_settings_own_messages(api, billing):
    sample = f"{INVOICES}/sample-preview"
    light = api.post(sample, json={"design": "classic", "accent_color": "#06D6A0"})
    assert error_fields(light) == {"accent_color": "Choose a darker color. This one would be hard to read on white"}
    wrong = api.post(sample, json={"design": "fancy", "accent_color": "blue"})
    assert error_fields(wrong) == {"design": "Choose a design", "accent_color": "Enter a color such as #3B4CCA"}


def test_an_issued_invoices_pdf_is_a_file_named_by_its_number(api, billing):
    invoice = quick(billing)
    reply = api.get(f"{INVOICES}/{invoice}/pdf")
    assert reply.status_code == 200
    assert reply.headers["content-type"] == "application/pdf"
    assert reply.headers["content-disposition"] == 'attachment; filename="INV-0001.pdf"'
    assert reply.content.startswith(b"%PDF-")
    assert pages_in(reply.content) == 1


@pytest.mark.parametrize("status", ["paid", "void"])
def test_a_paid_and_a_void_invoice_have_pdfs_too(api, billing, status):
    reply = api.get(f"{INVOICES}/{quick(billing, status)}/pdf")
    assert (reply.status_code, reply.content[:5]) == (200, b"%PDF-")


def test_the_pdf_carries_the_saved_logo(api, billing):
    invoice = quick(billing)
    assert b"/Subtype /Image" not in api.get(f"{INVOICES}/{invoice}/pdf").content
    set_settings(logo=PNG.data, logo_type=PNG.type, logo_fingerprint="any")
    assert b"/Subtype /Image" in api.get(f"{INVOICES}/{invoice}/pdf").content


def test_a_draft_has_no_pdf(api, billing):
    draft = quick(billing, "draft")
    assert refused(api.get(f"{INVOICES}/{draft}/pdf")) == "Issue the invoice to download its PDF."


def test_a_missing_invoice_has_no_preview_and_no_pdf(api, billing):
    for address in ("preview", "pdf"):
        reply = api.get(f"{INVOICES}/999/{address}")
        assert (reply.status_code, reply.json()) == (404, {"detail": "Invoice not found"})


def test_the_pdf_draws_the_pages_the_preview_sends(api, billing, monkeypatch):
    invoice = quick(billing, "paid")
    drawn_pages: list = []
    monkeypatch.setattr(pdf, "pdf", lambda pages, logo, title: drawn_pages.extend(pages) or b"%PDF-stand-in")

    api.get(f"{INVOICES}/{invoice}/pdf")
    preview = ok(api.get(f"{INVOICES}/{invoice}/preview"))

    assert json.loads(json.dumps([asdict(page) for page in drawn_pages])) == preview["pages"]


def test_a_teammate_cant_slow_every_preview_and_pdf_with_one_long_setting(api, billing, monkeypatch):
    # Saved through the route, as a signed-in teammate would: a name that's one word of letters padded with marks.
    hostile = ("W" + "\u0301" * 100) * 100
    assert api.patch("/api/settings", json={"company_name": hostile, "address": hostile}).status_code == 200
    invoice = quick(billing)
    measured: list[int] = []
    measure = layout.fonts.width

    def counting(text: str, font: str, size: float) -> float:
        measured.append(len(text))
        return measure(text, font, size)

    monkeypatch.setattr(layout.fonts, "width", counting)

    sample = api.post(
        f"{INVOICES}/sample-preview", json={"design": "classic", "accent_color": "#3B4CCA", "logo": False}
    )
    preview = api.get(f"{INVOICES}/{invoice}/preview")
    file = api.get(f"{INVOICES}/{invoice}/pdf")

    assert (sample.status_code, preview.status_code, file.status_code) == (200, 200, 200)
    assert sum(measured) < 100_000  # Three layouts. Before, this one setting cost each of them millions.
