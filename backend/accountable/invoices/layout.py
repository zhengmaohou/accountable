"""The paper: an invoice laid out in one of the three designs, as pages of text, fills, rules,
the logo's box and the mark, each with its place in points (IN19 to IN22, IN24).

Everything that decides how an invoice looks is here. pdf.py and the frontend's Paper.tsx
each only draw what this returns, so the preview and the PDF break their lines and pages in
the same places and can't drift apart (IN20). It reads no database and no clock: what the
paper says, the look and whether there's a logo all arrive as arguments.

Places are measured from the page's top left, with y going down. A text's y is its baseline.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date

from accountable.company import tax
from accountable.company.schemas import rate_text
from accountable.invoices import fonts
from accountable.invoices.schemas import money
from accountable.months import LABELS as MONTHS

# US Letter, 8.5 by 11 inches.
PAGE_WIDTH, PAGE_HEIGHT = 612, 792

# The brand's light values, in both modes, because white paper is what the customer gets.
WHITE, INK, MUTED, RULE = "#FFFFFF", "#073B4C", "#4A6B76", "#CDD8DB"
# Each mark has a color of its own, whatever the accent color, all dark enough to read on white (IN22).
MARKS = {"paid": ("PAID", "#047A5B"), "overdue": ("OVERDUE", "#D23E62"), "void": ("VOID", "#4A6B76")}

BODY, LABEL = 9.5, 8
LEADING = 13
"""From one line of body text to the next."""
FOOT = PAGE_HEIGHT - 42
"""The baseline of each page's foot, which keeps it inside the half-inch margin."""
BOTTOM = FOOT - 22
"""Nothing but the foot goes below this."""
GAP = 14
"""Between the columns of figures."""


@dataclass(frozen=True)
class Text:
    x: float
    y: float
    text: str
    font: str
    size: float
    color: str
    anchor: str = "start"
    """start, or end for text set from the right, which keeps its right edge at x."""
    kind: str = "text"


@dataclass(frozen=True)
class Fill:
    x: float
    y: float
    width: float
    height: float
    color: str
    radius: float = 0
    kind: str = "fill"


@dataclass(frozen=True)
class Rule:
    x1: float
    y1: float
    x2: float
    y2: float
    width: float
    color: str
    kind: str = "rule"


@dataclass(frozen=True)
class LogoBox:
    """Where the logo goes. Each drawer fits the picture inside it, with its shape kept, at the side align says."""

    x: float
    y: float
    width: float
    height: float
    align: str
    kind: str = "logo"


@dataclass(frozen=True)
class Mark:
    """PAID, OVERDUE or VOID: a rounded outline with its word centered, turned about its center at x, y."""

    text: str
    x: float
    y: float
    width: float
    height: float
    radius: float
    degrees: float
    font: str
    size: float
    spacing: float
    """Between the word's letters, which are spaced capitals."""
    stroke: float
    """How thick the outline is."""
    color: str
    kind: str = "mark"


Item = Text | Fill | Rule | LogoBox | Mark


@dataclass(frozen=True)
class Page:
    width: float
    height: float
    items: tuple[Item, ...]
    """In the order they're drawn."""


@dataclass(frozen=True)
class Company:
    name: str | None
    address: str | None
    email: str | None
    phone: str | None


@dataclass(frozen=True)
class PaperLine:
    description: str
    quantity: int
    unit_price_cents: int


@dataclass(frozen=True)
class Content:
    """What an invoice's paper says. A draft's is how it would read if issued today (IN19)."""

    company: Company
    number: str | None
    """None on a draft, which reads Draft where the number goes."""
    issued_on: date
    due_on: date
    bill_to: str
    lines: Sequence[PaperLine]
    tax_label: str | None
    tax_rate: int
    """Thousandths of a percent."""
    subtotal_cents: int
    tax_cents: int
    total_cents: int
    paid_cents: int
    shown: str
    """What the invoice shows as (IN2), which decides its mark."""


@dataclass(frozen=True)
class Look:
    """How the company's invoices look, from the settings (B18)."""

    design: str
    accent_color: str
    has_logo: bool


def day(value: date) -> str:
    """Oct 31, 2026."""
    return f"{MONTHS[value.month - 1]} {value.day}, {value.year}"


