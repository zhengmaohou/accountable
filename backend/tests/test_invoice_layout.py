"""The paper (IN19 to IN22, IN24): an invoice laid out in each of the three designs, as pages of
text, fills, rules, the logo's box and the mark. The PDF and the preview each only draw these."""

import math
import random
import re
from dataclasses import replace
from datetime import date
from itertools import pairwise
from typing import Any

import pytest
from accountable.company import fonts, layout
from accountable.company.layout import Company, Look, PaperLine
from accountable.invoices import paper
from accountable.invoices.paper import Content

DESIGNS = ["classic", "modern", "minimal"]
ACCENT = "#3B4CCA"
WHITE = "#FFFFFF"
INK, MUTED = "#073B4C", "#4A6B76"
HALF_AN_INCH = 36
PAGE_WIDTH, PAGE_HEIGHT = 612, 792

COMPANY = Company(
    name="Plainsong Systems",
    address="48 Orchard Row, Suite 210\nBrooklyn, NY 11201",
    email="accounts@plainsong.example",
    phone="(718) 555-0142",
)
THREE_LINES = (
    PaperLine("Standard license", 2, 48000),
    PaperLine("Annual support plan", 1, 360000),
    PaperLine("Extra user seat", 3, 4950),
)
# The "three lines" case in shared/totals-cases.json, as the backend adds it up.
INVOICE = Content(
    company=COMPANY,
    number="INV-0042",
    issued_on=date(2026, 10, 31),
    due_on=date(2026, 11, 30),
    bill_to="Harbor & Pine\nSam Carter",
    lines=THREE_LINES,
    tax_label="Sales tax",
    tax_rate=8875,
    subtotal_cents=470850,
    tax_cents=41788,
    total_cents=512638,
    paid_cents=0,
    shown="issued",
)


def look(design: str, accent: str = ACCENT, has_logo: bool = True) -> Look:
    return Look(design=design, accent_color=accent, has_logo=has_logo)


def pages_of(design: str, invoice: Content = INVOICE, **looks) -> list[layout.Page]:
    return paper.lay_out(invoice, look(design, **looks))


def items(pages, kind: str) -> list[Any]:
    """The items of one kind, in the order they're drawn. Each kind has places of its own, so they're read loosely."""
    return [item for page in pages for item in page.items if item.kind == kind]


def words(pages) -> list[str]:
    return [item.text for item in items(pages, "text")]


def the(pages, text: str):
    [found] = [item for item in items(pages, "text") if item.text == text]
    return found


def edges(item) -> tuple[float, float]:
    """A text's left and right edges, measured as the layout measures."""
    wide = fonts.width(item.text, item.font, item.size)
    return (item.x - wide, item.x) if item.anchor == "end" else (item.x, item.x + wide)


def corners(mark) -> list[tuple[float, float]]:
    """Where a turned mark's outline reaches."""
    turn = math.radians(mark.degrees)
    return [
        (mark.x + dx * math.cos(turn) - dy * math.sin(turn), mark.y + dx * math.sin(turn) + dy * math.cos(turn))
        for dx in (-mark.width / 2, mark.width / 2)
        for dy in (-mark.height / 2, mark.height / 2)
    ]


@pytest.fixture(params=DESIGNS)
def design(request) -> str:
    return request.param


# What it says (IN19)


def test_three_lines_show_the_backends_own_sums_to_the_cent(design):
    said = words(pages_of(design))
    for figure in ("$960.00", "$3,600.00", "$148.50", "$480.00", "$49.50", "$4,708.50", "$417.88"):
        assert figure in said, figure
    assert said.count("$5,126.38") == 2  # The total, and the balance due.
    assert "Sales tax (8.875%)" in said
    for line in THREE_LINES:
        assert line.description in said


