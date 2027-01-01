"""What the quote's and the invoice's PDFs contain today, written down before the two are
refactored, and read back from the file a customer gets.

pdfs_characterized/ has one PDF of each kind in full: every text and shape in the order it's
drawn, with its place, font, size and color. The tests after those are about what a PDF says
in the cases where one differs from another, and where a quote's differs from an invoice's.
If a PDF is meant to change, change its list to what the failure shows.
"""

from datetime import date
from pathlib import Path

import pytest
from accountable import db
from characterization import INVOICES, QUOTES, Desk, Item, Pdf, logo, refusal

LISTS = Path(__file__).parent / "pdfs_characterized"
DESIGNS = ["classic", "modern", "minimal"]
A_SHIFT = 0.5
"""In points. Less than this, nobody would see, and the lists are rounded to a tenth."""

ITEMS = (
    Item("Standard license, per user per year", "One named user, with every module and updates.", 40, 48000),
    Item("Annual support plan", "Email and phone support on weekdays, 9 to 5.", 1, 360000),
    Item("Extra user seat, per month", None, 24, 4950),
)
SETUP = Item("Setup", None, 1, 10000)


@pytest.fixture
def desk(api, make) -> Desk:
    return Desk(api, make)


def parted(line: str) -> tuple[str, list[float], str]:
    """A line of a list as its kind, its places, and its looks with its words."""
    drawn, bar, text = line.partition(" | ")
    kind, *rest = drawn.split()
    how_many = 2 if kind == "text" else 4
    return kind, [float(place) for place in rest[:how_many]], " ".join(rest[how_many:]) + bar + text


def same_as_listed(pdf: Pdf, name: str) -> None:
    [page] = pdf.pages
    drawn = [str(mark) for mark in page]
    listed = (LISTS / f"{name}.txt").read_text(encoding="utf-8").splitlines()
    shown = "\n".join(drawn)
    assert [parted(line)[::2] for line in drawn] == [parted(line)[::2] for line in listed], shown
    for now, then in zip(drawn, listed, strict=True):
        assert parted(now)[1] == pytest.approx(parted(then)[1], abs=A_SHIFT), f"{now}\nwas\n{then}"


def after(pdf: Pdf, words: str) -> list[str]:
    """What a one-page PDF says from these words on."""
    said = pdf.said()
    return said[said.index(words) :]


# One of each in full


def test_everything_on_a_quotes_pdf(desk):
    same_as_listed(desk.pdf(QUOTES, desk.send(desk.quote_of(*ITEMS))), "quote")


@pytest.mark.parametrize("design", DESIGNS)
def test_everything_on_an_invoices_pdf_in_each_design(desk, design):
    desk.settings(design=design, accent_color="#3B4CCA", logo=logo())
    invoice = desk.issue(desk.invoice_of(*ITEMS))
    desk.pay(invoice, 100000)
    same_as_listed(desk.pdf(INVOICES, invoice), f"invoice-{design}")


# The file


def about(pdf: Pdf) -> tuple:
    return pdf.headers["content-type"], pdf.headers["content-disposition"], pdf.title, pdf.creator, pdf.sizes


def test_a_quotes_file_is_named_by_its_number(desk):
    assert about(desk.pdf(QUOTES, desk.quote_of(SETUP))) == (
        "application/pdf",
        'attachment; filename="QT-0001.pdf"',
        "Quote QT-0001",
        "Accountable",
        {(612, 792)},
    )


def test_an_invoices_file_is_named_by_its_number(desk):
    assert about(desk.pdf(INVOICES, desk.issue(desk.invoice_of(SETUP)))) == (
        "application/pdf",
        'attachment; filename="INV-0001.pdf"',
        "Invoice INV-0001",
        "Accountable",
        {(612, 792)},
    )


# Drafts, and what each status adds


def test_a_draft_quote_has_a_pdf_marked_draft_and_a_draft_invoice_has_none(desk):
    assert after(desk.pdf(QUOTES, desk.quote_of(SETUP)), "Quote")[:4] == ["Quote", "Draft", "Number", "QT-0001"]
    refused = desk.api.get(f"{INVOICES}/{desk.invoice_of(SETUP)['id']}/pdf")
    assert refusal(refused) == (409, "Issue the invoice to download its PDF.")


def test_a_quote_with_no_lines_still_has_its_headings_and_totals(desk):
    assert after(desk.pdf(QUOTES, desk.quote()), "Item") == [
        *("Item", "Qty", "Unit price", "Amount"),
        *("Subtotal", "$0.00", "Sales tax (8.875%)", "$0.00", "Total", "$0.00"),
        *("QT-0001", "Page 1 of 1"),
    ]


SUMS = ["Subtotal", "$100.00", "Sales tax (8.875%)", "$8.88", "Total", "$108.88"]
FOOT = ["INV-0001", "Page 1 of 1"]