ADDRESS_LINES = 8
"""The most lines of the company's address the paper shows (IN19)."""
MOST_ON_A_LINE = 500
"""More characters than a line of the page can show, even of its narrowest letters at its smallest size.

The company's details have no longest length, and every preview and PDF lays them out, so this is what
keeps a long one from costing more than a short one: no more of it is looked at than the lines it may
take up could hold, and no line of it is longer than this.
"""


def _units(text: str, font: str) -> float:
    """How wide the text is in thousandths of its size, which is how a font gives its letters' widths.

    Widths are added up in these and turned into points once, as the fonts' own measuring does, so a line
    built up word by word breaks exactly where measuring it whole would break it.
    """
    return fonts.width(text, font, 1000)


def _points(units: float, size: float) -> float:
    return 0.001 * size * units


def _break(word: str, font: str, size: float, width: float, most: int | None = None) -> list[str]:
    """A word too long for its place, in pieces that each fit, and no more of them than most.

    Each letter is measured once and the widths added up, which the fonts' own figures allow, since the
    paper has no kerning. Measuring the piece so far again for every letter costs the square of its
    length when the letters take no room, as accents over a letter don't.
    """
    pieces, start, taken = [], 0, 0.0
    for at, letter in enumerate(word):
        letter_units = _units(letter, font)
        full = _points(taken + letter_units, size) > width or at - start == MOST_ON_A_LINE
        if at > start and full:
            pieces.append(word[start:at])
            if len(pieces) == most:
                return pieces
            start, taken = at, 0.0
        taken += letter_units
    return [*pieces, word[start:]]


def wrap(text: str, font: str, size: float, width: float, most: int | None = None) -> list[str]:
    """One typed line as the lines that fit its place, broken between words where it can be.

    Settings such as the address have no longest length, so most keeps what a field can take up, and the
    work stops there too: each word is measured once, and nothing is laid out past the last line shown.
    """
    if most is not None:
        text = text[: most * MOST_ON_A_LINE]
    space = _units(" ", font)
    lines: list[str] = []
    line: list[str] = []
    taken = 0.0
    for word in text.split():
        if most is not None and len(lines) >= most:
            break
        word_units = _units(word, font)
        if line and _points(taken + space + word_units, size) <= width:
            line.append(word)
            taken += space + word_units
            continue
        if line:
            lines.append(" ".join(line))
        if _points(word_units, size) <= width:
            line, taken = [word], word_units
            continue
        left = None if most is None else most - len(lines)
        *whole, last = pieces = _break(word, font, size, width, left)
        if sum(len(piece) for piece in pieces) < len(word):
            # The word alone fills every line that's left, so nothing after it shows.
            lines.extend(pieces)
            line = []
            break
        lines.extend(whole)
        line, taken = [last], _units(last, font)
    if line:
        lines.append(" ".join(line))
    return [shown[:MOST_ON_A_LINE] for shown in lines[:most]]


@dataclass(frozen=True)
class Columns:
    """Where the table's columns are: the description's left edge and width, and each figure's right edge."""

    description: float
    description_width: float
    quantity: float
    price: float
    amount: float


def _figures(line: PaperLine) -> tuple[str, str, str]:
    amount = tax.line_amount(line.quantity, line.unit_price_cents)
    return f"{line.quantity:,}", money(line.unit_price_cents), money(amount)


def _columns(left: float, right: float, lines: Sequence[PaperLine]) -> Columns:
    """Each column of figures is as wide as its widest figure, so none can run into the next."""
    widest = [fonts.width(heading, "sans-semibold", LABEL) for heading in ("Qty", "Unit price", "Amount")]
    for line in lines:
        for column, figure in enumerate(_figures(line)):
            widest[column] = max(widest[column], fonts.width(figure, "mono", BODY))
    quantity_width, price_width, amount_width = (max(least, wide) for least, wide in zip((30, 64, 64), widest))
    price = right - amount_width - GAP
    quantity = price - price_width - GAP
    return Columns(left, quantity - quantity_width - GAP - left, quantity, price, right)


