"""The quote's PDF, drawn with fpdf2 from the same Document its page shows (QT26 to QT28).

It draws the document's words and figures and works out none, so the PDF and the page
can't differ by a cent. Every value is drawn as plain text: nothing here uses fpdf2's
HTML or markdown, and its page-count placeholder is turned off, so nothing typed is read
as markup. The sizes, in points, are the quote document's in docs/specs/quotes.md, which
the frontend's QuoteDocument.tsx draws as the preview.
"""

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import cast

from fpdf import FPDF
from fpdf.enums import MethodReturnValue

from accountable.quotes.document import Document, Line

FONTS = Path(__file__).parent / "fonts"

# The paper tokens in the frontend's styles.css, and Sea Green behind the total. They're
# the same in light and dark mode, because they show the paper the customer gets.
PAPER = "#ffffff"
PAPER_INK = "#073b4c"
PAPER_MUTED = "#4a6b76"
PAPER_BAND = "#f0f4f5"
SEA_GREEN = "#06d6a0"

# US Letter, in points.
PAGE_WIDTH, PAGE_HEIGHT = 612, 792
MARGIN = 54
LEFT, RIGHT = MARGIN, PAGE_WIDTH - MARGIN
TOP, BOTTOM = MARGIN, PAGE_HEIGHT - MARGIN
FOOT_TOP = PAGE_HEIGHT - 40

COMPANY_WIDTH = 270
QUOTE_WIDTH = 200
"""The top right block, with Quote, its number and its dates."""
PADDING = 10
"""Inside the headings' band and the total's block."""
COLUMN_GAP = 18
BAND_HEIGHT = 22
RADIUS = 6
LINE_GAP = 10
"""Lines are separated by space, not lines."""
SMALLEST_TOTALS_WIDTH = 220


@dataclass(frozen=True)
class _Style:
    family: str
    weight: str
    size: float
    color: str
    leading: float
    """The height of a row of text in this style."""


COMPANY_NAME = _Style("sans", "B", 18, PAPER_INK, 23)
DETAIL = _Style("sans", "", 9, PAPER_MUTED, 13)
TITLE = _Style("sans", "B", 24, PAPER_INK, 28)
CHIP = _Style("sans", "B", 9, PAPER_MUTED, 16)
LABEL = _Style("sans", "B", 9, PAPER_MUTED, 16)
VALUE = _Style("mono", "", 10, PAPER_INK, 16)
ORGANIZATION = _Style("sans", "B", 11, PAPER_INK, 15)
CONTACT = _Style("sans", "", 10, PAPER_INK, 14)
HEADING = _Style("sans", "B", 9, PAPER_MUTED, BAND_HEIGHT)
LINE_NAME = _Style("sans", "B", 10, PAPER_INK, 14)
DESCRIPTION = _Style("sans", "", 9, PAPER_MUTED, 12)
FIGURE = _Style("mono", "", 9.5, PAPER_INK, 14)
TOTALS_LABEL = _Style("sans", "", 10, PAPER_INK, 18)
TOTALS_AMOUNT = _Style("mono", "", 10, PAPER_INK, 18)
TOTAL_LABEL = _Style("sans", "B", 11, PAPER_INK, 28)
TOTAL_AMOUNT = _Style("mono", "", 12, PAPER_INK, 28)
FOOT = _Style("sans", "", 8, PAPER_MUTED, 10)
FOOT_NUMBER = _Style("mono", "", 8, PAPER_MUTED, 10)


def money(cents: int) -> str:
    """$1,250.00: every amount carries its $ and its cents (QT11)."""
    return f"${cents // 100:,}.{cents % 100:02d}"


def day(value: date) -> str:
    """Nov 5, 2026, as the app shows a date."""
    return f"{value:%b} {value.day}, {value.year}"


def tax_label(document: Document) -> str:
    """Sales tax (8.875%), with Tax for a blank label (QT13)."""
    return f"{(document.tax_label or '').strip() or 'Tax'} ({document.tax_rate}%)"


def _rgb(color: str) -> tuple[int, int, int]:
    return int(color[1:3], 16), int(color[3:5], 16), int(color[5:7], 16)


