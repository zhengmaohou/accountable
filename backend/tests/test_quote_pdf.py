"""The quote's PDF (QT26 to QT28): what's on it in each design, read back with pypdf, and its route.

Most tests draw a quote put together here, with no database, because drawing is all they
check. The 100-line quote is drawn once for the tests that read it.
"""

import io
import re
from datetime import date
from typing import Any

import pytest
from accountable import db
from accountable.company import layout, pdf
from accountable.company.layout import Look
from accountable.company.tables import company_settings
from accountable.quotes import paper
from accountable.quotes.document import Company, Deal, Document, Line, PreparedFor
from characterization import Desk, Item, Pdf, logo
from conftest import TODAY
from pypdf import PdfReader
from sqlalchemy import update

QUOTES = "/api/quotes"
JSON = {"content-type": "application/json"}
DESIGNS = ["classic", "modern", "minimal"]
ACCENT = "#3B4CCA"
STYLES = db.ROOT / "frontend" / "src" / "styles.css"

LINES = [
    ("Standard license, per user per year", "One named user, with every module and updates.", 40, 48000),
    ("Annual support plan", "Email and phone support on weekdays, 9 to 5.", 1, 360000),
    ("Extra user seat, per month", "For seasonal staff, billed monthly on top of a license.", 24, 4950),
]


def lines_from(listed) -> list[Line]:
    return [
        Line(
            id=number,
            product_id=number,
            name=name,
            description=description,
            quantity=quantity,
            unit_price_cents=cents,
            amount_cents=quantity * cents,
        )
        for number, (name, description, quantity, cents) in enumerate(listed, start=1)
    ]


def quote(lines=LINES, **changes) -> Document:
    """The spec's own quote, QT-0004, with these changes. Its figures are the spec's too."""
    values: dict[str, Any] = {
        "id": 7,
        "number": "QT-0004",
        "status": "sent",
        "deal": Deal(id=12, name="Renewal and upgrade", open=True, accepted_quote=None),
        "quote_date": date(2026, 11, 5),
        "valid_until": date(2026, 12, 5),
        "sent_on": date(2026, 11, 6),
        "decided_on": None,
        "company": Company(
            name="Plainsong Systems",
            address="48 Orchard Row, Suite 210\nBrooklyn, NY 11201",
            email="accounts@plainsong.example",
            phone="(718) 555-0142",
        ),
        "prepared_for": PreparedFor(organization="Harbor & Pine", contact="Sam Carter"),
        "tax_label": "Sales tax",
        "tax_rate": "8.875",
        "lines": lines_from(lines),
        "subtotal_cents": 2398800,
        "tax_cents": 212894,
        "total_cents": 2611694,
        "created_at": None,
        "created_by": None,
        "updated_at": None,
        "updated_by": None,
    }
    return Document(**{**values, **changes})


@pytest.fixture(params=DESIGNS)
def design(request) -> str:
    return request.param


def pages_in(design: str, document: Document, has_logo: bool = False) -> list[layout.Page]:
    return paper.lay_out(document, Look(design=design, accent_color=ACCENT, has_logo=has_logo))


def render(document: Document, design: str = "classic") -> bytes:
    return pdf.pdf(pages_in(design, document), None, "Quote QT-0004")


def texts(pages: list[layout.Page]) -> list[Any]:
    return [item for page in pages for item in page.items if item.kind == "text"]


def said(pages: list[layout.Page]) -> list[str]:
    return [item.text for item in texts(pages)]


def pages_of(data: bytes) -> list[str]:
    """Each page's text in the order it's drawn, with every run of spaces as one space."""
    return [" ".join(" ".join(page).split()) for page in Pdf(data, {}).words()]


def rows_of(data: bytes) -> list[str]:
    """Each piece of text on the PDF by itself, page after page."""
    return [text for page in Pdf(data, {}).words() for text in page]


def text_of(document: Document, design: str = "classic") -> str:
    return " ".join(pages_of(render(document, design)))


# What's on it (QT26, QT27)


