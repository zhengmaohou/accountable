"""The top bar's search.

Names are matched here, not in the database, because SQLite and Postgres
disagree about the case of accented letters.
"""

import unicodedata
from collections.abc import Sequence
from typing import Annotated, Any

from fastapi import APIRouter, Query
from sqlalchemy import select

from accountable import db
from accountable.crm import schemas
from accountable.crm.tables import contacts, deals, organizations

router = APIRouter(prefix="/search")

SHOWN = 5
SearchText = Annotated[str, Query(max_length=100)]

_organization_names = select(organizations.c.id, organizations.c.name)
_contact_names = select(contacts.c.id, contacts.c.name, organizations.c.name.label("organization_name")).select_from(
    contacts.outerjoin(organizations)
)
_deal_names = select(
    deals.c.id, deals.c.name, organizations.c.name.label("organization_name"), deals.c.stage
).select_from(deals.outerjoin(organizations))


def _comparable(text: str) -> str:
    """The same for any case, and for an accented letter stored as one character or two."""
    return unicodedata.normalize("NFC", text).casefold()


def _alphabetical(name: str) -> str:
    """Puts an accented letter beside the plain one, where a person would look for it."""
    letters = unicodedata.normalize("NFD", name.casefold())
    return "".join(letter for letter in letters if not unicodedata.combining(letter))


def _matches(rows: Sequence[Any], wanted: str) -> dict[str, Any]:
    found = [row for row in rows if wanted in _comparable(row.name)] if wanted else []
    found.sort(key=lambda row: (not _comparable(row.name).startswith(wanted), _alphabetical(row.name), row.id))
    return {"total": len(found), "items": [row._mapping for row in found[:SHOWN]]}


@router.get("")
def search(q: SearchText = "") -> schemas.SearchResults:
    wanted = _comparable(q.strip())
    with db.reading() as conn:
        found = {
            kind: _matches(conn.execute(names).all(), wanted)
            for kind, names in (
                ("organizations", _organization_names),
                ("contacts", _contact_names),
                ("deals", _deal_names),
            )
        }
    return schemas.SearchResults.model_validate(found)