@dataclass(frozen=True)
class _Row:
    """One row of something on the sheet, which draws itself with its top at y."""

    height: float
    draw: Callable[[float], None]


def _space(height: float) -> _Row:
    return _Row(height, lambda _y: None)


@dataclass(frozen=True)
class _Columns:
    """Where the lines' four columns sit. The three of figures are as wide as their widest
    figure, and Item has the rest."""

    item_left: float
    item_width: float
    quantity_right: float
    unit_price_right: float
    amount_right: float
    amount_width: float


class _Sheet:
    """fpdf2, set up for the quote document: points, US Letter, the three fonts, and text
    placed by its top left corner."""

    def __init__(self) -> None:
        pdf = FPDF(unit="pt", format=(PAGE_WIDTH, PAGE_HEIGHT))
        pdf.set_auto_page_break(False)
        pdf.set_margins(0, 0, 0)
        # No padding of fpdf2's own inside a cell, so text starts and ends where it's put.
        pdf.c_margin = 0
        # Otherwise "{nb}" typed into a quote would come out as the number of pages (QT28).
        pdf.alias_nb_pages("")
        pdf.add_font("sans", "", FONTS / "InstrumentSans-Regular.ttf")
        pdf.add_font("sans", "B", FONTS / "InstrumentSans-SemiBold.ttf")
        pdf.add_font("mono", "", FONTS / "JetBrainsMono-Regular.ttf")
        # fpdf2 can only measure text once a page is open.
        pdf.add_page()
        self.pdf = pdf

    def _use(self, style: _Style) -> None:
        self.pdf.set_font(style.family, style.weight, style.size)
        self.pdf.set_text_color(*_rgb(style.color))

    def width(self, text: str, style: _Style) -> float:
        self._use(style)
        return self.pdf.get_string_width(text)

    def wrap(self, text: str | None, style: _Style, width: float) -> list[str]:
        """The text over as many rows as it needs at this width, with its own line breaks kept."""
        typed = (text or "").replace("\r\n", "\n").replace("\r", "\n").replace("\t", "    ").strip("\n")
        if not typed.strip():
            return []
        self._use(style)
        # Asked for LINES, multi_cell gives the rows, which its signature can't say.
        rows = self.pdf.multi_cell(width, style.leading, typed, align="L", dry_run=True, output=MethodReturnValue.LINES)
        return cast(list[str], rows)

    def put(self, text: str, style: _Style, x: float, y: float) -> None:
        self._use(style)
        self.pdf.set_xy(x, y)
        self.pdf.cell(None, style.leading, text)

    def put_right(self, text: str, style: _Style, right: float, y: float) -> None:
        """One row of text that ends at right, as figures line up."""
        self._use(style)
        width = self.pdf.get_string_width(text)
        self.pdf.set_xy(right - width, y)
        self.pdf.cell(width, style.leading, text)

    def block(self, x: float, y: float, width: float, height: float, color: str, radius: float = RADIUS) -> None:
        self.pdf.set_fill_color(*_rgb(color))
        self.pdf.rect(x, y, width, height, style="F", round_corners=True, corner_radius=radius)

    def rows(self, text: str | None, style: _Style, x: float, width: float) -> list[_Row]:
        """Typed text as rows, wrapped at this width."""
        return [
            _Row(style.leading, lambda y, row=row: self.put(row, style, x, y)) for row in self.wrap(text, style, width)
        ]


def render(document: Document) -> bytes:
    """The quote as a PDF: US Letter, with as many pages as its lines need (QT27)."""
    sheet = _Sheet()
    sheet.pdf.set_title(f"Quote {document.number or ''}".strip())
    sheet.pdf.set_creator("Accountable")
    columns = _columns(sheet, document)

    blocks = [_line(sheet, line, columns) for line in document.lines]
    blocks.append(_totals(sheet, document, columns))
    first_top = _draw_top(sheet, document) + BAND_HEIGHT + LINE_GAP
    pages = _paginate(blocks, first_top=first_top, later_top=TOP + BAND_HEIGHT + LINE_GAP)

    for number, placed in enumerate(pages, start=1):
        if number > 1:
            sheet.pdf.add_page()
        top = first_top if number == 1 else TOP + BAND_HEIGHT + LINE_GAP
        _draw_headings(sheet, columns, top - BAND_HEIGHT - LINE_GAP)
        for y, row in placed:
            row.draw(y)
        sheet.put(document.number or "", FOOT_NUMBER, LEFT, FOOT_TOP)
        sheet.put_right(f"Page {number} of {len(pages)}", FOOT, RIGHT, FOOT_TOP)
    return bytes(sheet.pdf.output())