def test_the_company_the_dates_and_who_its_for_are_on_it(design):
    data = render(quote(), design)
    rows = rows_of(data)
    for row in (
        "Plainsong Systems",
        "48 Orchard Row, Suite 210",
        "Brooklyn, NY 11201",
        "accounts@plainsong.example",
        "(718) 555-0142",
        "Prepared for",
        "Harbor & Pine",
        "Sam Carter",
    ):
        assert row in rows, row
    text = " ".join(pages_of(data))
    for words in ("Quote", "Number QT-0004", "Date Nov 5, 2026", "Valid until Dec 5, 2026"):
        assert words in text, words


def test_every_line_and_the_totals_are_on_it_to_the_cent(design):
    text = text_of(quote(), design)
    assert "Item Qty Unit price Amount" in text
    for line in (
        "Standard license, per user per year 40 $480.00 $19,200.00",
        "Annual support plan 1 $3,600.00 $3,600.00",
        "Extra user seat, per month 24 $49.50 $1,188.00",
        "One named user, with every module and updates.",
        "Subtotal $23,988.00",
        "Sales tax (8.875%) $2,128.94",
        "Total $26,116.94",
    ):
        assert line in text, line
    assert "QT-0004 Page 1 of 1" in text


def test_amounts_are_drawn_from_the_quote_not_worked_out_again():
    """The PDF and the page show one reply's figures, so they can't differ by a cent."""
    text = text_of(quote(subtotal_cents=111, tax_cents=22, total_cents=3))
    assert "Subtotal $1.11" in text
    assert "Sales tax (8.875%) $0.22" in text
    assert "Total $0.03" in text


def test_large_figures_have_their_commas(design):
    big = [("Site license", None, 1_000_000, 100_000_000)]
    text = text_of(quote(big, subtotal_cents=10**14, tax_cents=10**14, total_cents=2 * 10**14, tax_rate="100"), design)
    assert "Site license 1,000,000 $1,000,000.00 $1,000,000,000,000.00" in text
    assert "Total $2,000,000,000,000.00" in text


@pytest.mark.parametrize("label", [None, "", "  "])
def test_a_blank_tax_label_shows_as_tax(label):
    assert "Tax (8.875%) $2,128.94" in text_of(quote(tax_label=label))


def test_blank_details_are_left_out():
    bare = quote(
        [("Setup and configuration", None, 1, 240000)],
        company=Company(name="Plainsong Systems", address=None, email="", phone=None),
        prepared_for=PreparedFor(organization="Harbor & Pine", contact=None),
    )
    text = text_of(bare)
    assert "None" not in text
    assert "Plainsong Systems" in text and "Harbor & Pine" in text
    assert "Setup and configuration 1 $2,400.00 $2,400.00" in text


def test_a_draft_with_nobody_to_prepare_it_for_says_nothing_there(design):
    nobody = quote(status="draft", prepared_for=PreparedFor(organization=None, contact=None))
    assert "Prepared for" not in text_of(nobody, design)


@pytest.mark.parametrize(
    ("status", "marked"), [("draft", True), ("sent", False), ("accepted", False), ("declined", False)]
)
def test_only_a_draft_is_marked_draft(design, status, marked):
    text = text_of(quote(status=status), design)
    assert ("Quote Draft" in text) is marked
    for word in ("Sent", "Accepted", "Declined", "Expired"):
        assert word not in text


def test_the_page_is_us_letter_with_the_fonts_embedded(design):
    data = render(quote(), design)
    [page] = PdfReader(io.BytesIO(data)).pages
    assert (float(page.mediabox.width), float(page.mediabox.height)) == (612, 792)
    # Sans, sans semibold, mono and mono medium, and the serif that only Classic's title is set in.
    assert data.count(b"/FontFile2") == (5 if design == "classic" else 4)


def test_figures_are_in_jetbrains_mono_and_a_lines_name_stands_out_from_its_description(design):
    drawn = {item.text: item for item in texts(pages_in(design, quote()))}
    for figure in ("Nov 5, 2026", "40", "$480.00", "$19,200.00", "$23,988.00", "$2,128.94"):
        assert drawn[figure].font == "mono", figure
    assert drawn["$26,116.94"].font == "mono-medium"
    name, description = drawn["Annual support plan"], drawn["Email and phone support on weekdays, 9 to 5."]
    assert (name.font, name.color) == ("sans-semibold", layout.INK)
    assert (description.font, description.color) == ("sans", layout.MUTED)
    assert description.size < name.size


