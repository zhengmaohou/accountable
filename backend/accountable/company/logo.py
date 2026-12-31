"""The checks on an uploaded logo (B20): its size, and that it really is a PNG or a JPEG.

The logo is the one file the app takes from a person, and it arrives as base64 text inside
the settings' JSON. Its name and the type the browser gave it never reach the backend, so
only the bytes decide. The checks run in this order, each before the next can cost anything:
the text's length before it's decoded, the picture's format and its size in pixels before
it's unpacked, and only then one unpacking, to be sure the file is whole.

A file is kept as it was uploaded, with two exceptions, each written again as one plain
picture: one its EXIF data says is shown turned, and a JPEG holding several pictures. A
browser shows such a file one way and a PDF library draws its bytes another, so keeping it
upright here is what lets every page and every PDF show the same logo (IN20).
"""

import base64
import binascii
import hashlib
import io
import struct
import warnings
from dataclasses import dataclass

from PIL import Image, ImageOps
from PIL.JpegImagePlugin import JpegImageFile, get_sampling

MAX_BYTES = 1_048_576
"""1 MB."""
MAX_TEXT = 4 * ((MAX_BYTES + 2) // 3)
"""The longest base64 text that 1 MB encodes to."""
MAX_SIDE = 2000
"""Pixels on each side. It keeps a small file from unpacking into a huge picture."""

ORIENTATION = 0x0112
"""The EXIF tag that says which way round a picture is shown. 1, or no tag, is as stored."""

NOT_A_PICTURE = "Choose a PNG or JPEG image"
TOO_BIG = "Keep the logo to 1 MB or less"
TOO_MANY_PIXELS = "Keep the logo to 2,000 pixels on each side or less"

# The only two readers allowed to open the file, and what each one's pictures are sent back as.
TYPES = {"PNG": "image/png", "JPEG": "image/jpeg"}
SEVERAL_PICTURES = "MPO"
"""What the JPEG reader calls a JPEG holding several pictures, which many cameras and phones write."""


@dataclass(frozen=True)
class Logo:
    data: bytes
    """The file as it was uploaded, or written again upright as one picture: see the top of this file."""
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
    return _checked(data)


def _checked(data: bytes) -> Logo:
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
        several = picture.format == SEVERAL_PICTURES
        kind = "JPEG" if several else picture.format or ""
        if kind not in TYPES:
            raise ValueError(NOT_A_PICTURE)
        if several or _shown_turned(picture):
            data = _upright(picture)
        return Logo(data=data, type=TYPES[kind])


# What Pillow raises on EXIF data it can't make sense of, which a picture can carry and still be a good picture.
UNREADABLE = (OSError, SyntaxError, ValueError, TypeError, KeyError, struct.error)


def _shown_turned(picture: Image.Image) -> bool:
    """Whether its EXIF data says it's shown turned. Data that can't be read says nothing, so the file is kept as it is."""
    try:
        return picture.getexif().get(ORIENTATION, 1) != 1
    except UNREADABLE:
        return False


def _upright(picture: Image.Image) -> bytes:
    """The file's first picture, turned the way its EXIF data says it's shown, as a plain file of its own kind.

    A JPEG is written with the tables it came with, so it loses as little as it can and stays about
    the size it was. Nothing else of its EXIF data is kept.
    """
    file = io.BytesIO()
    try:
        turned = ImageOps.exif_transpose(picture)
        if isinstance(picture, JpegImageFile):
            sampling = get_sampling(picture)
            how = {"subsampling": sampling} if sampling >= 0 else {}
            turned.save(
                file, format="JPEG", qtables=picture.quantization, icc_profile=picture.info.get("icc_profile"), **how
            )
        else:
            turned.save(file, format="PNG")
    except UNREADABLE as error:
        raise ValueError(NOT_A_PICTURE) from error
    if file.tell() > MAX_BYTES:
        raise ValueError(TOO_BIG)
    return file.getvalue()


def _unpack(picture: Image.Image) -> None:
    """Reads every pixel once, which is the only way to know the file isn't cut short."""
    try:
        picture.load()
    except (OSError, SyntaxError, ValueError, EOFError) as error:
        raise ValueError(NOT_A_PICTURE) from error