class _Design:
    """What the three designs share: what goes on the paper, in what order, and how it runs onto further pages.

    Each design says where its own header goes, how its table and its balance due are
    dressed, and where it uses the accent color (IN21).
    """

    margin: float = 54
    inset: float = 0
    """How far the table's text sits inside its own edges."""
    row_padding: float = 11

    def __init__(self, content: Content, look: Look):
        self.content, self.look, self.accent = content, look, look.accent_color
        self.left, self.right = self.margin, PAGE_WIDTH - self.margin
        self.columns = _columns(self.left + self.inset, self.right - self.inset, content.lines)
        self.pages: list[list[Item]] = []
        self.new_page()

    # Putting things on the page

    def new_page(self) -> float:
        """Starts a page as white paper, so neither drawer supplies a color of its own. Returns where it starts."""
        self.items: list[Item] = [Fill(0, 0, PAGE_WIDTH, PAGE_HEIGHT, WHITE)]
        self.pages.append(self.items)
        return self.margin

    def text(
        self,
        x: float,
        y: float,
        text: str,
        font: str = "sans",
        size: float = BODY,
        color: str = INK,
        anchor: str = "start",
    ) -> None:
        self.items.append(Text(round(x, 2), round(y, 2), text, font, size, color, anchor))

    def stack(
        self,
        x: float,
        y: float,
        lines: Sequence[str],
        leading: float = LEADING,
        *,
        font: str = "sans",
        size: float = BODY,
        color: str = INK,
        anchor: str = "start",
    ) -> float:
        """Lines one under another from this baseline. Returns the baseline the next line would take."""
        for line in lines:
            self.text(x, y, line, font, size, color, anchor)
            y += leading
        return y

    @property
    def label_color(self) -> str:
        return MUTED

    # The company, the number and the dates

    def name(self, width: float) -> list[str]:
        return wrap(self.content.company.name or "", "sans-semibold", 12, width, most=2)

    def details(self, x: float, y: float, width: float) -> float:
        """The company's address, email and phone, leaving out any that are blank. The address shows eight lines at most."""
        company = self.content.company
        address: list[str] = []
        for typed in (company.address or "")[: ADDRESS_LINES * MOST_ON_A_LINE].split("\n"):
            if len(address) == ADDRESS_LINES:
                break
            address.extend(wrap(typed, "sans", BODY, width, most=ADDRESS_LINES - len(address)))
        lines = [
            *address,
            *wrap(company.email or "", "sans", BODY, width, most=2),
            *wrap(company.phone or "", "sans", BODY, width, most=2),
        ]
        return self.stack(x, y, lines, color=MUTED)

    def company(self, x: float, y: float, width: float) -> float:
        """The name over the details, from this top. Returns the baseline the next line would take."""
        y = self.stack(x, y + 12, self.name(width), leading=15, font="sans-semibold", size=12)
        return self.details(x, y, width)

    def number(self) -> str:
        return self.content.number or "Draft"

    def dates(self, right: float, y: float) -> float:
        """The issue date and the due date, each beside its label, set from the right."""
        for label, value in (("Issued", self.content.issued_on), ("Due", self.content.due_on)):
            self.text(right - 84, y, label, "sans-semibold", LABEL, self.label_color, "end")
            self.text(right, y, day(value), "mono", anchor="end")
            y += 15
        return y

    def head(self) -> float:
        """The top of the first page. Returns the baseline for Bill to."""
        raise NotImplementedError

    # Bill to and the mark

    def bill_to(self, y: float) -> float:
        self.text(self.left, y, "Bill to", "sans-semibold", LABEL, self.label_color)
        self.mark(y + 22)
        width = self.right - self.left - 190
        line = y + 15
        for typed in self.content.bill_to.split("\n"):
            # A line left blank is still there, as space.
            line = self.stack(self.left, line, wrap(typed, "sans", BODY, width)) if typed.strip() else line + LEADING
        return max(line, y + 56) + 12

    def mark(self, y: float) -> None:
        """PAID, OVERDUE or VOID, level with Bill to at the right of the first page (IN22)."""
        if self.content.shown not in MARKS:
            return
        word, color = MARKS[self.content.shown]
        spacing = 2
        width = fonts.width(word, "sans-semibold", 16) + spacing * (len(word) - 1) + 28
        x = round(self.right - width / 2 - 10, 2)
        self.items.append(Mark(word, x, y, round(width, 2), 34, 6, -8, "sans-semibold", 16, spacing, 1.5, color))

    # The lines

    def heading_texts(self, y: float, color: str) -> None:
        self.text(self.columns.description, y, "Description", "sans-semibold", LABEL, color)
        for heading, right in (
            ("Qty", self.columns.quantity),
            ("Unit price", self.columns.price),
            ("Amount", self.columns.amount),
        ):
            self.text(right, y, heading, "sans-semibold", LABEL, color, "end")

    def headings(self, y: float) -> float:
        """The column headings, from this top. Returns the top of the first row."""
        raise NotImplementedError

    def after_row(self, y: float) -> float:
        """What parts one row from the next. Returns the top of the next row."""
        return y

    def row(self, y: float, described: Sequence[str], line: PaperLine) -> None:
        base = y + self.row_padding + 5
        self.stack(self.columns.description, base, described)
        for figure, right in zip(_figures(line), (self.columns.quantity, self.columns.price, self.columns.amount)):
            self.text(right, base, figure, "mono", anchor="end")

    def lines(self, y: float) -> float:
        """Every line, onto as many pages as they need, with the headings at the top of each (IN24)."""
        y = self.headings(y)
        for line in self.content.lines:
            described = wrap(line.description, "sans", BODY, self.columns.description_width)
            height = len(described) * LEADING + self.row_padding
            if y + height > BOTTOM:
                y = self.headings(self.new_page())
            self.row(y, described, line)
            y = self.after_row(y + height)
        return y

    # The sums

    def sums(self) -> list[tuple[str, str]]:
        """Each sum's label and figure, down to the total. A rate of 0% leaves the tax out, and what's been
        paid shows only once something has (IN19)."""
        content = self.content
        rows = [("Subtotal", money(content.subtotal_cents))]
        if content.tax_rate:
            rows.append((f"{content.tax_label or 'Tax'} ({rate_text(content.tax_rate)}%)", money(content.tax_cents)))
        rows.append(("Total", money(content.total_cents)))
        if content.paid_cents:
            rows.append(("Paid", money(content.paid_cents)))
        return rows

    def balance(self) -> str | None:
        """What's still owed. A void invoice owes nothing, and says nothing about it."""
        if self.content.shown == "void":
            return None
        return money(self.content.total_cents - self.content.paid_cents)

    def balance_due(self, y: float, label_right: float, figure: str) -> None:
        """The balance due, from this top, in the design's own dress."""
        raise NotImplementedError

    def totals(self, y: float) -> None:
        """The sums, kept together after the last line, on a further page if they don't fit here."""
        figure_right = self.right - self.inset
        figures = [fonts.width(figure, "mono", BODY) for _label, figure in self.sums()]
        balance = self.balance()
        if balance:
            figures.append(fonts.width(balance, "mono-medium", 13))
        label_right = figure_right - max(figures) - 18
        rows = [
            (wrap(label, "sans", BODY, min(220, label_right - self.left), most=3), figure)
            for label, figure in self.sums()
        ]
        height = 20 + sum(len(label) * LEADING + 6 for label, _figure in rows) + 44
        if y + height > BOTTOM:
            y = self.headings(self.new_page())
        y += 20
        for label, figure in rows:
            total = label == ["Total"]
            self.stack(
                label_right,
                y,
                label,
                font="sans-semibold" if total else "sans",
                color=INK if total else MUTED,
                anchor="end",
            )
            self.text(figure_right, y, figure, "mono-medium" if total else "mono", anchor="end")
            y += len(label) * LEADING + 6
        if balance:
            self.balance_due(y, label_right, balance)

    def foots(self) -> None:
        """The invoice's number and the page's own, at the foot of every page."""
        for number, items in enumerate(self.pages, start=1):
            items.append(Text(self.left, FOOT, self.number(), "sans", LABEL, MUTED))
            items.append(Text(self.right, FOOT, f"Page {number} of {len(self.pages)}", "sans", LABEL, MUTED, "end"))

    def lay_out(self) -> list[Page]:
        self.totals(self.lines(self.bill_to(self.head())))
        self.foots()
        return [Page(PAGE_WIDTH, PAGE_HEIGHT, tuple(items)) for items in self.pages]