# The look chosen in Settings (QT27, B18)


def test_the_title_and_the_total_are_in_each_designs_own_dress():
    """The designs are the invoice's, and test_invoice_layout.py checks them. These are where a quote's words go in them."""
    classic, modern, minimal = (
        {item.text: item for item in texts(pages_in(design, quote(status="draft")))} for design in DESIGNS
    )
    assert (classic["Quote"].font, classic["Quote"].color) == ("serif", ACCENT)
    assert (classic["Total"].color, classic["$26,116.94"].color) == (ACCENT, ACCENT)
    assert (modern["Quote"].color, modern["Plainsong Systems"].color) == (layout.WHITE, layout.WHITE)
    assert (modern["Total"].color, modern["$26,116.94"].color) == (layout.WHITE, layout.WHITE)
    assert (minimal["Quote"].size, minimal["Quote"].color) == (36, layout.INK)
    assert (minimal["Total"].color, minimal["Prepared for"].color) == (ACCENT, ACCENT)


def test_minimal_has_no_fills_and_no_rules_even_on_a_draft():
    [page] = pages_in("minimal", quote(status="draft"))
    assert [item.kind for item in page.items if item.kind != "text"] == ["fill"]  # The white paper itself.


def test_a_quote_has_the_logos_box_only_with_a_logo(design):
    def boxes(has_logo: bool) -> int:
        return len([item for page in pages_in(design, quote(), has_logo) for item in page.items if item.kind == "logo"])

    assert (boxes(True), boxes(False)) == (1, 0)


@pytest.mark.parametrize("name", ["Plainsong Systems and Partners " * 3, "i" * 300], ids=["words", "fills-its-width"])
@pytest.mark.parametrize("has_logo", [True, False])
@pytest.mark.parametrize("status", ["draft", "sent"])
def test_nothing_at_the_top_runs_into_anything_else(design, has_logo, status, name):
    """The draft's label and the number's take room an invoice's paper doesn't use, beside a long name and number."""
    long = quote(
        status=status,
        number="QUOTE-2026-10000",
        company=Company(name=name, address="48 Orchard Row", email=None, phone=None),
    )
    top = [item for item in texts(pages_in(design, long, has_logo)) if item.y < 200]
    boxes = []
    for item in top:
        wide = layout.fonts.width(item.text, item.font, item.size)
        left = item.x - wide if item.anchor == "end" else item.x
        assert left >= 36 and left + wide <= 612 - 36, item
        boxes.append((left, left + wide, item.y - 0.7 * item.size, item.y, item.text))
    for at, one in enumerate(boxes):
        for other in boxes[at + 1 :]:
            apart = one[1] <= other[0] or other[1] <= one[0] or one[3] <= other[2] or other[3] <= one[2]
            assert apart, (one, other)


def test_a_long_name_stops_clear_of_the_draft_label_beside_it():
    """In Modern the two are side by side on the band, where a name that only just stops short looks joined to it."""
    long = quote(status="draft", company=Company(name="i" * 300, address=None, email=None, phone=None))
    [page] = pages_in("modern", long)
    [label] = [item for item in page.items if isinstance(item, layout.Fill) and item.radius == 8]
    ends = [
        item.x + layout.fonts.width(item.text, item.font, item.size)
        for item in texts([page])
        if set(item.text) == {"i"}
    ]
    assert max(ends) <= label.x - 10


def test_moderns_band_holds_a_name_of_many_lines():
    """An invoice's name stops at two lines. A quote's shows whole, so the band grows to hold it."""
    name = "Plainsong Systems and Partners of Brooklyn " * 12
    [page] = pages_in("modern", quote(company=Company(name=name, address="48 Orchard Row", email=None, phone=None)))
    [_paper, band, *_rest] = [item for item in page.items if isinstance(item, layout.Fill)]
    named = [item for item in texts([page]) if (item.color, item.size) == (layout.WHITE, 12)]
    assert " ".join(item.text for item in named).split() == name.split()
    assert all(band.y < item.y - item.size and item.y < band.y + band.height for item in named)
    [address] = [item for item in texts([page]) if item.text == "48 Orchard Row"]
    assert address.y - address.size > band.y + band.height


