"""The checks on an uploaded logo (B20): its size, and that it really is a PNG or a JPEG.

The logo is the one file the app takes from a person, and it arrives as base64 text inside
the settings' JSON. Its name and the type the browser gave it never reach the backend, so
only the bytes decide. The checks run in this order, each before the next can cost anything:
the text's length before it's decoded, the picture's format and its size in pixels before
it's unpacked, and only then one unpacking, to be sure the file is whole.
"""

import base64
import binascii
import hashlib
import io
import warnings
from dataclasses import dataclass

from PIL import Image

MAX_BYTES = 1_048_576
"""1 MB."""
MAX_TEXT = 4 * ((MAX_BYTES + 2) // 3)
"""The longest base64 text that 1 MB encodes to."""
MAX_SIDE = 2000
"""Pixels on each side. It keeps a small file from unpacking into a huge picture."""

NOT_A_PICTURE = "Choose a PNG or JPEG image"
TOO_BIG = "Keep the logo to 1 MB or less"
TOO_MANY_PIXELS = "Keep the logo to 2,000 pixels on each side or less"

# The only two readers allowed to open the file, and what each one's pictures are sent back as.
TYPES = {"PNG": "image/png", "JPEG": "image/jpeg"}


@dataclass(frozen=True)
class Logo:
    data: bytes
    """The file as it was uploaded."""
    type: str
    """image/png or image/jpeg, as the bytes were found to be."""

    @property
    def fingerprint(self) -> str:
        """Changes when the logo does, so a page can tell whether it already has this one."""
        return hashlib.sha256(self.data).hexdigest()[:16]


def read(text: str) -> Logo:
    """The logo in this base64 text, or a ValueError with the message for why it's refused."""
    if len(text) > MAX_TEXT:
        raise ValueError(TOO_BIG)
    try:
        data = base64.b64decode(text, validate=True)
    except (binascii.Error, ValueError) as error:
        raise ValueError(NOT_A_PICTURE) from error
    if len(data) > MAX_BYTES:
        raise ValueError(TOO_BIG)
    return Logo(data=data, type=_type_of(data))


def _type_of(data: bytes) -> str:
    with warnings.catch_warnings():
        # Pillow only warns about a picture of up to twice its own limit. Here that's refused like any other.
        warnings.simplefilter("error", Image.DecompressionBombWarning)
        try:
            picture = Image.open(io.BytesIO(data), formats=list(TYPES))
        except (Image.DecompressionBombError, Image.DecompressionBombWarning) as error:
            raise ValueError(TOO_MANY_PIXELS) from error
        except (OSError, SyntaxError, ValueError) as error:
            raise ValueError(NOT_A_PICTURE) from error
    with picture:
        if max(picture.size) > MAX_SIDE:
            raise ValueError(TOO_MANY_PIXELS)
        _unpack(picture)
        return TYPES[picture.format or ""]


def _unpack(picture: Image.Image) -> None:
    """Reads every pixel once, which is the only way to know the file isn't cut short."""
    try:
        picture.load()
    except (OSError, SyntaxError, ValueError, EOFError) as error:
        raise ValueError(NOT_A_PICTURE) from error
