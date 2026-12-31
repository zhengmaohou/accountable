"""What every area's API shares: the base request model and its checks on what's sent,
the field types and request parameters, the errors shown beside a field, and a route
that reads numbers exactly."""

import json
import re
from collections.abc import Callable, Coroutine, Iterable, Mapping, Sequence
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Annotated, Any
from urllib.parse import urlsplit

from fastapi import Depends, Path, Query, Response
from fastapi import Request as HttpRequest
from fastapi.routing import APIRoute
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, PlainSerializer, StrictInt, field_validator

from accountable import db

MAX_VALUE = 1_000_000_000_000
# Prices go up to the same $1 trillion, in whole cents (G3).
MAX_CENTS = MAX_VALUE * 100
# The largest id both databases can hold: Postgres's integer columns stop here,
# well before SQLite's. A query given a bigger one crashes instead of finding nothing.
MAX_ID = 2**31 - 1
# The most characters in a one-line box, such as a name, and in notes and descriptions (F6).
# Every area's text is held to these, with at_most() below, as the frontend's lib/validate.ts holds it.
MAX_LINE = 200
MAX_NOTES = 10_000

NAME_MESSAGE = "Enter a name"


class FieldError(Exception):
    """A rule that needs the database to check, reported beside its field."""

    def __init__(self, fields: dict[str, str]):
        super().__init__("Check the form.")
        self.fields = fields


def field_messages(errors: Iterable[Mapping[str, Any]], messages: Mapping[str, str]) -> dict[str, str]:
    """Each bad field's message: its check's own, or else the one the areas give that field."""
    fields: dict[str, str] = {}
    for error in errors:
        field, name = _field(error["loc"])
        if error["type"] == "value_error":
            fields.setdefault(field, str(error["ctx"]["error"]))
        else:
            fields.setdefault(field, messages.get(name, "Check this field"))
    return fields


def _field(location: Sequence[str | int]) -> tuple[str, str]:
    """What a bad field is called in the reply, and the name its area keeps its message under.

    A field inside a list is called by its whole path, such as lines.2.quantity, so the page can
    put the message beside the right line, and its message is kept under its own name, quantity.
    Any other field is called by its name at the top of the request, as it always was. So is a
    list whose item isn't the kind of thing it holds, such as a line that's a number: that item
    has no field to put a message beside, so it's the list that's wrong, as lines.
    """
    path = list(location[1:])
    if not path:
        return "body", "body"
    names = [part for part in path if isinstance(part, str)]
    # A body that isn't JSON at all is reported at a place in its text, which is a number with no name.
    if not names:
        return str(path[0]), str(path[0])
    while isinstance(path[-1], int):
        path.pop()
    if any(isinstance(part, int) for part in path):
        return ".".join(str(part) for part in path), names[-1]
    return str(path[0]), str(path[0])


def _name(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError(NAME_MESSAGE)
    return value


def at_most(limit: int, what: str) -> AfterValidator:
    """Refuses longer text. what is its name in the message, such as "job title"."""

    def check(value: str | None) -> str | None:
        if value is not None and len(value) > limit:
            raise ValueError(f"Keep the {what} to {limit:,} characters or fewer")
        return value

    return AfterValidator(check)


def _value(value: int) -> int:
    if value > MAX_VALUE:
        raise ValueError("Keep the value to $1 trillion or less")
    return value


def _blank_to_none(value: str | None) -> str | None:
    if value is None:
        return None
    return value.strip() or None


EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _email(value: str | None) -> str | None:
    value = _blank_to_none(value)
    if value is not None and not EMAIL.match(value):
        raise ValueError("Enter a valid email address")
    return value


HAS_SCHEME = re.compile(r"^[a-z][a-z0-9+.-]*:(?!\d)", re.IGNORECASE)
WEBSITE_MESSAGE = "Enter a website address, such as https://example.com"


def _website(value: str | None) -> str | None:
    value = _blank_to_none(value)
    if value is None:
        return None
    if not HAS_SCHEME.match(value):
        value = f"https://{value}"
    try:
        parts = urlsplit(value)
        port_is_fine = parts.port is None or parts.port >= 0  # Reading it is what checks it.
    except ValueError as error:
        raise ValueError(WEBSITE_MESSAGE) from error
    if (
        parts.scheme.lower() not in ("http", "https")
        or not parts.hostname
        or not port_is_fine
        or re.search(r"\s", value)
    ):
        raise ValueError(WEBSITE_MESSAGE)
    return value


def _with_z(value: datetime) -> str:
    """SQLite stores no zone, so without this the browser would read UTC as local."""
    return value.replace(tzinfo=UTC).isoformat().replace("+00:00", "Z")


Name = Annotated[str, AfterValidator(_name)]
OptionalText = Annotated[str | None, AfterValidator(_blank_to_none)]
Email = Annotated[str | None, AfterValidator(_email)]
Website = Annotated[str | None, AfterValidator(_website)]
Id = Annotated[int, Field(ge=1, le=MAX_ID)]
PathId = Annotated[int, Path(ge=1, le=MAX_ID)]
PageLimit = Annotated[int, Query(ge=1, le=500)]
PageOffset = Annotated[int, Query(ge=0, le=MAX_ID)]
# Asked for per request, so tests can fix them.
Today = Annotated[date, Depends(db.local_today)]
Now = Annotated[datetime, Depends(db.utc_now)]
Dollars = Annotated[StrictInt, Field(ge=0), AfterValidator(_value)]
# Strict, so 49.5, "4950" and true are refused rather than rounded or read as numbers.
Cents = Annotated[StrictInt, Field(ge=0, le=MAX_CENTS)]
UtcTime = Annotated[datetime, PlainSerializer(_with_z, return_type=str)]


class Request(BaseModel):
    """What a form sends. In an update, MISSING marks a field that wasn't sent, which keeps its value.

    Who added or changed a record comes from the token, so a body naming someone
    has it ignored, like any other field a form doesn't send.
    """

    model_config = ConfigDict(extra="ignore")

    @field_validator("*")
    @classmethod
    def _storable(cls, value: Any) -> Any:
        if isinstance(value, str) and not _is_storable(value):
            raise ValueError("Use plain text here")
        return value


def _is_storable(text: str) -> bool:
    """JSON can carry text a database can't store, which would crash the save: a
    character with no valid encoding, or a NUL, which Postgres refuses in text."""
    if "\x00" in text:
        return False
    if text.isascii():
        return True
    try:
        text.encode()
    except UnicodeEncodeError:
        return False
    return True


class _ExactNumbersRequest(HttpRequest):
    async def json(self) -> Any:
        if not hasattr(self, "_json"):
            self._json = json.loads(await self.body(), parse_float=Decimal)
        return self._json


class ExactNumbersRoute(APIRoute):
    """A route that reads a JSON number with a point or an exponent as a Decimal, with every digit sent.

    FastAPI reads a body with Python's JSON reader, which makes such a number a float, and a
    float can't hold 8.8750000000000001: it arrives as 8.875, and no later check can tell.
    """

    def get_route_handler(self) -> Callable[[HttpRequest], Coroutine[Any, Any, Response]]:
        handle = super().get_route_handler()

        async def read_exactly(request: HttpRequest) -> Response:
            return await handle(_ExactNumbersRequest(request.scope, request.receive))

        return read_exactly
