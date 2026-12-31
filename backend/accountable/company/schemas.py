"""The company settings' request and reply models, their checks, the accent color's contrast
against white (B19), and the messages for their fields (B4 to B7, B18 to B20, B22)."""

import re
from datetime import date
from decimal import Decimal
from typing import Annotated, Any, Literal

from pydantic import (
    MISSING,
    AfterValidator,
    BaseModel,
    BeforeValidator,
    Field,
    PlainValidator,
    StrictInt,
    WithJsonSchema,
)

from accountable import api
from accountable.company import logo
from accountable.users import Person

COMPANY_NAME_MESSAGE = "Enter the company name"
RATE_RANGE_MESSAGE = "Enter a rate from 0 to 100%"
RATE_DECIMALS_MESSAGE = "Use at most three decimal places"
PAYMENT_TERMS_MESSAGE = "Enter a whole number of days from 0 to 365"
QUOTE_PREFIX_BLANK_MESSAGE = "Enter a prefix, such as QT-"
INVOICE_PREFIX_BLANK_MESSAGE = "Enter a prefix, such as INV-"
PREFIX_CHARACTERS_MESSAGE = "Use up to 10 letters, digits and hyphens"
CLASH_MESSAGE = "Clashes with the quote prefix. Neither can start with the other, ignoring capitals"
DESIGN_MESSAGE = "Choose a design"
ACCENT_COLOR_MESSAGE = "Enter a color such as #3B4CCA"
TOO_LIGHT_MESSAGE = "Choose a darker color. This one would be hard to read on white"
BALANCE_MESSAGE = "Enter an amount in dollars and cents, such as 49.50"
BALANCE_LIMIT_MESSAGE = "Keep the opening balance between -$1 billion and $1 billion"
BALANCE_BLANK_MESSAGE = "Enter the opening balance"
BALANCE_DATE_BLANK_MESSAGE = "Enter the date of the opening balance"
BALANCE_DATE_IN_FUTURE_MESSAGE = "The balance date can't be in the future"

# For a value of the wrong kind, such as a prefix sent as null or the payment terms as text.
FIELD_MESSAGES = {
    "company_name": COMPANY_NAME_MESSAGE,
    "tax_rate": RATE_RANGE_MESSAGE,
    "payment_terms_days": PAYMENT_TERMS_MESSAGE,
    "quote_prefix": QUOTE_PREFIX_BLANK_MESSAGE,
    "invoice_prefix": INVOICE_PREFIX_BLANK_MESSAGE,
    "design": DESIGN_MESSAGE,
    "accent_color": ACCENT_COLOR_MESSAGE,
    "logo": logo.NOT_A_PICTURE,
    "opening_balance_cents": BALANCE_MESSAGE,
    "opening_balance_on": BALANCE_DATE_BLANK_MESSAGE,
}

MAX_RATE = 100
DECIMAL_PLACES = 3
PER_PERCENT = 10**DECIMAL_PLACES
# Digits with an optional point, and at least one digit: 8.875, 8, .5 or 5. Only ASCII
# digits, as the page allows, though Python's \d and Decimal take any script's.
RATE_DIGITS = re.compile(r"(?=\.?[0-9])([0-9]*)(?:\.([0-9]*))?")
PREFIX = re.compile(r"[A-Za-z0-9-]{1,10}")
# Nothing but # and six hex digits, so nothing else can ride in on it to a page's styles or a PDF (B19).
ACCENT_COLOR = re.compile(r"#[0-9A-Fa-f]{6}")
# The usual minimum for small text. The designs set text in the accent color on white, and white text on it.
MIN_CONTRAST = 4.5
# $1 billion either side of zero, in whole cents (B4).
MAX_OPENING_BALANCE_CENTS = 1_000_000_000 * 100