class _Classic(_Design):
    """A letterhead: the logo over the company's details, and Invoice in Instrument Serif in the accent color."""

    def head(self) -> float:
        top = self.margin
        if self.look.has_logo:
            self.items.append(LogoBox(self.left, top, 180, 44, "left"))
            top += 54
        left = self.company(self.left, top, 250)
        self.text(self.right, self.margin + 24, "Invoice", "serif", 28, self.accent, "end")
        self.text(self.right, self.margin + 44, self.number(), "mono", anchor="end")
        right = self.dates(self.right, self.margin + 62)
        return max(left, right) + 22

    def headings(self, y: float) -> float:
        self.heading_texts(y + 10, self.accent)
        self.items.append(Rule(self.left, y + 16, self.right, y + 16, 0.75, self.accent))
        return y + 16

    def after_row(self, y: float) -> float:
        self.items.append(Rule(self.left, y, self.right, y, 0.5, RULE))
        return y

    def balance_due(self, y: float, label_right: float, figure: str) -> None:
        self.items.append(Rule(label_right - 120, y + 2, self.right, y + 2, 0.5, RULE))
        self.text(label_right, y + 22, "Balance due", "sans-semibold", BODY, self.accent, "end")
        self.text(self.right, y + 22, figure, "mono-medium", 13, self.accent, "end")