def test_the_number_the_dates_and_who_its_for_are_on_it(design):
    said = words(pages_of(design))
    for text in ("Invoice", "INV-0042", "Oct 31, 2026", "Nov 30, 2026", "Bill to", "Harbor & Pine", "Sam Carter"):
        assert text in said, text
    for text in ("Plainsong Systems", "48 Orchard Row, Suite 210", "Brooklyn, NY 11201"):
        assert text in said, text
    assert {"accounts@plainsong.example", "(718) 555-0142"} <= set(said)
    for heading in ("Description", "Qty", "Unit price", "Amount", "Subtotal", "Total", "Balance due"):
        assert heading in said, heading


def test_everything_comes_in_the_same_order_from_the_top(design):
    pages = pages_of(design)
    order = ["Bill to", "Description", "Standard license", "Extra user seat", "Subtotal", "Total", "Balance due"]
    heights = [the(pages, text).y for text in order]
    assert heights == sorted(heights)
    assert the(pages, "Plainsong Systems").y < the(pages, "Bill to").y
    number, foot = sorted(item.y for item in items(pages, "text") if item.text == "INV-0042")
    assert number < the(pages, "Bill to").y < the(pages, "Balance due").y < foot


def test_money_always_has_its_dollar_sign_its_commas_and_its_cents(design):
    big = replace(INVOICE, lines=(PaperLine("Everything", 1, 123456789),), subtotal_cents=123456789, tax_cents=0)
    assert "$1,234,567.89" in words(pages_of(design, big))
    assert "1,000,000" in words(pages_of(design, replace(INVOICE, lines=(PaperLine("Seats", 1_000_000, 1),))))


def test_a_draft_reads_draft_where_the_number_goes(design):
    said = words(pages_of(design, replace(INVOICE, number=None, shown="draft")))
    assert "Draft" in said
    assert not [text for text in said if "INV-" in text]
    assert {"Oct 31, 2026", "Nov 30, 2026"} <= set(said)


def test_a_blank_tax_label_reads_tax(design):
    assert "Tax (8.875%)" in words(pages_of(design, replace(INVOICE, tax_label=None)))


def test_a_rate_of_nothing_leaves_the_tax_line_out(design):
    untaxed = replace(INVOICE, tax_rate=0, tax_cents=0, total_cents=470850)
    said = words(pages_of(design, untaxed))
    assert not [text for text in said if text.startswith(("Sales tax", "Tax"))]
    assert said.count("$4,708.50") == 3  # The subtotal, the total and the balance due.


def test_what_has_been_paid_shows_only_once_something_is(design):
    assert "Paid" not in words(pages_of(design))

    part_paid = words(pages_of(design, replace(INVOICE, paid_cents=80000, shown="part_paid")))
    assert {"Paid", "$800.00", "$4,326.38"} <= set(part_paid)

    paid = pages_of(design, replace(INVOICE, paid_cents=512638, shown="paid"))
    assert the(paid, "$0.00").y == pytest.approx(the(paid, "Balance due").y, abs=2)  # On the balance due's own line.


def test_a_void_invoice_shows_no_balance_due(design):
    said = words(pages_of(design, replace(INVOICE, shown="void")))
    assert "Balance due" not in said
    assert said.count("$5,126.38") == 1


def test_blank_company_details_are_left_out(design):
    bare = replace(INVOICE, company=Company(name="Plainsong Systems", address=None, email=None, phone=None))
    said = words(pages_of(design, bare))
    assert "Plainsong Systems" in said
    assert not [text for text in said if "Orchard" in text or "@" in text or "555" in text]


def test_an_address_of_more_than_eight_lines_shows_its_first_eight(design):
    long = replace(COMPANY, address="\n".join(f"Address line {number}" for number in range(1, 11)))
    said = words(pages_of(design, replace(INVOICE, company=long)))
    assert [f"Address line {number}" in said for number in (1, 8, 9, 10)] == [True, True, False, False]


def many(mark: str, count: int = 80) -> str:
    """Far more words than fit on a line or two, each one findable on the paper."""
    return " ".join(f"{mark}{number:02d}" for number in range(count))


