"""The fonts a quote's and an invoice's paper is set in: Instrument Sans, Instrument Serif and JetBrains Mono,
as the TrueType files in fonts/, which the PDF carries inside it (IN24).

The layout measures text with these same files, so it knows where every line and page
breaks before anything is drawn, and an invoice's preview, which draws the app's own copies of the
same typefaces, breaks them in the same places (IN20). They're registered with the PDF
library once for the process, the first time anything is measured or drawn.
"""

import threading
from pathlib import Path

from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

FOLDER = Path(__file__).parent / "fonts"

# The names the layout gives its text, and the frontend's Paper.tsx gives the app's own fonts.
FILES = {
    "sans": "InstrumentSans-Regular.ttf",
    "sans-semibold": "InstrumentSans-SemiBold.ttf",
    "serif": "InstrumentSerif-Regular.ttf",
    "mono": "JetBrainsMono-Regular.ttf",
    "mono-medium": "JetBrainsMono-Medium.ttf",
}

_registering = threading.Lock()
_registered = False


def register() -> None:
    """Gives the PDF library the five fonts, once. Requests run on separate threads, so only one reads the files."""
    global _registered
    with _registering:
        if not _registered:
            for name, file in FILES.items():
                pdfmetrics.registerFont(TTFont(name, str(FOLDER / file)))
            _registered = True


def width(text: str, font: str, size: float) -> float:
    """How wide the text is in points, by the font's own figures, with no kerning, as the PDF draws it."""
    register()
    return pdfmetrics.stringWidth(text, font, size)


def known(text: str, font: str) -> str:
    """The text without the characters the font lacks, which the PDF would draw as empty boxes."""
    register()
    glyphs = pdfmetrics.getFont(font).face.charToGlyph
    return "".join(letter for letter in text if ord(letter) in glyphs)
