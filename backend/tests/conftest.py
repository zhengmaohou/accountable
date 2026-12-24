"""Shared pytest setup.

The guards below run before anything else, so a wrong path, or a run that could
reach Supabase, stops before a test can touch real data.
"""

import os
import shutil
from collections.abc import Generator, Iterator
from contextlib import contextmanager
from datetime import date, datetime
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Connection, Table, insert, select

PROJECT_ROOT = Path(__file__).resolve().parents[2]
REAL_DATA_FOLDER = PROJECT_ROOT / "data"

TODAY = date(2026, 10, 31)
NOW = datetime(2026, 10, 31, 15, 0, 0)


def _check_database_path() -> None:
    path = os.environ.get("ACCOUNTABLE_DB")
    if not path:
        pytest.exit("ACCOUNTABLE_DB isn't set. Run the tests with npm test.", returncode=2)
    if Path(path).resolve().is_relative_to(REAL_DATA_FOLDER.resolve()):
        pytest.exit(f"Refusing to run against {path}: that's where real data lives.", returncode=2)


def _check_local_mode() -> None:
    if os.environ.get("ACCOUNTABLE_LOCAL") != "1":
        pytest.exit("ACCOUNTABLE_LOCAL isn't 1. Run the tests with npm test.", returncode=2)


_check_database_path()
_check_local_mode()

from accountable import db, people, settings
from accountable.crm import rules
from accountable.crm.tables import activities, contacts, deals, organizations
from accountable.sign_in import TEAMMATES, SignedIn

DANA = TEAMMATES[0]


@contextmanager
def using_database(path: Path) -> Generator[None]:
    """Points the app at this file, for fixtures that outlive a single test."""
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("ACCOUNTABLE_DB", str(path))
        db.dispose()
        yield
        db.dispose()


@pytest.fixture(scope="session")
def migrated_file(tmp_path_factory) -> Path:
    """One database built from the migrations, which takes about 50ms. Tests copy it."""
    path = tmp_path_factory.mktemp("migrated") / "migrated.db"
    with using_database(path):
        db.prepare_database(lambda _conn: None)
    return path


@pytest.fixture
def database(migrated_file, tmp_path, monkeypatch) -> Iterator[Path]:
    """A fresh, empty database in a folder of its own."""
    path = tmp_path / "test.db"
    shutil.copyfile(migrated_file, path)
    monkeypatch.setenv("ACCOUNTABLE_DB", str(path))
    db.dispose()
    yield path
    db.dispose()


def signed_in_as(person: SignedIn) -> dict[str, str]:
    """The header a request carries when this teammate is signed in."""
    return {"Authorization": f"Bearer {person.id}"}


def insert_row(conn: Connection, table: Table, **values: Any) -> int:
    """Inserts one row and returns its new id."""
    return conn.execute(insert(table).values(**values).returning(table.c.id)).scalar_one()


class Make:
    """Puts records straight in the database, so a test can focus on one thing.

    Dana Brooks adds them. created_by=None makes one from before sign-in.
    """

    def __init__(self) -> None:
        with db.writing() as conn:
            people.remember(conn, DANA)

    def _insert(self, table: Table, **values: Any) -> int:
        person = values.pop("created_by", DANA.id)
        with db.writing() as conn:
            return insert_row(conn, table, **{"created_by": person, "updated_by": person, **values})

    def organization(self, name: str = "Harbor & Pine", **values: Any) -> int:
        return self._insert(organizations, name=name, **values)

    def contact(self, name: str = "Sam Carter", **values: Any) -> int:
        return self._insert(contacts, name=name, **values)

    def deal(self, name: str = "Annual support", **values: Any) -> int:
        person = values.pop("created_by", DANA.id)
        row = {"stage": "new", "value": 10000, "close_date": date(2026, 12, 1), **values}
        with db.writing() as conn:
            return rules.add_deal(conn, {"name": name, **row}, today=TODAY, now=NOW, person_id=person)

    def activity(self, **values: Any) -> int:
        row = {"type": "note", "description": "Spoke to them", "occurred_at": NOW, **values}
        return self._insert(activities, **row)


@pytest.fixture
def make(database) -> Make:
    return Make()


@pytest.fixture
def deal_row(database):
    def read(deal_id: int):
        with db.reading() as conn:
            return conn.execute(select(deals).where(deals.c.id == deal_id)).one()

    return read


@pytest.fixture
def contact_row(database):
    def read(contact_id: int):
        with db.reading() as conn:
            return conn.execute(select(contacts).where(contacts.c.id == contact_id)).one()

    return read


@pytest.fixture
def signed_out_api(database) -> Iterator[TestClient]:
    """The API on a fresh database, with today and now fixed and nobody signed in."""
    from accountable.main import app

    app.dependency_overrides[settings.today] = lambda: TODAY
    app.dependency_overrides[db.utc_now] = lambda: NOW
    yield TestClient(app, base_url="http://localhost")
    app.dependency_overrides.clear()


@pytest.fixture
def api(signed_out_api) -> TestClient:
    """The same API, signed in as Dana Brooks through the real check."""
    return TestClient(signed_out_api.app, base_url="http://localhost", headers=signed_in_as(DANA))