@pytest.mark.parametrize(
    "mark, most, changed",
    [
        ("Zn", 2, lambda: replace(INVOICE, company=replace(COMPANY, name=many("Zn")))),
        ("Ze", 2, lambda: replace(INVOICE, company=replace(COMPANY, email=many("Ze")))),
        ("Zp", 2, lambda: replace(INVOICE, company=replace(COMPANY, phone=many("Zp")))),
        ("Zt", 3, lambda: replace(INVOICE, tax_label=many("Zt"))),
    ],
    ids=["name", "email", "phone", "tax label"],
)
def test_each_of_the_companys_details_shows_only_so_many_lines_however_long_it_is(design, mark, most, changed):
    pages = pages_of(design, changed())
    lines = [text for text in words(pages) if mark in text]  # Every line of it, wherever its words fall.
    assert 1 <= len(lines) <= most
    assert any(f"{mark}00" in text for text in lines)  # It starts at the start.
    assert not any(f"{mark}79" in text for text in words(pages))  # And is cut short, not run on down the page.
    inside_the_margins(pages)


# The company's details have no longest length, and every preview and PDF lays them out. So however long one
# is, and whatever it's made of, laying it out has to cost about what a short one costs (Security).

MARK = "\u0301"
"""An accent that sits over the letter before it and takes no room of its own, so any number fit on a line."""
LONG_TEXTS = {
    "one unbroken word": "W" * 200_000,
    "a word of letters padded out with marks that take no room": ("W" + MARK * 100) * 100,
    "nothing but marks that take no room": MARK * 200_000,
    "a great many short words": "ab " * 70_000,
    "a great many short lines": "ab\n" * 70_000,
}
A_LITTLE_MORE = 20_000
"""Characters the fonts are asked to measure. A whole invoice with short details costs a few hundred."""


@pytest.fixture
def measured(monkeypatch) -> list[int]:
    """How long each piece of text is that the layout asks the fonts to measure, which is what a long text costs."""
    lengths: list[int] = []
    measure = layout.fonts.width

    def counting(text: str, font: str, size: float) -> float:
        lengths.append(len(text))
        return measure(text, font, size)

    monkeypatch.setattr(layout.fonts, "width", counting)
    return lengths


@pytest.mark.parametrize("long", LONG_TEXTS.values(), ids=LONG_TEXTS.keys())
@pytest.mark.parametrize("detail", ["name", "address", "email", "phone", "tax_label"])
def test_a_detail_of_any_length_costs_about_what_a_short_one_does_to_lay_out(design, measured, detail, long):
    pages_of(design)
    usual = sum(measured)
    measured.clear()
    changed = (
        replace(INVOICE, tax_label=long)
        if detail == "tax_label"
        else replace(INVOICE, company=replace(COMPANY, **{detail: long}))
    )

    pages = pages_of(design, changed)

    assert sum(measured) <= usual + A_LITTLE_MORE
    assert (
        max(len(text) for text in words(pages)) <= layout.MOST_ON_A_LINE
    )  # Nor is a line of it sent on at any length.
    inside_the_margins(pages)


def wrapped_by_measuring_each_line_whole(text: str, font: str, size: float, width: float, most: int | None) -> list:
    """What wrapping means, written the plain way: a line takes each word, or each letter of a word too long for
    it, for as long as the whole line still measures as fitting. The layout must give exactly this, however it gets there."""
    lines, line = [], ""
    for word in text.split():
        if fonts.width(f"{line} {word}".strip(), font, size) <= width:
            line = f"{line} {word}".strip()
            continue
        if line:
            lines.append(line)
        line = ""
        for letter in word:
            if line and fonts.width(line + letter, font, size) > width:
                lines.append(line)
                line = ""
            line += letter
    return [*lines, line][:most] if line else lines[:most]