def _company_name(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError(COMPANY_NAME_MESSAGE)
    return value


def _thousandths(value: Any) -> int:
    """8.875 is 8875: thousandths of a percent, as the table keeps them, from text as typed or a JSON number (B7).

    Anything else, a boolean included, which would otherwise pass as 1 or 0, is refused.
    """
    if isinstance(value, str):
        return _thousandths_of_text(value.strip())
    if isinstance(value, int | float | Decimal) and not isinstance(value, bool):
        # The settings' routes read a number with a point as a Decimal, with every digit sent. A
        # float from anywhere else writes its shortest form, so 8.875 reads as 8.875.
        return _thousandths_of_number(Decimal(str(value)) if isinstance(value, float) else Decimal(value))
    # Anything else has no digits, so it gets the same message as blank text.
    return _thousandths_of_text("")


def _thousandths_of_number(number: Decimal) -> int:
    """Decimals compare exactly, and nothing here rounds the number or writes it out in full,
    which for 1e999999999 would take a billion digits."""
    if not number.is_finite() or number.is_signed() or number > MAX_RATE:
        raise ValueError(RATE_RANGE_MESSAGE)
    _, digits, exponent = number.as_tuple()
    # Trailing zeros don't count as decimal places, so 8.8750 is 8.875.
    significant = "".join(map(str, digits)).rstrip("0")
    if not significant:
        return 0
    exponent = int(exponent) + len(digits) - len(significant)
    if exponent < -DECIMAL_PLACES:
        raise ValueError(RATE_DECIMALS_MESSAGE)
    # At most 100, with at most three places, so these are small numbers.
    return int(significant) * 10 ** (exponent + DECIMAL_PLACES)


def _thousandths_of_text(text: str) -> int:
    match = RATE_DIGITS.fullmatch(text)
    if match is None:
        raise ValueError(RATE_RANGE_MESSAGE)
    whole_digits = match.group(1).lstrip("0")
    places = (match.group(2) or "").rstrip("0")
    # Checked before int(), which refuses text past 4,300 digits.
    if len(whole_digits) > len(str(MAX_RATE)):
        raise ValueError(RATE_RANGE_MESSAGE)
    whole = int(whole_digits or "0")
    if whole > MAX_RATE or (whole == MAX_RATE and places):
        raise ValueError(RATE_RANGE_MESSAGE)
    if len(places) > DECIMAL_PLACES:
        raise ValueError(RATE_DECIMALS_MESSAGE)
    return whole * PER_PERCENT + int(places.ljust(DECIMAL_PLACES, "0"))


def rate_text(thousandths: int) -> str:
    """8875 as "8.875", and 8500 as "8.5": no trailing zeros, and never a binary fraction (B7)."""
    whole, places = divmod(thousandths, PER_PERCENT)
    return f"{whole}.{places:0{DECIMAL_PLACES}d}".rstrip("0").removesuffix(".")


def _prefix(blank_message: str):
    def check(value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError(blank_message)
        if not PREFIX.fullmatch(value):
            raise ValueError(PREFIX_CHARACTERS_MESSAGE)
        return value

    return check


def prefixes_clash(quote: str, invoice: str) -> bool:
    """Whether a quote's number and an invoice's could ever be the same (B6)."""
    quote, invoice = quote.lower(), invoice.lower()
    return quote.startswith(invoice) or invoice.startswith(quote)


def _light(channel: int) -> float:
    """How much light one of a color's three channels gives, as the Web Content Accessibility Guidelines work it out."""
    share = channel / 255
    return share / 12.92 if share <= 0.03928 else ((share + 0.055) / 1.055) ** 2.4


def contrast_on_white(color: str) -> float:
    """A color's contrast against white, from 1 for white itself to 21 for black. The color is # and six hex digits.

    The frontend's company/settings.ts does the same sum, and both run the cases in shared/settings-cases.json.
    """
    red, green, blue = (int(color[start : start + 2], 16) for start in (1, 3, 5))
    luminance = 0.2126 * _light(red) + 0.7152 * _light(green) + 0.0722 * _light(blue)
    return 1.05 / (luminance + 0.05)


def _accent_color(value: str) -> str:
    value = value.strip()
    if not ACCENT_COLOR.fullmatch(value):
        raise ValueError(ACCENT_COLOR_MESSAGE)
    if contrast_on_white(value) < MIN_CONTRAST:
        raise ValueError(TOO_LIGHT_MESSAGE)
    return value.upper()


def _opening_balance(cents: int) -> int:
    if abs(cents) > MAX_OPENING_BALANCE_CENTS:
        raise ValueError(BALANCE_LIMIT_MESSAGE)
    return cents


def opening_balance_problems(cents: int | None, day: date | None, today: date) -> dict[str, str]:
    """What's wrong with the opening balance and its date as a pair, by field: they go together, or not at all (B22)."""
    problems = {}
    if cents is None and day is not None:
        problems["opening_balance_cents"] = BALANCE_BLANK_MESSAGE
    if day is None and cents is not None:
        problems["opening_balance_on"] = BALANCE_DATE_BLANK_MESSAGE
    if day is not None and day > today:
        problems["opening_balance_on"] = BALANCE_DATE_IN_FUTURE_MESSAGE
    return problems


CompanyName = Annotated[str, AfterValidator(_company_name)]
TaxRate = Annotated[
    int,
    BeforeValidator(_thousandths),
    WithJsonSchema({"anyOf": [{"type": "string"}, {"type": "number"}]}),
]
PaymentTerms = Annotated[StrictInt, Field(ge=0, le=365)]
QuotePrefix = Annotated[str, AfterValidator(_prefix(QUOTE_PREFIX_BLANK_MESSAGE))]
InvoicePrefix = Annotated[str, AfterValidator(_prefix(INVOICE_PREFIX_BLANK_MESSAGE))]
Design = Literal["classic", "modern", "minimal"]
# Strict, so a fraction of a cent is refused rather than rounded, as a price's is (G3).
OpeningBalance = Annotated[StrictInt, AfterValidator(_opening_balance)]


def _uploaded_logo(value: Any) -> logo.Logo:
    """The file from its base64 text, checked as it's read, before anything is written (B20)."""
    # Anything that isn't text holds no picture, so it gets the same message as blank text.
    return logo.read(value if isinstance(value, str) else "")


AccentColor = Annotated[str, AfterValidator(_accent_color)]
UploadedLogo = Annotated[logo.Logo, PlainValidator(_uploaded_logo), WithJsonSchema({"type": "string"})]


class LogoUpload(api.Request):
    """A logo to save, as the page sends it inside the settings' JSON."""

    data: UploadedLogo


class SettingsUpdate(api.Request):
    """Any of the settings. The rest keep their saved values, and the checks needing those run in the router."""

    company_name: CompanyName | MISSING = MISSING
    address: api.OptionalText | MISSING = MISSING
    email: api.Email | MISSING = MISSING
    phone: api.OptionalText | MISSING = MISSING
    tax_label: api.OptionalText | MISSING = MISSING
    tax_rate: TaxRate | MISSING = MISSING
    payment_terms_days: PaymentTerms | MISSING = MISSING
    quote_prefix: QuotePrefix | MISSING = MISSING
    invoice_prefix: InvoicePrefix | MISSING = MISSING
    design: Design | MISSING = MISSING
    accent_color: AccentColor | MISSING = MISSING
    # A logo to set, or null to remove the one there is.
    logo: LogoUpload | None | MISSING = MISSING
    opening_balance_cents: OpeningBalance | None | MISSING = MISSING
    opening_balance_on: date | None | MISSING = MISSING


class LogoInfo(BaseModel):
    """Which logo is saved, never its bytes: what kind of picture it is, and a fingerprint that changes when it does."""

    type: str
    fingerprint: str


class CompanySettings(BaseModel):
    """The settings with who last changed them, nobody at the defaults (B9, B13). The rate is text, such as "8.875"."""

    company_name: str | None
    address: str | None
    email: str | None
    phone: str | None
    tax_label: str | None
    tax_rate: str
    payment_terms_days: int
    quote_prefix: str
    invoice_prefix: str
    design: str
    accent_color: str
    logo: LogoInfo | None
    opening_balance_cents: int | None
    opening_balance_on: date | None
    updated_at: api.UtcTime
    updated_by: Person | None
