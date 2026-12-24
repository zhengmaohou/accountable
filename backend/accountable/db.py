"""How the data is stored: in the local SQLite file in local mode, otherwise in the team's Postgres.

Code for only one kind of database stays in this file, or in the migration that needs it.
"""

import os
import sqlite3
import threading
from collections.abc import Callable, Generator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, TypedDict

from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import (
    URL,
    BigInteger,
    Connection,
    Engine,
    Integer,
    MetaData,
    create_engine,
    event,
    func,
    make_url,
    select,
)
from sqlalchemy.exc import ArgumentError, InterfaceError, OperationalError
from sqlalchemy.schema import CreateSchema

from accountable import settings
from accountable.settings import ROOT

DEFAULT_PATH = ROOT / "data" / "accountable.db"
MIGRATIONS = Path(__file__).parent / "migrations"

metadata = MetaData(
    naming_convention={
        "ix": "ix_%(table_name)s_%(column_0_N_name)s",
        "ck": "ck_%(table_name)s_%(constraint_name)s",
        "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
        "pk": "pk_%(table_name)s",
    }
)


class TableOptions(TypedDict):
    sqlite_autoincrement: bool


# Every table gets these. SQLite would otherwise give the newest record's id to
# the next one after a delete, so an old address could open a different record.
TABLE_OPTIONS: TableOptions = {"sqlite_autoincrement": True}

# For ids and deal values. Postgres's ordinary whole number stops at about 2.1
# billion. SQLite's doesn't, and only a plain INTEGER id numbers itself there.
BIG_NUMBER = BigInteger().with_variant(Integer(), "sqlite")

# On Postgres the tables have a schema of their own, which Supabase's Data API
# doesn't serve to the web.
SCHEMA = "accountable"
STRONGER_ENCRYPTION = ("verify-ca", "verify-full")

# FastAPI runs requests on separate threads, and renumbering a column reads it
# before writing it, so all writes go one at a time. On Postgres the lock is in
# the database, because more than one copy of the app can be writing. Its number
# means nothing, but every copy has to use the same one.
_write_lock = threading.Lock()
POSTGRES_WRITE_LOCK = 20261031
_engine: Engine | None = None


class DatabaseUnreachable(RuntimeError):
    """The team's database didn't answer. The message never holds its address."""


def utc_now() -> datetime:
    """The time in UTC, with no zone attached, which is how it's stored."""
    return datetime.now(UTC).replace(tzinfo=None)


def database_path() -> Path:
    return Path(os.environ.get("ACCOUNTABLE_DB") or DEFAULT_PATH).resolve()


def _sqlite_engine(path: Path, *, foreign_keys: bool = True, **connect_args: object) -> Engine:
    made = create_engine(URL.create("sqlite", database=str(path)), connect_args={"timeout": 30, **connect_args})

    @event.listens_for(made, "connect")
    def set_foreign_keys(connection: sqlite3.Connection, _record: object) -> None:
        connection.setconfig(sqlite3.SQLITE_DBCONFIG_ENABLE_FKEY, foreign_keys)

    return made


def postgres_url(database_url: str) -> URL:
    """The address as Supabase gives it, with the driver to use and encryption required."""
    try:
        url = make_url(database_url)
    except (ValueError, ArgumentError):
        url = None
    # Raised out here, because the errors above can hold part of the password.
    # An @ in the password that isn't encoded ends up in the host.
    if url is None or not url.drivername.startswith("postgres") or not url.host or "@" in url.host:
        raise settings.SettingsError(
            "DATABASE_URL isn't a Postgres address. Symbols in its password, such as # and @, have to be percent-encoded."
        )
    asked_for = url.query.get("sslmode")
    encryption = asked_for if asked_for in STRONGER_ENCRYPTION else "require"
    return url.set(drivername="postgresql+psycopg").update_query_dict({"sslmode": encryption})


def _postgres_engine(**options: Any) -> Engine:
    # settings.supabase() refuses in local mode, so nothing there can get past this line.
    url = postgres_url(settings.supabase().database_url)
    return create_engine(
        url,
        connect_args={"connect_timeout": 10},
        pool_pre_ping=True,  # One left idle can be closed at the other end.
        # Supabase's session pooler allows about 15 connections, shared by every copy that's running.
        pool_size=4,
        max_overflow=0,
        hide_parameters=True,  # Keeps the team's records out of the log.
        **options,
    )