def awkward_fits() -> list[tuple[str, str, float, float, int | None]]:
    """Texts that sit exactly on a line's edge, where adding widths up a different way would break them elsewhere."""
    ten_ws = 10 * fonts.width("W", "sans", 9.5)
    return [
        # In the mono font at 8 points every letter is 4.8 points, so 105 of them are exactly 504 wide.
        ("x" * 300, "mono", 8, 504, None),
        ("a" * 52 + " " + "b" * 52, "mono", 8, 504, None),
        ("a" * 52 + " " + "b" * 53, "mono", 8, 504, None),
        # A word that fills both lines it may have, then a word small enough for the room its last piece leaves.
        ("W" * 40 + " i", "sans", 9.5, ten_ws + fonts.width("W", "sans", 9.5) - 0.01, 2),
        ("W" * 15 + " i", "sans", 9.5, ten_ws + fonts.width("W", "sans", 9.5) - 0.01, 2),
    ]


def test_lines_break_exactly_where_measuring_each_whole_line_would_break_them():
    letters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,-&()$%'\u00e9\u00fc\u00f1"
    chance = random.Random(20261230)
    cases = awkward_fits()
    for _ in range(60):
        lengths = [chance.choice((1, 2, 3, 5, 8, 13, 40, 90)) for _ in range(chance.randint(0, 30))]
        text = " ".join("".join(chance.choice(letters) for _ in range(length)) for length in lengths)
        font = chance.choice(["sans", "sans-semibold", "mono", "serif"])
        size, width = chance.choice([8, 9.5, 12, 13]), chance.choice([60, 120.5, 220, 250, 318.22, 504])
        cases.append((text, font, size, width, chance.choice([None, None, 2, 3, 8])))
    for text, font, size, width, most in cases:
        expected = wrapped_by_measuring_each_line_whole(text, font, size, width, most)
        assert layout.wrap(text, font, size, width, most) == expected, (text, font, size, width, most)
    assert layout.wrap("x" * 300, "mono", 8, 504) == ["x" * 105, "x" * 105, "x" * 90]


def test_a_long_word_still_breaks_where_the_line_ends_and_shows_its_start(design):
    said = words(pages_of(design, replace(INVOICE, company=replace(COMPANY, email="W" * 5000))))
    lines = [text for text in said if set(text) == {"W"}]
    assert len(lines) == 2  # The most an email shows.
    assert len(lines[0]) == len(lines[1]) > 10  # Each as much as fits, not a letter more or less.


def test_bill_to_keeps_each_of_its_lines_and_the_space_between_them(design):
    lines = ["Harbor & Pine", "Attn: Sam Carter", "", "48 Orchard Row", "Suite 210", "Brooklyn", "NY 11201", "USA"]
    pages = pages_of(design, replace(INVOICE, bill_to="\n".join(lines)))
    heights = [the(pages, line).y for line in lines if line]
    assert heights == sorted(heights)
    steps = [later - earlier for earlier, later in pairwise(heights)]
    assert steps[1] == pytest.approx(2 * steps[0])  # The blank line is still there, as space.


# Marks (IN22)

MARKS = {"paid": ("PAID", "#047A5B"), "overdue": ("OVERDUE", "#D23E62"), "void": ("VOID", "#4A6B76")}


@pytest.mark.parametrize("shown", MARKS)
def test_a_paid_overdue_or_void_invoice_carries_its_mark_in_its_own_color(design, shown):
    pages = pages_of(design, replace(INVOICE, shown=shown, paid_cents=512638 if shown == "paid" else 0))
    [mark] = items(pages, "mark")
    assert (mark.text, mark.color) == MARKS[shown]
    assert (mark.font, mark.size) == ("sans-semibold", 16)
    assert mark.spacing > 0
    assert 0 < abs(mark.degrees) <= 15  # Tilted a little.
    assert mark in pages[0].items


@pytest.mark.parametrize("shown", ["draft", "issued", "part_paid"])
def test_a_draft_an_issued_and_a_part_paid_invoice_carry_no_mark(design, shown):
    assert items(pages_of(design, replace(INVOICE, shown=shown)), "mark") == []


@pytest.mark.parametrize("accent", ["#073B4C", "#437AB2", "#000000"])
def test_a_mark_never_takes_the_accent_color(design, accent):
    [mark] = items(pages_of(design, replace(INVOICE, shown="overdue"), accent=accent), "mark")
    assert mark.color == "#D23E62"