def _columns(sheet: _Sheet, document: Document) -> _Columns:
    def widest(heading: str, figures: Sequence[str], style: _Style = FIGURE) -> float:
        return max(sheet.width(heading, HEADING), *(sheet.width(figure, style) for figure in figures), 0)

    amount_width = max(
        widest("Amount", [money(line.amount_cents) for line in document.lines]),
        widest("", [money(document.subtotal_cents), money(document.tax_cents)], TOTALS_AMOUNT),
        widest("", [money(document.total_cents)], TOTAL_AMOUNT),
    )
    unit_price_width = widest("Unit price", [money(line.unit_price_cents) for line in document.lines])
    quantity_width = widest("Qty", [f"{line.quantity:,}" for line in document.lines])

    amount_right = RIGHT - PADDING
    unit_price_right = amount_right - amount_width - COLUMN_GAP
    quantity_right = unit_price_right - unit_price_width - COLUMN_GAP
    item_left = LEFT + PADDING
    return _Columns(
        item_left=item_left,
        item_width=quantity_right - quantity_width - COLUMN_GAP - item_left,
        quantity_right=quantity_right,
        unit_price_right=unit_price_right,
        amount_right=amount_right,
        amount_width=amount_width,
    )


def _draw_top(sheet: _Sheet, document: Document) -> float:
    """The company, the quote's number and dates, and who it's for. Returns where the headings go."""
    company = document.company
    left = sheet.rows(company.name, COMPANY_NAME, LEFT, COMPANY_WIDTH)
    for detail in (company.address, company.email, company.phone):
        left += sheet.rows(detail, DETAIL, LEFT, COMPANY_WIDTH)
    company_bottom = _draw_down(left, TOP)

    quote_left = RIGHT - QUOTE_WIDTH
    sheet.put("Quote", TITLE, quote_left, TOP)
    if document.status == "draft":
        _draw_draft_chip(sheet, quote_left + sheet.width("Quote", TITLE) + 10, TOP + (TITLE.leading - CHIP.leading) / 2)
    y = TOP + TITLE.leading + 8
    for label, value in (
        ("Number", document.number or ""),
        ("Date", day(document.quote_date)),
        ("Valid until", day(document.valid_until)),
    ):
        sheet.put(label, LABEL, quote_left, y)
        sheet.put_right(value, VALUE, RIGHT, y)
        y += LABEL.leading

    y = max(company_bottom, y) + 24
    for_whom = sheet.rows(document.prepared_for.organization, ORGANIZATION, LEFT, RIGHT - LEFT)
    for_whom += sheet.rows(document.prepared_for.contact, CONTACT, LEFT, RIGHT - LEFT)
    if for_whom:
        sheet.put("Prepared for", LABEL, LEFT, y)
        y = _draw_down(for_whom, y + LABEL.leading) + 22
    return y


def _draw_down(rows: Sequence[_Row], y: float) -> float:
    """Draws the rows one under another from y, and returns where they end."""
    for row in rows:
        row.draw(y)
        y += row.height
    return y


def _draw_draft_chip(sheet: _Sheet, x: float, y: float) -> None:
    """Only a draft is marked, in the quiet tone (QT26)."""
    width = sheet.width("Draft", CHIP) + 16
    # Just under half its height: at half or more, fpdf2 draws the corners all but square.
    sheet.block(x, y, width, CHIP.leading, PAPER_BAND, radius=CHIP.leading / 2 - 0.5)
    sheet.put("Draft", CHIP, x + 8, y)


