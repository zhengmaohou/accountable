"""Draws a layout as a PDF, and sends it as a file (QT26, IN23).

layout.py has already decided where everything goes, so each item here is one call to the
PDF library's canvas, at the place, in the font, size and color the layout gave it. The
calls take plain text and read no markup, so nothing typed into a quote or an
invoice is read as formatting (QT28, IN24). The library measures from the page's bottom left, where the layout
measures from its top left, so every y is turned over on the way.
"""

import io
from collections.abc import Sequence
from typing import Any

from fastapi import Response
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas

from accountable.company import fonts
from accountable.company.layout import Fill, LogoBox, Mark, Page, Rule, Text
from accountable.company.logo import Logo

# Where a logo of any shape sits in its box: at the side the layout says, halfway up, never stretched (B20).
_SIDES = {"left": "w", "center": "c", "right": "e"}
_MARK_BASELINE = 0.35
"""How far under its outline's center a mark's word sits, as a share of its size, so its capitals are level with it."""


def _fill(canvas: Any, height: float, item: Fill) -> None:
    canvas.setFillColor(HexColor(item.color))
    bottom = height - item.y - item.height
    if item.radius:
        canvas.roundRect(item.x, bottom, item.width, item.height, item.radius, stroke=0, fill=1)
    else:
        canvas.rect(item.x, bottom, item.width, item.height, stroke=0, fill=1)


def _text(canvas: Any, height: float, item: Text) -> None:
    canvas.setFillColor(HexColor(item.color))
    canvas.setFont(item.font, item.size)
    if item.anchor == "end":
        canvas.drawRightString(item.x, height - item.y, item.text)
    else:
        canvas.drawString(item.x, height - item.y, item.text)


def _rule(canvas: Any, height: float, item: Rule) -> None:
    canvas.setStrokeColor(HexColor(item.color))
    canvas.setLineWidth(item.width)
    canvas.line(item.x1, height - item.y1, item.x2, height - item.y2)


def _logo(canvas: Any, height: float, item: LogoBox, picture: ImageReader) -> None:
    canvas.drawImage(
        picture,
        item.x,
        height - item.y - item.height,
        item.width,
        item.height,
        preserveAspectRatio=True,
        anchor=_SIDES[item.align],
        mask="auto",
    )


def _mark(canvas: Any, height: float, item: Mark) -> None:
    """A rounded outline with its word centered, turned about its center."""
    wide = fonts.width(item.text, item.font, item.size) + item.spacing * (len(item.text) - 1)
    canvas.saveState()
    canvas.translate(item.x, height - item.y)
    # The layout's degrees turn clockwise down the page, and the library's turn the other way up it.
    canvas.rotate(-item.degrees)
    canvas.setStrokeColor(HexColor(item.color))
    canvas.setLineWidth(item.stroke)
    canvas.roundRect(-item.width / 2, -item.height / 2, item.width, item.height, item.radius, stroke=1, fill=0)
    canvas.setFillColor(HexColor(item.color))
    canvas.setFont(item.font, item.size)
    canvas.drawString(-wide / 2, -item.size * _MARK_BASELINE, item.text, charSpace=item.spacing)
    canvas.restoreState()


def draw_on(canvas: Any, pages: Sequence[Page], logo: Logo | None) -> None:
    """Draws every item of every page, in order, and adds nothing of its own. Tests hand it a stand-in canvas."""
    picture = ImageReader(io.BytesIO(logo.data)) if logo else None
    for page in pages:
        canvas.setPageSize((page.width, page.height))
        for item in page.items:
            if isinstance(item, Text):
                _text(canvas, page.height, item)
            elif isinstance(item, Fill):
                _fill(canvas, page.height, item)
            elif isinstance(item, Rule):
                _rule(canvas, page.height, item)
            elif isinstance(item, Mark):
                _mark(canvas, page.height, item)
            elif picture is not None:
                _logo(canvas, page.height, item, picture)
        canvas.showPage()


def pdf(pages: Sequence[Page], logo: Logo | None, title: str) -> bytes:
    """The PDF of a layout, made in memory, carrying the fonts it uses inside it (IN24)."""
    fonts.register()
    file = io.BytesIO()
    # Started in one of the fonts the file carries, so it names no font from outside.
    canvas = Canvas(file, initialFontName="sans")
    canvas.setTitle(title)
    canvas.setCreator("Accountable")
    draw_on(canvas, pages, logo)
    canvas.save()
    return file.getvalue()


def download(pages: Sequence[Page], logo: Logo | None, title: str, number: str) -> Response:
    """The PDF as a file named by the document's number. A number holds only the prefix's letters, digits and
    hyphens and the count's digits, so it can't carry a path."""
    disposition = f'attachment; filename="{number}.pdf"'
    data = pdf(pages, logo, f"{title} {number}")
    return Response(data, media_type="application/pdf", headers={"Content-Disposition": disposition})