def test_the_mark_is_level_with_bill_to_at_the_right_of_the_page(design):
    pages = pages_of(design, replace(INVOICE, shown="overdue"))
    [mark] = items(pages, "mark")
    assert mark.x > PAGE_WIDTH / 2
    assert the(pages, "Bill to").y - 20 <= mark.y <= the(pages, "Sam Carter").y + 20
    assert the(pages, "Bill to").y < the(pages, "Description").y
    wide = fonts.width(mark.text, mark.font, mark.size) + mark.spacing * (len(mark.text) - 1)
    assert wide < mark.width  # The word fits inside its outline.


# The logo


def test_the_logo_has_a_box_on_the_first_page_and_the_name_still_shows(design):
    pages = pages_of(design, has_logo=True)
    [box] = items(pages, "logo")
    assert box in pages[0].items
    assert box.width > 0 and box.height > 0
    assert box.align in ("left", "center", "right")
    assert "Plainsong Systems" in words(pages)


def test_with_no_logo_the_name_stands_in_its_place(design):
    with_logo, without = pages_of(design, has_logo=True), pages_of(design, has_logo=False)
    assert items(without, "logo") == []
    [box] = items(with_logo, "logo")
    name = the(without, "Plainsong Systems")
    assert name.y <= box.y + box.height + name.size  # Up where the logo would be.
    assert name.y <= the(with_logo, "Plainsong Systems").y


# Fitting the page (IN24)


def inside_the_margins(pages) -> None:
    for page in pages:
        assert (page.width, page.height) == (PAGE_WIDTH, PAGE_HEIGHT)
        for item in page.items:
            if item.kind == "text":
                left, right = edges(item)
                assert HALF_AN_INCH <= left and right <= PAGE_WIDTH - HALF_AN_INCH, item
                assert HALF_AN_INCH <= item.y - item.size * 0.8 and item.y <= PAGE_HEIGHT - HALF_AN_INCH, item
            elif item.kind == "logo":
                assert HALF_AN_INCH <= item.x and item.x + item.width <= PAGE_WIDTH - HALF_AN_INCH, item
                assert HALF_AN_INCH <= item.y and item.y + item.height <= PAGE_HEIGHT - HALF_AN_INCH, item
            elif item.kind == "rule":
                assert HALF_AN_INCH <= min(item.x1, item.x2) and max(item.x1, item.x2) <= PAGE_WIDTH - HALF_AN_INCH
                assert HALF_AN_INCH <= min(item.y1, item.y2) and max(item.y1, item.y2) <= PAGE_HEIGHT - HALF_AN_INCH
            elif item.kind == "mark":
                for x, y in corners(item):
                    assert HALF_AN_INCH <= x <= PAGE_WIDTH - HALF_AN_INCH, item
                    assert HALF_AN_INCH <= y <= PAGE_HEIGHT - HALF_AN_INCH, item
            else:
                assert item.kind == "fill"
                assert 0 <= item.x and item.x + item.width <= PAGE_WIDTH, item
                assert 0 <= item.y and item.y + item.height <= PAGE_HEIGHT, item


AWKWARD = {
    "as issued": INVOICE,
    "overdue and part paid": replace(INVOICE, shown="overdue", paid_cents=80000),
    "a hundred lines": replace(INVOICE, lines=tuple(PaperLine(f"Seat {n}", n + 1, 4950) for n in range(100))),
    "a word too long for its column": replace(INVOICE, lines=(PaperLine("x" * 200, 1, 100),)),
    "long words everywhere": replace(
        INVOICE,
        company=Company("W" * 120, "\n".join(["M" * 150] * 8), "e" * 150 + "@plainsong.example", "5" * 150),
        bill_to="\n".join(["B" * 62] * 8),
        tax_label="T" * 200,
        number="ABCDEFGHIJ-123456789",
    ),
    "the largest amounts": replace(
        INVOICE,
        lines=(PaperLine("Everything", 1_000_000, 100_000_000_000_000),),
        subtotal_cents=100_000_000_000_000,
        tax_cents=100_000_000_000_000,
        total_cents=200_000_000_000_000,
        tax_rate=100_000,
    ),
    "a character the fonts lack": replace(
        INVOICE, bill_to="Harbor \U0001f600 Pine", lines=(PaperLine("Setup \u4e2d", 1, 1),)
    ),
}