def _draw_headings(sheet: _Sheet, columns: _Columns, y: float) -> None:
    sheet.block(LEFT, y, RIGHT - LEFT, BAND_HEIGHT, PAPER_BAND)
    sheet.put("Item", HEADING, columns.item_left, y)
    sheet.put_right("Qty", HEADING, columns.quantity_right, y)
    sheet.put_right("Unit price", HEADING, columns.unit_price_right, y)
    sheet.put_right("Amount", HEADING, columns.amount_right, y)


def _line(sheet: _Sheet, line: Line, columns: _Columns) -> list[_Row]:
    """A line's name with its figures beside the first row, then its description under it."""
    names = sheet.wrap(line.name, LINE_NAME, columns.item_width)

    def first_row(y: float) -> None:
        if names:
            sheet.put(names[0], LINE_NAME, columns.item_left, y)
        sheet.put_right(f"{line.quantity:,}", FIGURE, columns.quantity_right, y)
        sheet.put_right(money(line.unit_price_cents), FIGURE, columns.unit_price_right, y)
        sheet.put_right(money(line.amount_cents), FIGURE, columns.amount_right, y)

    rows = [_Row(LINE_NAME.leading, first_row)]
    rows += [
        _Row(LINE_NAME.leading, lambda y, name=name: sheet.put(name, LINE_NAME, columns.item_left, y))
        for name in names[1:]
    ]
    rows += sheet.rows(line.description, DESCRIPTION, columns.item_left, columns.item_width)
    return [*rows, _space(LINE_GAP)]


def _totals(sheet: _Sheet, document: Document, columns: _Columns) -> list[_Row]:
    """Subtotal, the tax and the total on its Sea Green block, with amounts under the Amount column."""
    label = tax_label(document)
    natural = sheet.width(label, TOTALS_LABEL) + COLUMN_GAP + columns.amount_width + 2 * PADDING
    width = min(RIGHT - LEFT, max(SMALLEST_TOTALS_WIDTH, natural))
    label_left = RIGHT - width + PADDING
    label_width = width - 2 * PADDING - columns.amount_width - COLUMN_GAP

    def labelled(text: str, amount: int) -> list[_Row]:
        [first, *rest] = sheet.wrap(text, TOTALS_LABEL, label_width)

        def first_row(y: float) -> None:
            sheet.put(first, TOTALS_LABEL, label_left, y)
            sheet.put_right(money(amount), TOTALS_AMOUNT, columns.amount_right, y)

        return [
            _Row(TOTALS_LABEL.leading, first_row),
            *(
                _Row(TOTALS_LABEL.leading, lambda y, row=row: sheet.put(row, TOTALS_LABEL, label_left, y))
                for row in rest
            ),
        ]

    def total(y: float) -> None:
        sheet.block(RIGHT - width, y, width, TOTAL_LABEL.leading, SEA_GREEN)
        sheet.put("Total", TOTAL_LABEL, label_left, y)
        sheet.put_right(money(document.total_cents), TOTAL_AMOUNT, columns.amount_right, y)

    return [
        _space(6),
        *labelled("Subtotal", document.subtotal_cents),
        *labelled(label, document.tax_cents),
        _space(4),
        _Row(TOTAL_LABEL.leading, total),
    ]


def _paginate(
    blocks: Sequence[Sequence[_Row]], *, first_top: float, later_top: float
) -> list[list[tuple[float, _Row]]]:
    """Where each row goes, page by page. A block, which is a line or the totals, starts a
    new page when it won't fit on this one, so it's never split across two (QT27). Only
    a block too tall for any page runs on from one to the next."""
    pages: list[list[tuple[float, _Row]]] = [[]]
    y = first_top
    for block in blocks:
        height = sum(row.height for row in block)
        fits_a_page = height <= BOTTOM - later_top
        if fits_a_page and y + height > BOTTOM:
            pages.append([])
            y = later_top
        for row in block:
            if y + row.height > BOTTOM:
                pages.append([])
                y = later_top
            pages[-1].append((y, row))
            y += row.height
    return pages
