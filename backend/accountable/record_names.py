"""The names of records, such as a bill's supplier and number, found from their pages'
addresses, so the books can say which record an entry came from.

Each area says how to name its records, as a Namer, and main.py puts every area's on the
app. The route that names records reads them from there, so it never names an area.
"""

from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import Connection


@dataclass(frozen=True)
class Namer:
    """How one kind of record is named."""

    page: str
    """Where its records' pages are, such as "/bills" for "/bills/12"."""
    find: Callable[[Connection, Sequence[int]], Mapping[int, str]]
    """The names of the records with these ids, in one query. A record that's gone is left out."""
    gone: str
    """What a record that's no longer there is called."""


def app_namers(request: Request) -> Sequence[Namer]:
    """Every area's namers, which main.py puts on the app."""
    return request.app.state.namers


Namers = Annotated[Sequence[Namer], Depends(app_namers)]


def names(conn: Connection, namers: Sequence[Namer], addresses: Iterable[str]) -> dict[str, str]:
    """A name for each address that a namer's page starts, with one query for each kind of record."""
    wanted: dict[str, dict[int, str]] = {}
    for address in addresses:
        page, _, number = address.rpartition("/")
        if number.isdigit():
            wanted.setdefault(page, {})[int(number)] = address
    found: dict[str, str] = {}
    for namer in namers:
        records = wanted.get(namer.page)
        if records:
            named = namer.find(conn, list(records))
            found |= {address: named.get(number, namer.gone) for number, address in records.items()}
    return found