@pytest.mark.parametrize("case", AWKWARD)
@pytest.mark.parametrize("has_logo", [True, False], ids=["with a logo", "without"])
def test_every_item_is_inside_the_page_and_its_margins(design, case, has_logo):
    inside_the_margins(pages_of(design, AWKWARD[case], has_logo=has_logo))


@pytest.mark.parametrize("case", AWKWARD)
def test_no_text_is_smaller_than_8_points_and_every_font_is_one_the_pdf_carries(design, case):
    for item in items(pages_of(design, AWKWARD[case]), "text"):
        assert item.size >= 8, item
        assert item.font in fonts.FILES, item
        assert re.fullmatch(r"#[0-9A-F]{6}", item.color), item
        assert item.anchor in ("start", "end"), item
        assert item.text == item.text.strip() != "", item


def test_a_word_too_long_for_its_column_breaks_and_loses_nothing(design):
    pages = pages_of(design, AWKWARD["a word too long for its column"])
    pieces = [text for text in words(pages) if set(text) == {"x"}]
    assert len(pieces) > 1
    assert sum(len(piece) for piece in pieces) == 200


def test_text_too_long_for_its_place_wraps_between_words(design):
    wordy = "Data migration from the old system, checked line by line and signed off by the customer in writing"
    pages = pages_of(design, replace(INVOICE, lines=(PaperLine(wordy, 1, 100),)))
    column, top, bottom = the(pages, "Description").x, the(pages, "Description").y, the(pages, "Subtotal").y
    pieces = [item.text for item in items(pages, "text") if item.x == column and top < item.y < bottom]
    assert len(pieces) > 1
    assert " ".join(pieces) == wordy


def test_the_numbers_stay_clear_of_each_other_at_the_largest_amounts(design):
    pages = pages_of(design, AWKWARD["the largest amounts"])
    description = the(pages, "Everything")
    row = [item for item in items(pages, "text") if item.y == description.y]
    assert [item.text for item in row] == [
        "Everything",
        "1,000,000",
        "$1,000,000,000,000.00",
        "$1,000,000,000,000,000,000.00",
    ]
    for one, next_one in pairwise(row):
        assert edges(one)[1] < edges(next_one)[0]


# More than one page (IN24)


@pytest.fixture(scope="module")
def hundred_lines() -> dict[str, list[layout.Page]]:
    """Laid out once for each design, since the tests only read the pages."""
    return {name: pages_of(name, AWKWARD["a hundred lines"]) for name in DESIGNS}


def test_a_hundred_lines_run_onto_further_pages_in_order(design, hundred_lines):
    pages = hundred_lines[design]
    assert len(pages) >= 3
    seats = [text for text in words(pages) if text.startswith("Seat ")]
    assert seats == [f"Seat {number}" for number in range(100)]


def test_the_column_headings_repeat_at_the_top_of_each_page(design, hundred_lines):
    for page in hundred_lines[design]:
        said = [item for item in page.items if item.kind == "text"]
        headings = [item for item in said if item.text in ("Description", "Qty", "Unit price", "Amount")]
        assert len(headings) == 4
        lines = [item.y for item in said if item.text.startswith("Seat ")]
        assert all(heading.y < min(lines, default=PAGE_HEIGHT) for heading in headings)


def test_the_totals_stay_together_after_the_last_line(design, hundred_lines):
    pages = hundred_lines[design]
    last = pages[-1]
    said = {item.text: item.y for item in last.items if item.kind == "text"}
    assert {"Subtotal", "Total", "Balance due"} <= set(said)
    assert said.get("Seat 99", 0) < said["Subtotal"] < said["Total"] < said["Balance due"]
    for page in pages[:-1]:
        assert not {"Subtotal", "Total", "Balance due"} & {item.text for item in page.items if item.kind == "text"}