def marks(pdf: Pdf) -> list[tuple[str, str]]:
    """PAID, OVERDUE and VOID, each with its font, size and color."""
    return [(mark.text, mark.looks) for mark in pdf.pages[0] if mark.text in ("PAID", "OVERDUE", "VOID")]


@pytest.fixture
def issued(desk) -> dict:
    return desk.issue(desk.invoice_of(SETUP))


def test_an_issued_invoice_shows_its_balance_and_no_mark(desk, issued):
    pdf = desk.pdf(INVOICES, issued)
    assert marks(pdf) == []
    assert after(pdf, "Subtotal") == [*SUMS, "Balance due", "$108.88", *FOOT]


def test_a_paid_invoice_shows_whats_paid_and_a_balance_of_nothing(desk, issued):
    desk.pay(issued, 10888)
    pdf = desk.pdf(INVOICES, issued)
    assert marks(pdf) == [("PAID", "InstrumentSansSemiBold 16 #047a5b")]
    assert after(pdf, "Subtotal") == [*SUMS, "Paid", "$108.88", "Balance due", "$0.00", *FOOT]


def test_an_overdue_invoice_is_marked_the_day_after_its_due_date(desk, issued):
    desk.api.app.dependency_overrides[db.local_today] = lambda: date(2026, 12, 1)
    pdf = desk.pdf(INVOICES, issued)
    assert marks(pdf) == [("OVERDUE", "InstrumentSansSemiBold 16 #d23e62")]
    assert after(pdf, "Subtotal") == [*SUMS, "Balance due", "$108.88", *FOOT]


def test_a_void_invoice_says_nothing_about_a_balance(desk, issued):
    desk.act(f"{INVOICES}/{issued['id']}/void")
    pdf = desk.pdf(INVOICES, issued)
    assert marks(pdf) == [("VOID", "InstrumentSansSemiBold 16 #4a6b76")]
    assert after(pdf, "Subtotal") == [*SUMS, *FOOT]


# The tax


def test_at_a_rate_of_nothing_a_quote_shows_the_tax_and_an_invoice_leaves_it_out(desk):
    desk.settings(tax_rate="0")
    quote, invoice = desk.quote_of(SETUP), desk.issue(desk.invoice_of(SETUP))
    assert after(desk.pdf(QUOTES, quote), "Subtotal")[:6] == [
        *("Subtotal", "$100.00", "Sales tax (0%)", "$0.00", "Total", "$100.00")
    ]
    assert after(desk.pdf(INVOICES, invoice), "Subtotal")[:4] == ["Subtotal", "$100.00", "Total", "$100.00"]


def test_a_blank_tax_label_reads_tax_on_both(desk):
    desk.settings(tax_label="", tax_rate="8.5")
    quote, invoice = desk.quote_of(SETUP), desk.issue(desk.invoice_of(SETUP))
    for address, document in ((QUOTES, quote), (INVOICES, invoice)):
        assert after(desk.pdf(address, document), "Subtotal")[2:4] == ["Tax (8.5%)", "$8.50"], address


# The company


NO_DETAILS = {"address": None, "email": None, "phone": None}


def test_a_quote_from_a_company_with_only_a_name_has_no_gap_for_the_rest(desk):
    desk.settings(**NO_DETAILS)
    assert desk.pdf(QUOTES, desk.quote_of(SETUP)).said()[:2] == ["Plainsong Systems", "Quote"]


def test_an_invoice_from_a_company_with_only_a_name_has_no_gap_for_the_rest(desk):
    desk.settings(**NO_DETAILS)
    assert desk.pdf(INVOICES, desk.issue(desk.invoice_of(SETUP))).said()[:2] == ["Plainsong Systems", "Invoice"]


def test_a_quote_shows_the_whole_address_and_an_invoice_its_first_eight_lines(desk):
    rows = [f"Row {number}" for number in range(1, 11)]
    desk.settings(**NO_DETAILS | {"address": "\n".join(rows)})
    assert desk.pdf(QUOTES, desk.quote_of(SETUP)).said()[1:12] == [*rows, "Quote"]
    assert desk.pdf(INVOICES, desk.issue(desk.invoice_of(SETUP))).said()[1:10] == [*rows[:8], "Invoice"]


RENAMED = {"company_name": "Renamed Ltd", "address": None, "tax_label": "VAT", "tax_rate": "20"}


def test_a_sent_quotes_pdf_keeps_what_it_says_and_takes_the_new_look(desk):
    sent = desk.send(desk.quote_of(SETUP))
    before = desk.pdf(QUOTES, sent)
    desk.settings(**RENAMED, design="modern", accent_color="#3B4CCA", logo=logo())
    now = desk.pdf(QUOTES, sent)
    assert sorted(now.said()) == sorted(before.said())
    assert (before.pictures(), now.pictures()) == (0, 1)
    assert not [mark for mark in before.pages[0] if "#3b4cca" in mark.looks]
    assert [mark for mark in now.pages[0] if "#3b4cca" in mark.looks]


