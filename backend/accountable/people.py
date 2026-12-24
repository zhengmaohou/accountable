"""Everyone who has signed in, so a name can be shown for someone who isn't signed in now."""

from dataclasses import dataclass
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import Column, Connection, DateTime, Table, Text, func, insert, select, update

from accountable import db, settings, sign_in
from accountable.sign_in import SignedIn

people = Table(
    "people",
    db.metadata,
    Column("id", Text, primary_key=True),
    Column("email", Text, nullable=False),
    Column("name", Text),
    Column("created_at", DateTime, nullable=False, default=db.utc_now),
    Column("updated_at", DateTime, nullable=False, default=db.utc_now, onupdate=db.utc_now),
)

# The same rule as Person.shown_name, for a query that joins people.
SHOWN_NAME = func.coalesce(people.c.name, people.c.email)


@dataclass(frozen=True)
class Person:
    id: str
    email: str
    name: str | None

    @property
    def shown_name(self) -> str:
        return self.name or self.email

    @property
    def initials(self) -> str:
        words = self.name.split() if self.name else [self.email]
        ends = words if len(words) == 1 else [words[0], words[-1]]
        return "".join(word[:1] for word in ends).upper()


def _is_up_to_date(conn: Connection, signed_in: SignedIn) -> bool:
    stored = conn.execute(select(people.c.email, people.c.name).where(people.c.id == signed_in.id)).one_or_none()
    return stored is not None and tuple(stored) == (signed_in.email, signed_in.name)


def remember(conn: Connection, signed_in: SignedIn) -> None:
    """Add the person, or update their name and email. Call it inside db.writing()."""
    if _is_up_to_date(conn, signed_in):
        return
    details = {"email": signed_in.email, "name": signed_in.name}
    updated = conn.execute(update(people).where(people.c.id == signed_in.id).values(**details))
    if updated.rowcount == 0:
        conn.execute(insert(people).values(id=signed_in.id, **details))


def current_person(signed_in: Annotated[SignedIn, Depends(sign_in.signed_in)]) -> Person:
    # Nearly every request finds nothing to change, and shouldn't wait for the write lock.
    with db.reading() as conn:
        up_to_date = _is_up_to_date(conn, signed_in)
    if not up_to_date:
        with db.writing() as conn:
            remember(conn, signed_in)
    return Person(id=signed_in.id, email=signed_in.email, name=signed_in.name)


CurrentPerson = Annotated[Person, Depends(current_person)]


class Me(BaseModel):
    name: str
    email: str
    initials: str
    time_zone: str


router = APIRouter()


@router.get("/me")
def me(person: CurrentPerson) -> Me:
    return Me(
        name=person.shown_name,
        email=person.email,
        initials=person.initials,
        time_zone=settings.TEAM_TIME_ZONE,
    )