def test_each_page_is_numbered_at_its_foot_with_the_invoices_number(design, hundred_lines):
    pages = hundred_lines[design]
    for number, page in enumerate(pages, start=1):
        said = [item for item in page.items if item.kind == "text"]
        foot = [item for item in said if item.text == f"Page {number} of {len(pages)}"]
        assert len(foot) == 1
        assert foot[0].y == max(item.y for item in said)
        assert [item.text for item in said if item.y == foot[0].y] == ["INV-0042", foot[0].text]


def test_one_page_is_page_1_of_1_and_a_drafts_foot_says_draft(design):
    assert "Page 1 of 1" in words(pages_of(design))
    draft = pages_of(design, replace(INVOICE, number=None, shown="draft"))
    assert words(draft).count("Draft") == 2


def test_the_mark_and_the_logo_are_on_the_first_page_only(design):
    pages = pages_of(design, replace(AWKWARD["a hundred lines"], shown="paid", paid_cents=512638))
    assert [len([item for item in page.items if item.kind in ("mark", "logo")]) for page in pages][:2] == [2, 0]
    assert len(items(pages, "mark")) == len(items(pages, "logo")) == 1


# Plain text (IN24)


def test_markup_stays_exactly_as_typed(design):
    typed = replace(
        INVOICE,
        company=replace(COMPANY, name="<i>Plainsong</i> & Co", address="<script>alert(1)</script>"),
        bill_to="<b>Harbor</b> & Pine\n{{ contact }}",
        lines=(PaperLine("<b>Setup</b> &amp; **training**", 1, 100),),
        tax_label="<u>VAT</u>",
    )
    said = words(pages_of(design, typed))
    for text in (
        "<i>Plainsong</i> & Co",
        "<script>alert(1)</script>",
        "<b>Harbor</b> & Pine",
        "{{ contact }}",
        "<b>Setup</b> &amp; **training**",
        "<u>VAT</u> (8.875%)",
    ):
        assert text in said, text


# The three designs (IN21)


def test_every_page_starts_as_white_paper(design, hundred_lines):
    for page in hundred_lines[design]:
        first: Any = page.items[0]
        assert (first.kind, first.color) == ("fill", WHITE)
        assert (first.x, first.y, first.width, first.height) == (0, 0, PAGE_WIDTH, PAGE_HEIGHT)


def test_classic_is_a_letterhead_with_invoice_in_serif_in_the_accent_color():
    pages = pages_of("classic", replace(INVOICE, paid_cents=80000, shown="part_paid"))
    invoice = the(pages, "Invoice")
    assert (invoice.font, invoice.size, invoice.color, invoice.anchor) == ("serif", 28, ACCENT, "end")
    [box] = items(pages, "logo")
    assert (box.align, box.x) == ("left", the(pages, "Plainsong Systems").x)
    assert box.y < the(pages, "Plainsong Systems").y
    for heading in ("Description", "Qty", "Unit price", "Amount"):
        assert the(pages, heading).color == ACCENT
    assert the(pages, "$4,326.38").color == ACCENT
    rules = items(pages, "rule")
    assert len(rules) >= len(THREE_LINES)
    assert [fill for fill in items(pages, "fill") if fill.color != WHITE] == []


def test_modern_has_a_band_of_the_accent_color_edge_to_edge_with_white_on_it():
    pages = pages_of("modern", replace(INVOICE, paid_cents=80000, shown="part_paid"))
    assert pages[0].items[1].kind == "fill"  # Drawn straight after the paper, under everything else.
    band = items(pages, "fill")[1]
    assert (band.color, band.x, band.y, band.width) == (ACCENT, 0, 0, PAGE_WIDTH)
    for text in ("Invoice", "Plainsong Systems"):
        on_band = the(pages, text)
        assert on_band.color == WHITE
        assert band.y < on_band.y < band.y + band.height
    assert (the(pages, "Invoice").font, the(pages, "Invoice").size) == ("sans-semibold", 28)

    [box] = items(pages, "logo")
    tiles = [fill for fill in items(pages[:1], "fill")[1:] if fill.color == WHITE]
    assert [tile for tile in tiles if tile.x <= box.x and box.x + box.width <= tile.x + tile.width]

    accent_fills = [fill for fill in items(pages, "fill") if fill.color == ACCENT]

    def filled_behind(text: str) -> bool:
        item = the(pages, text)
        return item.color == WHITE and any(
            fill.y <= item.y <= fill.y + fill.height and fill is not band for fill in accent_fills
        )

    assert all(filled_behind(heading) for heading in ("Description", "Qty", "Unit price", "Amount"))
    assert filled_behind("Balance due") and filled_behind("$4,326.38")