def test_an_issued_invoices_pdf_keeps_what_it_says_and_takes_the_new_look(desk, issued):
    before = desk.pdf(INVOICES, issued)
    desk.settings(**RENAMED, design="modern", accent_color="#3B4CCA", logo=logo())
    now = desk.pdf(INVOICES, issued)
    assert sorted(now.said()) == sorted(before.said())
    assert (before.pictures(), now.pictures()) == (0, 1)
    assert not [mark for mark in before.pages[0] if "#3b4cca" in mark.looks]
    assert [mark for mark in now.pages[0] if "#3b4cca" in mark.looks]


# What's typed


def test_a_quote_shows_whats_typed_with_its_spaces_and_line_breaks_and_never_as_markup(desk):
    typed = Item("Two  <i>spaces</i>", "<b>Bold</b> **now**\nSecond  row\tand a tab\nPage {nb}", 1, 100)
    assert after(desk.pdf(QUOTES, desk.quote_of(typed)), "Two  <i>spaces</i>")[:7] == [
        *("Two  <i>spaces</i>", "1", "$1.00", "$1.00"),
        *("<b>Bold</b> **now**", "Second  row    and a tab", "Page {nb}"),
    ]


def test_an_invoice_shows_whats_typed_with_its_spaces_closed_up_and_never_as_markup(desk):
    typed = Item("Two  <b>spaces</b>\tand {nb}", None, 1, 100)
    invoice = desk.issue(desk.invoice_of(typed, bill_to="Harbor  &  Pine\n\n<i>Sam</i>"))
    said = after(desk.pdf(INVOICES, invoice), "Bill to")
    assert said[1:3] == ["Harbor & Pine", "<i>Sam</i>"]
    assert said[7:11] == ["Two <b>spaces</b> and {nb}", "1", "$1.00", "$1.00"]


LONG = " ".join(["Group-wide license for every office"] * 4)


def test_where_a_long_name_wraps_on_a_quote(desk):
    assert after(desk.pdf(QUOTES, desk.quote_of(Item(LONG, None, 1, 100))), "Amount")[1:8] == [
        "Group-wide license for every office Group-wide license for every",
        "office Group-wide license for every office Group-wide license for",
        "every office",
        *("1", "$1.00", "$1.00"),
        "Subtotal",
    ]


def test_where_a_long_description_wraps_on_an_invoice(desk):
    invoice = desk.issue(desk.invoice_of(Item(LONG, None, 1, 100)))
    assert after(desk.pdf(INVOICES, invoice), "Amount")[1:8] == [
        "Group-wide license for every office Group-wide license for every",
        "office Group-wide license for every office Group-wide license for",
        "every office",
        *("1", "$1.00", "$1.00"),
        "Subtotal",
    ]


# Further pages

SIXTY = [f"Item {number}" for number in range(1, 61)]


def items_on(page: list[str]) -> tuple[str, str, int]:
    """The first and last of a page's lines, and how many it has."""
    items = [text for text in page if text.startswith("Item ")]
    return items[0], items[-1], len(items)


def test_how_sixty_lines_run_onto_a_quotes_pages(desk):
    pages = desk.pdf(QUOTES, desk.quote_of(*[Item("License", item, 1, 3050) for item in SIXTY])).words()
    assert [items_on(page) for page in pages] == [
        ("Item 1", "Item 13", 13),
        ("Item 14", "Item 31", 18),
        ("Item 32", "Item 49", 18),
        ("Item 50", "Item 60", 11),
    ]
    for number, page in enumerate(pages, start=1):
        assert page[-2:] == ["QT-0001", f"Page {number} of {len(pages)}"]
        assert number == 1 or page[:4] == ["Item", "Qty", "Unit price", "Amount"]
    assert pages[-1][-8:-2] == ["Subtotal", "$1,830.00", "Sales tax (8.875%)", "$162.41", "Total", "$1,992.41"]
    assert not [page for page in pages[:-1] if "Subtotal" in page]


def test_how_sixty_lines_run_onto_an_invoices_pages(desk):
    pages = desk.pdf(INVOICES, desk.issue(desk.invoice_of(*[Item(item, None, 1, 3050) for item in SIXTY]))).words()
    assert [items_on(page) for page in pages] == [
        ("Item 1", "Item 19", 19),
        ("Item 20", "Item 46", 27),
        ("Item 47", "Item 60", 14),
    ]
    for number, page in enumerate(pages, start=1):
        assert page[-2:] == ["INV-0001", f"Page {number} of {len(pages)}"]
        assert number == 1 or page[:4] == ["Description", "Qty", "Unit price", "Amount"]
    assert pages[-1][-10:-2] == [
        *("Subtotal", "$1,830.00", "Sales tax (8.875%)", "$162.41", "Total", "$1,992.41"),
        *("Balance due", "$1,992.41"),
    ]
    assert not [page for page in pages[:-1] if "Subtotal" in page]