# Plain text, exactly as typed (QT28)


def test_markup_shows_as_typed_and_line_breaks_are_kept(design):
    typed = [
        (
            "Rush <b>fee</b>",
            "<b>Rush</b> **Rush** _now_ [link](https://example.com)\nSecond line & more\nPage {nb} of {nb}",
            1,
            100,
        )
    ]
    marked_up = quote(
        typed,
        company=Company(name="**Plainsong** <i>Systems</i>", address="Line one\nLine two", email=None, phone=None),
        prepared_for=PreparedFor(organization="<script>Harbor</script>", contact="__Sam__"),
        tax_label="<u>VAT</u>",
    )
    rows = rows_of(render(marked_up, design))
    for row in (
        "**Plainsong** <i>Systems</i>",
        "Line one",
        "Line two",
        "<script>Harbor</script>",
        "__Sam__",
        "<b>Rush</b> **Rush** _now_ [link](https://example.com)",
        "Second line & more",
        "Page {nb} of {nb}",
    ):
        assert row in rows, row
    assert "Rush <b>fee</b> 1 $1.00 $1.00" in " ".join(rows)
    assert "<u>VAT</u> (8.875%)" in " ".join(rows)


def test_a_character_the_fonts_lack_still_gives_a_pdf():
    odd = [("Kiosk \U0001f600", "Thanks \U0001f44d \u4e2d\u6587\tand a tab\r\nthen more", 1, 100)]
    text = text_of(quote(odd, company=Company(name="Plainsong \u2603", address=None, email=None, phone=None)))
    assert "Kiosk" in text and "Thanks" in text and "then more" in text
    assert "Total $26,116.94" in text


def test_a_character_the_fonts_lack_is_left_out_and_the_text_either_side_closes_up(design):
    odd = quote(
        [("Kiosk \U0001f600stand", "Thanks\u4e2d\u6587 all\n\u4e2d\u6587\nthen more", 1, 100)],
        company=Company(name="Plain\u2603song", address="Row\U0001f600 1", email=None, phone=None),
        prepared_for=PreparedFor(organization="Harbor\u4e2d", contact=None),
        tax_label="Tax\U0001f600es",
    )
    words = said(pages_in(design, odd))
    for shown in ("Kiosk stand", "Thanks all", "then more", "Plainsong", "Row 1", "Harbor", "Taxes (8.875%)"):
        assert shown in words, shown


def test_spaces_and_blank_lines_are_kept_as_typed(design):
    typed = quote([("Two  spaces", "  Set  in\n\nAfter a gap\tand a tab\r\nLast", 1, 100)])
    drawn = {item.text: item for item in texts(pages_in(design, typed))}
    for row in ("Two  spaces", "  Set  in", "After a gap    and a tab", "Last"):
        assert row in drawn, row
    one_row = drawn["Last"].y - drawn["After a gap    and a tab"].y
    assert drawn["After a gap    and a tab"].y - drawn["  Set  in"].y == pytest.approx(2 * one_row)


def test_the_companys_details_show_whole(design):
    """An invoice's stop after so many lines (IN24). A quote's never have (QT28)."""
    rows = [f"Row {number}" for number in range(1, 13)]
    company = Company(name="Plainsong Systems", address="\n".join(rows), email="long " * 60, phone=None)
    words = said(pages_in(design, quote(company=company)))
    assert set(rows) <= set(words)
    assert " ".join(words).count("long") == 60


def test_a_long_name_wraps_within_its_column():
    text = text_of(quote([("Group-wide license " * 10, "x" * 300, 1, 100)]))
    assert text.count("Group-wide license") == 10
    assert text.count("x") >= 300


# Pages (QT27)


def numbered(count: int) -> list[tuple[str, str, int, int]]:
    return [
        (f"Product number {number}", f"First row of {number}\nLast row of {number}", number, 100)
        for number in range(1, count + 1)
    ]