def test_modern_with_no_logo_has_no_tile():
    pages = pages_of("modern", has_logo=False)
    assert [fill for fill in items(pages, "fill")[1:] if fill.color == WHITE] == []


def test_minimal_has_no_fills_and_no_rules_and_the_accent_only_on_labels_and_the_balance_due():
    pages = pages_of("minimal", replace(INVOICE, paid_cents=80000, shown="part_paid"))
    assert len(items(pages, "fill")) == len(pages)  # Only the white paper itself.
    assert items(pages, "rule") == []
    invoice = the(pages, "Invoice")
    assert (invoice.font, invoice.size, invoice.anchor) == ("sans-semibold", 36, "start")
    assert invoice.color != ACCENT
    [box] = items(pages, "logo")
    assert box.align == "right"
    assert box.x > invoice.x

    in_accent = {item.text for item in items(pages, "text") if item.color == ACCENT}
    assert {"Bill to", "Description", "Qty", "Unit price", "Amount", "Balance due", "$4,326.38"} <= in_accent
    assert not in_accent & {
        "Invoice",
        "INV-0042",
        "Plainsong Systems",
        "Harbor & Pine",
        "$5,126.38",
        "Standard license",
    }


def test_minimal_has_wider_margins_than_the_others():
    def left_edge(design: str) -> float:
        return min(edges(item)[0] for item in items(pages_of(design), "text"))

    assert left_edge("minimal") > left_edge("classic") == left_edge("modern")


@pytest.mark.parametrize("accent", ["#073B4C", "#437AB2"])
def test_the_accent_color_is_whatever_the_settings_say(design, accent):
    pages = pages_of(design, accent=accent)
    colors = {item.color for item in items(pages, "text")} | {item.color for item in items(pages, "fill")}
    assert accent in colors
    assert ACCENT not in colors


def test_the_same_invoice_and_look_always_give_the_same_pages(design):
    assert pages_of(design) == pages_of(design)
    assert pages_of(design, AWKWARD["long words everywhere"]) == pages_of(design, AWKWARD["long words everywhere"])


def test_a_design_that_isnt_one_of_the_three_is_refused():
    with pytest.raises(KeyError):
        pages_of("fancy")


# The fonts


def test_the_five_fonts_and_their_licences_are_with_the_code():
    assert set(fonts.FILES) == {"sans", "sans-semibold", "serif", "mono", "mono-medium"}
    for file in fonts.FILES.values():
        assert (fonts.FOLDER / file).read_bytes()[:4] == b"\x00\x01\x00\x00", file  # A TrueType file.
    for family in ("InstrumentSans", "InstrumentSerif", "JetBrainsMono"):
        assert "SIL Open Font License" in (fonts.FOLDER / f"{family}-OFL.txt").read_text(encoding="utf-8")


def test_text_is_measured_with_the_fonts_own_figures():
    assert fonts.width("", "sans", 9.5) == 0
    assert fonts.width("$1,234,567.89", "mono", 9.5) == pytest.approx(13 * 5.7)  # Every figure is as wide as the next.
    assert fonts.width("Invoice", "serif", 28) == pytest.approx(2 * fonts.width("Invoice", "serif", 14))
    assert fonts.width("Plainsong", "sans-semibold", 12) > fonts.width("Plainsong", "sans", 12)