class _Modern(_Design):
    """A band in the accent color across the top, edge to edge, and fills under white text where the others have rules."""

    inset = 8
    band = 100

    def head(self) -> float:
        self.items.append(Fill(0, 0, PAGE_WIDTH, self.band, self.accent))
        x = self.left
        if self.look.has_logo:
            # The logo sits on a white tile, so any logo reads on any accent color.
            self.items.append(Fill(self.left, 30, 140, 40, WHITE, 5))
            self.items.append(LogoBox(self.left + 6, 36, 128, 28, "center"))
            x += 154
        name = self.name(self.right - 130 - x)
        self.stack(x, 61.5 - len(name) * 7.5, name, leading=15, font="sans-semibold", size=12, color=WHITE)
        self.text(self.right, 62, "Invoice", "sans-semibold", 28, WHITE, "end")
        top = self.band + 26
        left = self.details(self.left, top, 250)
        self.text(self.right, top, self.number(), "mono", anchor="end")
        right = self.dates(self.right, top + 18)
        return max(left, right) + 22

    def headings(self, y: float) -> float:
        self.items.append(Fill(self.left, y, self.right - self.left, 22, self.accent, 3))
        self.heading_texts(y + 14.5, WHITE)
        return y + 22

    def after_row(self, y: float) -> float:
        self.items.append(Rule(self.left, y, self.right, y, 0.5, RULE))
        return y

    def balance_due(self, y: float, label_right: float, figure: str) -> None:
        left = label_right - fonts.width("Balance due", "sans-semibold", BODY) - 12
        self.items.append(Fill(round(left, 2), y + 4, round(self.right - left, 2), 30, self.accent, 4))
        self.text(label_right, y + 23, "Balance due", "sans-semibold", BODY, WHITE, "end")
        self.text(self.right - self.inset, y + 24, figure, "mono-medium", 13, WHITE, "end")


class _Minimal(_Design):
    """No fills and no rules: wide margins, space between the rows, and the accent color only on the labels
    and the balance due."""

    margin = 72
    row_padding = 16

    @property
    def label_color(self) -> str:
        return self.accent

    def head(self) -> float:
        top = self.margin
        self.text(self.left, top + 30, "Invoice", "sans-semibold", 36)
        self.text(self.left, top + 54, self.number(), "mono-medium", 13)
        if self.look.has_logo:
            self.items.append(LogoBox(self.right - 130, top, 130, 34, "right"))
            left = self.company(self.left, top + 82, 250)
        else:
            # With no logo, the name stands in its place.
            self.stack(self.right, top + 12, self.name(200), leading=15, font="sans-semibold", size=12, anchor="end")
            left = self.details(self.left, top + 94, 250)
        right = self.dates(self.right, top + 94)
        return max(left, right) + 26

    def headings(self, y: float) -> float:
        self.heading_texts(y + 10, self.accent)
        return y + 12

    def balance_due(self, y: float, label_right: float, figure: str) -> None:
        self.text(label_right, y + 24, "Balance due", "sans-semibold", BODY, self.accent, "end")
        self.text(self.right, y + 24, figure, "mono-medium", 13, self.accent, "end")


DESIGNS: dict[str, type[_Design]] = {"classic": _Classic, "modern": _Modern, "minimal": _Minimal}


def lay_out(content: Content, look: Look) -> list[Page]:
    """The invoice's pages in the look given. The same invoice and look always give the same pages."""
    return DESIGNS[look.design](content, look).lay_out()
