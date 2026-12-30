"""The quote's PDF (QT26 to QT28): what's on it, read back with pypdf, and its route.

Most tests draw a quote put together here, with no database, because drawing is all they
check. The 100-line quote is drawn once for the tests that read it.
"""

import io
import re
from datetime import date
from typing import Any

import pytest
from accountable import db
from accountable.company.tables import company_settings
from accountable.quotes import pdf
from accountable.quotes.document import Company, Deal, Document, Line, PreparedFor
from conftest import TODAY
from fontTools.ttLib import TTFont
from pypdf import PdfReader
from sqlalchemy import update

QUOTES = "/api/quotes"
JSON = {"content-type": "application/json"}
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


def pages_of(data: bytes) -> list[str]:
    """Each page's text, with every run of spaces and line breaks as one space."""
    assert data.startswith(b"%PDF-")
    return [" ".join(page.extract_text().split()) for page in PdfReader(io.BytesIO(data)).pages]


def rows_of(data: bytes) -> list[str]:
    """Every row of text on the PDF, top to bottom, page after page."""
    return [row.strip() for page in PdfReader(io.BytesIO(data)).pages for row in page.extract_text().splitlines()]


def text_of(document: Document) -> str:
    return " ".join(pages_of(pdf.render(document)))


# What's on it (QT26, QT27)


def test_the_company_the_dates_and_who_its_for_are_on_it():
    data = pdf.render(quote())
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


def test_every_line_and_the_totals_are_on_it_to_the_cent():
    text = text_of(quote())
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


def test_large_figures_have_their_commas():
    big = [("Site license", None, 1_000_000, 100_000_000)]
    text = text_of(quote(big, subtotal_cents=10**14, tax_cents=10**14, total_cents=2 * 10**14, tax_rate="100"))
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


def test_a_draft_with_nobody_to_prepare_it_for_says_nothing_there():
    nobody = quote(status="draft", prepared_for=PreparedFor(organization=None, contact=None))
    assert "Prepared for" not in text_of(nobody)


@pytest.mark.parametrize(
    ("status", "marked"), [("draft", True), ("sent", False), ("accepted", False), ("declined", False)]
)
def test_only_a_draft_is_marked_draft(status, marked):
    text = text_of(quote(status=status))
    assert ("Quote Draft" in text) is marked
    for word in ("Sent", "Accepted", "Declined", "Expired"):
        assert word not in text


def test_the_fonts_carry_no_layout_tables():
    """fpdf2 places each character by its own glyph and never reads these tables. Writing a PDF
    out still went through them while the fonts had them, a third of the time a short quote took."""
    for font in sorted(pdf.FONTS.glob("*.ttf")):
        assert not {"GDEF", "GPOS", "GSUB"} & set(TTFont(font).keys()), font.name


def test_the_page_is_us_letter_with_the_fonts_embedded():
    data = pdf.render(quote())
    [page] = PdfReader(io.BytesIO(data)).pages
    assert (float(page.mediabox.width), float(page.mediabox.height)) == (612, 792)
    assert data.count(b"/FontFile2") == 3


def fonts_of(data: bytes) -> dict[str, str]:
    """Each run of text on the first page with the font it's drawn in, such as InstrumentSansSemiBold."""
    drawn: dict[str, str] = {}

    def note(text: str, _matrix, _text_matrix, font, _size) -> None:
        if text.strip() and font:
            drawn[text.strip()] = str(font["/BaseFont"]).split("+")[-1]

    PdfReader(io.BytesIO(data)).pages[0].extract_text(visitor_text=note)
    return drawn


def test_numbers_are_in_jetbrains_mono_and_words_in_instrument_sans():
    """QT27: the brand's fonts, as the preview has them. The quote's number is a number wherever it is."""
    fonts = fonts_of(pdf.render(quote(status="draft")))
    mono = [text for text, font in fonts.items() if font == "JetBrainsMono"]
    assert sorted(mono) == sorted(
        [
            "QT-0004",  # Beside Number, and again at the foot.
            "Nov 5, 2026",
            "Dec 5, 2026",
            *("40", "$480.00", "$19,200.00", "1", "$3,600.00", "24", "$49.50", "$1,188.00"),
            *("$23,988.00", "$2,128.94", "$26,116.94"),
        ]
    )
    for words in ("Plainsong Systems", "Quote", "Draft", "Number", "Prepared for", "Harbor & Pine", "Item", "Total"):
        assert fonts[words] == "InstrumentSansSemiBold", words
    for words in ("accounts@plainsong.example", "Sam Carter", "Subtotal", "Sales tax (8.875%)", "Page 1 of 1"):
        assert fonts[words] == "InstrumentSans", words


def test_the_number_at_the_foot_is_in_jetbrains_mono():
    # Without a Number row to speak for it: the foot's alone.
    foot = [
        font
        for text, font in fonts_of(
            pdf.render(quote(number="QT-0099", company=Company(name="QT", address=None, email=None, phone=None)))
        ).items()
        if text == "QT-0099"
    ]
    assert foot == ["JetBrainsMono"]


# Plain text, exactly as typed (QT28)


def test_markup_shows_as_typed_and_line_breaks_are_kept():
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
    rows = rows_of(pdf.render(marked_up))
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
    return pages_of(pdf.render(quote(numbered(100))))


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


def test_a_description_too_long_for_one_page_runs_on_with_every_word():
    """700 words run from the first page over a whole second one and onto a third."""
    words = " ".join(f"word{number}" for number in range(700))
    pages = pages_of(pdf.render(quote([("Long story", words, 1, 100)])))
    assert len(pages) == 3
    everything = " ".join(pages)
    assert all(f"word{number} " in everything for number in range(700))
    assert "Total $26,116.94" in pages[-1]


def test_a_quote_with_no_lines_still_gives_a_page():
    [page] = pages_of(pdf.render(quote([], status="draft", subtotal_cents=0, tax_cents=0, total_cents=0)))
    assert "Item Qty Unit price Amount" in page
    assert "Total $0.00" in page


# The fonts and the colors


def test_the_fonts_and_their_licences_are_there():
    """They're read from the package's own folder, so they reach Render with the code."""
    found = sorted(path.name for path in pdf.FONTS.iterdir())
    assert found == [
        "InstrumentSans-OFL.txt",
        "InstrumentSans-Regular.ttf",
        "InstrumentSans-SemiBold.ttf",
        "JetBrainsMono-OFL.txt",
        "JetBrainsMono-Regular.ttf",
    ]
    for licence in pdf.FONTS.glob("*-OFL.txt"):
        assert "SIL Open Font License, Version 1.1" in licence.read_text(encoding="utf-8"), licence.name


def css_color(name: str) -> str:
    """A token's one value in styles.css. A second value, such as a dark one, fails this."""
    [value] = re.findall(rf"--color-{name}:\s*(#[0-9a-fA-F]{{6}});", STYLES.read_text(encoding="utf-8"))
    return value.lower()


def test_the_colors_are_the_paper_tokens_the_preview_uses():
    assert pdf.PAPER == css_color("paper") == "#ffffff"
    assert pdf.PAPER_INK == css_color("paper-ink") == css_color("midnight")
    assert pdf.PAPER_MUTED == css_color("paper-muted")
    assert pdf.PAPER_BAND == css_color("paper-band")
    assert pdf.SEA_GREEN == css_color("sea-green")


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