@pytest.fixture(scope="module")
def hundred() -> list[str]:
    """A 100-line quote's pages, drawn once."""
    return pages_of(render(quote(numbered(100))))


def test_100_lines_run_onto_further_pages_each_with_the_headings_and_its_number(hundred):
    assert len(hundred) > 3
    for number, page in enumerate(hundred, start=1):
        assert f"QT-0004 Page {number} of {len(hundred)}" in page
        if "Product number" in page:
            assert "Item Qty Unit price Amount" in page, number
    assert "Plainsong Systems" in hundred[0] and "Plainsong Systems" not in hundred[1]


def test_every_line_is_on_it_once_and_never_split_across_two_pages(hundred):
    everything = " ".join(hundred)
    for number in range(1, 101):
        assert everything.count(f"Product number {number} {number} $1.00") == 1, number
        [page] = [page for page in hundred if f"Product number {number} " in page]
        assert f"Last row of {number} " in f"{page} ", number


def test_the_totals_stay_together_on_the_last_page(hundred):
    last = hundred[-1]
    assert "Subtotal $23,988.00 Sales tax (8.875%) $2,128.94 Total $26,116.94" in last
    assert not [page for page in hundred[:-1] if "Subtotal" in page or "Total $" in page]


def test_the_totals_move_to_a_new_page_rather_than_pass_the_foot_of_one(design):
    """However many lines come before them: some of these counts leave room for the next line and not the totals."""
    moved = 0
    for count in range(1, 31):
        pages = pages_in(design, quote([("Seat", None, 1, 100)] * count))
        for page in pages:
            assert max(item.y for item in texts([page]) if item.size > 8) <= layout.BOTTOM, count
        moved += len(pages) > 1 and "Seat" not in said(pages[-1:])
    assert moved


def test_a_description_too_long_for_one_page_runs_on_with_every_word(design):
    """700 words run from the first page over a whole second one and onto a third."""
    words = " ".join(f"word{number}" for number in range(700))
    pages = pages_in(design, quote([("Long story", words, 1, 100)]))
    assert len(pages) == 3
    everything = " ".join(said(pages))
    assert all(f"word{number} " in everything for number in range(700))
    assert "$26,116.94" in said(pages[-1:])
    # Every page's words stop above its foot, and start under its headings.
    for page in pages:
        described = [item.y for item in texts([page]) if "word" in item.text]
        [headings] = [item.y for item in texts([page]) if item.text == "Item"]
        assert headings < min(described) and max(described) < layout.BOTTOM


def test_a_line_that_fits_on_a_page_starts_a_new_one_rather_than_split(design):
    tall = "\n".join(f"row {number}" for number in range(40))
    pages = pages_in(design, quote([("First", None, 1, 100), ("Second", tall, 1, 100)]))
    assert len(pages) == 2
    assert "First" in said(pages[:1]) and not [text for text in said(pages[:1]) if "row " in text]
    assert [text for text in said(pages[1:]) if text.startswith("row ")] == tall.split("\n")


def test_a_quote_with_no_lines_still_gives_a_page():
    [page] = pages_of(render(quote([], status="draft", subtotal_cents=0, tax_cents=0, total_cents=0)))
    assert "Item Qty Unit price Amount" in page
    assert "Total $0.00" in page


# The colors


def css_color(name: str) -> str:
    """A token's one value in styles.css. A second value, such as a dark one, fails this."""
    [value] = re.findall(rf"--color-{name}:\s*(#[0-9a-fA-F]{{6}});", STYLES.read_text(encoding="utf-8"))
    return value.upper()


def test_the_papers_own_colors_are_the_tokens_the_quotes_preview_uses():
    assert layout.WHITE == css_color("paper") == "#FFFFFF"
    assert layout.INK == css_color("paper-ink") == css_color("midnight")
    assert layout.MUTED == css_color("paper-muted")
    assert layout.BAND == css_color("paper-band")


# The route (QT26)