def engine() -> Engine:
    global _engine
    if _engine is None:
        if settings.is_local():
            _engine = _sqlite_engine(database_path())
        else:
            _engine = _postgres_engine(execution_options={"schema_translate_map": {None: SCHEMA}})
    return _engine


def dispose() -> None:
    """Close every connection, so the next use opens the current database path."""
    global _engine
    if _engine is not None:
        _engine.dispose()
        _engine = None


@contextmanager
def _address_kept_out_of_errors() -> Generator[None]:
    """The driver's own message can hold the server's address, and unexpected errors are logged."""
    try:
        yield
    except (OperationalError, InterfaceError) as error:
        if settings.is_local():
            raise
        reason = type(error.orig).__name__
        raise DatabaseUnreachable(f"The database couldn't be reached, or stopped answering ({reason}).") from None


def _wait_to_write(connection: Connection) -> None:
    """Postgres lets go of the lock by itself when the transaction ends."""
    connection.execute(select(func.pg_advisory_xact_lock(POSTGRES_WRITE_LOCK)))


@contextmanager
def reading() -> Generator[Connection]:
    with _address_kept_out_of_errors(), engine().connect() as connection:
        yield connection


@contextmanager
def writing() -> Generator[Connection]:
    """One transaction, with every other write waiting for it."""
    if settings.is_local():
        with _write_lock, engine().begin() as connection:
            yield connection
    else:
        with _address_kept_out_of_errors(), engine().begin() as connection:
            _wait_to_write(connection)
            yield connection


def _migrate(connection: Connection, revision: str = "head") -> None:
    config = Config()
    config.set_main_option("script_location", str(MIGRATIONS).replace("%", "%%"))
    config.attributes["connection"] = connection
    command.upgrade(config, revision)


def _upgrade_file(path: Path, revision: str = "head") -> None:
    """Runs the migrations in one transaction, so one that stops partway changes nothing.

    SQLite makes most table changes by rebuilding the table. Foreign keys stay off
    meanwhile, because dropping the old table with them on would run its delete
    rules, blanking links and deleting activities. Autocommit off is what puts
    those table changes inside the transaction.
    """
    migrating = _sqlite_engine(path, foreign_keys=False, autocommit=False)
    try:
        with migrating.begin() as connection:
            _migrate(connection, revision)
    finally:
        migrating.dispose()


def _prepare_file(fill_new: Callable[[Connection], None]) -> bool:
    """It's new if the file isn't there.

    A new one is built under a temporary name and renamed once it's finished, so a
    first start that's interrupted leaves nothing that looks like a database.
    """
    path = database_path()
    path.parent.mkdir(parents=True, exist_ok=True)

    if path.exists():
        _upgrade_file(path)
        return False

    building = path.with_name(f"{path.stem}.building{path.suffix}")
    building.unlink(missing_ok=True)
    building.with_name(f"{building.name}-journal").unlink(missing_ok=True)

    target = _sqlite_engine(building)
    try:
        _upgrade_file(building)
        with target.begin() as connection:
            fill_new(connection)
    except BaseException:
        target.dispose()
        building.unlink(missing_ok=True)
        raise
    target.dispose()
    os.replace(building, path)
    return True


def _prepare_postgres(fill_new: Callable[[Connection], None]) -> bool:
    """It's new if no migration has ever run on it.

    It's all one transaction, so one that's interrupted changes nothing, and it
    holds the write lock, so two copies starting together can't both do it.
    """
    migrating = _postgres_engine()
    try:
        with _address_kept_out_of_errors(), migrating.begin() as connection:
            _wait_to_write(connection)
            connection.execute(CreateSchema(SCHEMA, if_not_exists=True))
            # Until the transaction ends, a table named without a schema is in this one.
            connection.execute(select(func.set_config("search_path", SCHEMA, True)))
            is_new = MigrationContext.configure(connection).get_current_revision() is None
            if is_new:
                print("Building a new database. This can take a few minutes.", flush=True)
            _migrate(connection)
            if is_new:
                fill_new(connection)
    finally:
        migrating.dispose()
    return is_new


def prepare_database(fill_new: Callable[[Connection], None]) -> bool:
    """Bring the database up to date, building and filling it first if it's new.

    An emptied database isn't new, so it stays empty.

    Returns True if the database was just built.
    """
    return _prepare_file(fill_new) if settings.is_local() else _prepare_postgres(fill_new)