@pytest.fixture
def saved(api, make) -> dict:
    """A draft with one line, at a company whose name and tax are saved."""
    with db.writing() as conn:
        conn.execute(update(company_settings).values(company_name="Plainsong Systems", tax_rate=8875))
    deal = make.deal("Renewal and upgrade", stage="proposal", organization_id=make.organization("Harbor & Pine"))
    product = make.product("Extra user seat, per month")
    line = {"product_id": product, "description": "For seasonal staff.", "quantity": 3, "unit_price_cents": 4950}
    added = api.post(QUOTES, json={"deal_id": deal, "lines": [line]})
    assert added.status_code == 201, added.text
    return added.json()


def money(cents: int) -> str:
    return f"${cents // 100:,}.{cents % 100:02d}"


def test_the_pdf_downloads_named_after_the_number_with_the_replys_figures(api, saved):
    reply = api.get(f"{QUOTES}/{saved['id']}/pdf")
    assert reply.status_code == 200, reply.text
    assert reply.headers["content-type"] == "application/pdf"
    assert reply.headers["content-disposition"] == 'attachment; filename="QT-0001.pdf"'
    [page] = pages_of(reply.content)
    assert "Quote Draft Number QT-0001" in page
    assert f"Valid until Nov 30, {TODAY.year}" in page
    assert f"Extra user seat, per month 3 $49.50 {money(saved['lines'][0]['amount_cents'])}" in page
    assert f"Subtotal {money(saved['subtotal_cents'])}" in page
    assert f"Sales tax (8.875%) {money(saved['tax_cents'])}" in page
    assert f"Total {money(saved['total_cents'])}" in page
    assert (saved["subtotal_cents"], saved["tax_cents"], saved["total_cents"]) == (14850, 1318, 16168)


def test_a_drafts_pdf_is_refused_while_no_company_name_is_saved(api, saved):
    with db.writing() as conn:
        conn.execute(update(company_settings).values(company_name=None))
    reply = api.get(f"{QUOTES}/{saved['id']}/pdf")
    assert (reply.status_code, reply.json()) == (409, {"detail": "Add the company's name in Company settings first."})


def test_a_sent_quotes_pdf_keeps_what_sending_fixed(api, saved):
    assert api.post(f"{QUOTES}/{saved['id']}/send", headers=JSON).status_code == 200
    with db.writing() as conn:
        conn.execute(update(company_settings).values(company_name="Plainsong Group", tax_label="VAT", tax_rate=20000))
    api.patch(f"/api/organizations/{saved['deal']['id']}", json={"name": "Kestrel Works"})

    [page] = pages_of(api.get(f"{QUOTES}/{saved['id']}/pdf").content)

    assert "Plainsong Systems" in page and "Plainsong Group" not in page
    assert "Harbor & Pine" in page and "Kestrel Works" not in page
    assert "Sales tax (8.875%) $13.18" in page
    assert "Quote Number QT-0001" in page


def test_a_pdf_for_a_quote_that_doesnt_exist_is_missing(api, database):
    assert api.get(f"{QUOTES}/999/pdf").status_code == 404


# The look, from the settings to the file (QT27, B18)


@pytest.fixture
def desk(api, make) -> Desk:
    return Desk(api, make)


SETUP = Item("Setup", "Done in a day.", 1, 10000)


def accented(read) -> list[str]:
    return [mark.text for page in read.pages for mark in page if ACCENT.lower() in mark.looks]


@pytest.mark.parametrize("status", ["draft", "sent"])
def test_a_quotes_pdf_takes_the_design_the_accent_color_and_the_logo_from_the_settings(desk, status):
    saved = desk.quote_of(SETUP)
    if status == "sent":
        desk.send(saved)
    before = desk.pdf(QUOTES, saved)
    assert (before.pictures(), accented(before)) == (0, [])

    desk.settings(design="modern", accent_color=ACCENT, logo=logo())
    modern = desk.pdf(QUOTES, saved)
    desk.settings(design="minimal")
    minimal = desk.pdf(QUOTES, saved)

    assert (modern.pictures(), minimal.pictures()) == (1, 1)
    assert "" in accented(modern)  # Modern's fills, which have no words.
    assert {"Prepared for", "Total"} <= set(accented(minimal))
    assert sorted(before.said()) == sorted(modern.said()) == sorted(minimal.said())
