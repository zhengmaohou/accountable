"""The Postgres side, without a Postgres: no test ever connects to one.

These read the SQL that would be sent. What only a real Postgres can show is
checked by hand with npm start.
"""

import io
import re
import traceback

import psycopg
import pytest
from accountable import cli, db, settings
from accountable.crm.tables import organizations
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from sqlalchemy import delete, event, insert, inspect, select
from sqlalchemy.dialects.postgresql.psycopg import dialect as psycopg_dialect
from sqlalchemy.schema import CreateTable
from sqlalchemy.types import NullType
from test_every_route import ROUTES

PASSWORD = "invented-password"
AS_GIVEN = f"postgresql://postgres.invented:{PASSWORD}@pooler.db.example:5432/postgres"


@pytest.fixture
def on_supabase(monkeypatch):
    """Local mode off, with invented settings, and nothing that can really connect."""
    monkeypatch.setenv("DATABASE_URL", AS_GIVEN)
    monkeypatch.setenv("SUPABASE_URL", "https://invented.example")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_invented")
    monkeypatch.delenv("ACCOUNTABLE_LOCAL")

    def refuses(*_args, **_kwargs):
        raise psycopg.OperationalError(f"connection to {AS_GIVEN} failed")

    monkeypatch.setattr(psycopg, "connect", refuses)
    db.dispose()
    yield
    db.dispose()


@pytest.fixture(scope="module")
def migrations() -> str:
    """The SQL that every migration would send to a new Postgres database."""
    script = io.StringIO()
    context = MigrationContext.configure(
        dialect_name="postgresql", opts={"as_sql": True, "output_buffer": script, "target_metadata": db.metadata}
    )
    revisions = list(ScriptDirectory(str(db.MIGRATIONS)).walk_revisions())
    with Operations.context(context):
        for revision in reversed(revisions):
            revision.module.upgrade()
    return script.getvalue()


def columns(sql: str, table: str) -> dict[str, str]:
    """Each column's type in the CREATE TABLE for this table, and in any later ALTER TABLE."""
    body = re.search(rf"CREATE TABLE {table} \((.*?)\n\)", sql, re.DOTALL)
    assert body, table
    created = re.findall(
        r"^\s*(\w+) (BIGSERIAL|BIGINT|SERIAL|INTEGER|TEXT|BOOLEAN|DATE|TIMESTAMP)", body[1], re.MULTILINE
    )
    added = re.findall(rf"ALTER TABLE {table} ADD COLUMN (\w+) (\w+)", sql)
    return dict(created + added)


def test_the_migrations_have_no_step_that_only_sqlite_needs(migrations):
    assert "DROP TABLE" not in migrations
    assert "_alembic_tmp" not in migrations
    assert "AUTOINCREMENT" not in migrations


def test_the_migrations_create_people_and_the_two_columns(migrations):
    assert columns(migrations, "people")["id"] == "TEXT"
    for table in ("organizations", "contacts", "deals", "activities"):
        for column in ("created_by", "updated_by"):
            assert re.search(rf"ALTER TABLE {table} ADD COLUMN {column} TEXT REFERENCES people\b", migrations)


def test_ids_links_and_values_are_64_bit(migrations):
    found = {name: columns(migrations, name) for name in db.metadata.tables if name != "people"}
    assert len(found) == 5
    for table, types in found.items():
        assert types["id"] == "BIGSERIAL", table
        assert {types[name] for name in types if name.endswith("_id")} <= {"BIGINT"}, table
    assert found["deals"]["value"] == "BIGINT"


def test_every_table_has_row_level_security_on(migrations):
    """A new table needs its own migration step, or this fails."""
    secured = re.findall(r"ALTER TABLE (\w+) ENABLE ROW LEVEL SECURITY", migrations)
    assert sorted(secured) == sorted([*db.metadata.tables, "alembic_version"])


def test_the_tables_as_declared_match_what_the_migrations_build(migrations):
    for name, table in db.metadata.tables.items():
        declared = str(CreateTable(table).compile(dialect=psycopg_dialect()))
        assert columns(declared, name) == columns(migrations, name), name


@pytest.mark.parametrize("scheme", ["postgresql", "postgres"])
def test_the_address_as_given_gets_the_driver_and_encryption(scheme):
    url = db.postgres_url(AS_GIVEN.replace("postgresql", scheme))
    assert url.drivername == "postgresql+psycopg"
    assert url.query["sslmode"] == "require"
    assert (url.host, url.port, url.username, url.password) == (
        "pooler.db.example",
        5432,
        "postgres.invented",
        PASSWORD,
    )


@pytest.mark.parametrize(
    ("asked_for", "used"),
    [("disable", "require"), ("prefer", "require"), ("verify-ca", "verify-ca"), ("verify-full", "verify-full")],
)
def test_encryption_can_be_made_stronger_but_not_weaker(asked_for, used):
    assert db.postgres_url(f"{AS_GIVEN}?sslmode={asked_for}").query["sslmode"] == used


def test_a_percent_encoded_password_is_read_back():
    assert db.postgres_url("postgresql://someone:p%23a%40b@db.example/postgres").password == "p#a@b"


@pytest.mark.parametrize(
    "wrong",
    [
        "postgresql://someone:s3cret@xyzzy:word@db.example/postgres",
        "postgresql://someone:s3cret@xyzzy@db.example:5432/postgres",
        "postgresql://",
        "sqlite:///xyzzy.db",
        "xyzzy",
    ],
)
def test_an_address_that_cannot_be_read_is_never_shown(wrong):
    with pytest.raises(settings.SettingsError, match="DATABASE_URL") as error:
        db.postgres_url(wrong)
    logged = "".join(traceback.format_exception(error.value))
    assert "s3cret" not in logged
    assert "xyzzy" not in logged


def test_local_mode_never_makes_an_engine_for_postgres(on_supabase, monkeypatch, tmp_path):
    monkeypatch.setenv("ACCOUNTABLE_LOCAL", "1")
    monkeypatch.setenv("ACCOUNTABLE_DB", str(tmp_path / "local.db"))

    assert db.prepare_database(lambda _conn: None) is True
    assert db.engine().dialect.name == "sqlite"
    with pytest.raises(settings.SettingsError):
        db._postgres_engine()


def test_the_app_uses_postgres_with_its_own_schema_outside_local_mode(on_supabase):
    engine = db.engine()
    assert engine.dialect.name == "postgresql"
    assert engine.url.query["sslmode"] == "require"
    assert engine.get_execution_options()["schema_translate_map"] == {None: "accountable"}
    assert PASSWORD not in repr(engine)


def test_a_database_that_cannot_be_reached_says_so_without_its_address(on_supabase):
    def read():
        with db.reading():
            pass

    def write():
        with db.writing():
            pass

    for attempt in (read, write, lambda: db.prepare_database(cli.fill_sample)):
        with pytest.raises(db.DatabaseUnreachable, match="couldn't be reached") as error:
            attempt()
        logged = "".join(traceback.format_exception(error.value))
        assert PASSWORD not in logged
        assert "pooler.db.example" not in logged


@pytest.fixture
def stand_in(on_supabase, tmp_path, monkeypatch) -> list[str]:
    """A SQLite file in Postgres's place, to run the order things happen in. Returns the Postgres steps it was sent."""
    steps = []

    def engine(**_options):
        made = db._sqlite_engine(tmp_path / "stand-in.db", foreign_keys=False, autocommit=False)

        @event.listens_for(made, "connect")
        def add_postgres_functions(connection, _record):
            connection.create_function("pg_advisory_xact_lock", 1, lambda _number: steps.append("lock"))
            connection.create_function("set_config", 3, lambda *setting: steps.append(f"{setting[0]}={setting[1]}"))

        @event.listens_for(made, "before_cursor_execute", retval=True)
        def skip_the_schema(_connection, _cursor, statement, parameters, _context, _many):
            if statement.startswith("CREATE SCHEMA"):
                steps.append(statement)
                return "SELECT 1", ()
            return statement, parameters

        return made

    monkeypatch.setattr(db, "_postgres_engine", engine)
    return steps


def add_one(conn) -> None:
    conn.execute(insert(organizations).values(name="Filled"))


def names() -> list[str]:
    with db.reading() as conn:
        return list(conn.scalars(select(organizations.c.name)))


def test_the_lock_and_the_schema_come_before_the_migrations(stand_in):
    db.prepare_database(lambda _conn: stand_in.append("fill"))
    assert stand_in == ["lock", "CREATE SCHEMA IF NOT EXISTS accountable", "search_path=accountable", "fill"]


def test_it_says_a_new_database_takes_a_while_before_the_wait(stand_in, capsys):
    printed_before_filling = []
    db.prepare_database(lambda _conn: printed_before_filling.append(capsys.readouterr().out))
    assert "can take a few minutes" in printed_before_filling[0]

    db.prepare_database(lambda _conn: None)
    assert capsys.readouterr().out == ""


def test_a_new_database_is_filled_once_and_an_emptied_one_stays_empty(stand_in):
    assert db.prepare_database(add_one) is True
    assert db.prepare_database(add_one) is False
    assert names() == ["Filled"]

    with db.writing() as conn:
        conn.execute(delete(organizations))
    assert db.prepare_database(add_one) is False
    assert names() == []


def test_an_interrupted_first_start_leaves_nothing_behind(stand_in):
    def fail(conn):
        add_one(conn)
        raise RuntimeError("stopped partway")

    with pytest.raises(RuntimeError):
        db.prepare_database(fail)

    assert inspect(db.engine()).get_table_names() == []
    assert db.prepare_database(add_one) is True
    assert names() == ["Filled"]


def test_every_write_waits_for_the_lock_and_reads_do_not(stand_in):
    db.prepare_database(add_one)
    stand_in.clear()
    names()
    assert stand_in == []
    with db.writing():
        assert stand_in == ["lock"]


def test_every_query_can_be_sent_to_postgres(api, make):
    """Uses every route on SQLite and writes each query out for Postgres.

    Postgres won't join two lists when an empty column in one has no type.
    """
    organization = make.organization()
    contact = make.contact(organization_id=organization)
    deal = make.deal(organization_id=organization, main_contact_id=contact)
    activity = make.activity(deal_id=deal)
    make.activity(contact_id=contact)
    ids = {"organization_id": organization, "contact_id": contact, "deal_id": deal, "activity_id": activity}
    bodies = {
        ("POST", "/api/organizations"): {"name": "Quill Books"},
        ("POST", "/api/contacts"): {"name": "Ada Quill", "organization_id": organization},
        ("POST", "/api/deals"): {
            "name": "Refit",
            "organization_id": organization,
            "main_contact_id": contact,
            "value": 500,
            "close_date": "2026-12-01",
        },
        ("POST", "/api/activities"): {"description": "Rang them", "deal_id": deal},
        ("POST", "/api/deals/{deal_id}/move"): {"stage": "won", "before_deal_id": None},
        ("PATCH", "/api/organizations/{organization_id}"): {"notes": "Moved office"},
        ("PATCH", "/api/contacts/{contact_id}"): {"job_title": "Buyer"},
        ("PATCH", "/api/deals/{deal_id}"): {"stage": "proposal"},
        ("PATCH", "/api/activities/{activity_id}"): {"follow_up_date": "2026-12-01"},
    }
    deletes = [f"/api/{kind}" for kind in ("activities/", "deals/", "contacts/", "organizations/")]
    others = [route for route in ROUTES if route[0] != "DELETE"]
    last = [route for start in deletes for route in ROUTES if route[0] == "DELETE" and route[1].startswith(start)]
    assert sorted(others + last) == ROUTES

    seen = []
    event.listen(db.engine(), "before_execute", lambda _conn, statement, *_rest: seen.append(statement))
    for method, path in others + last:
        reply = api.request(method, path.format(**ids), json=bodies.get((method, path)))
        assert reply.is_success, (method, path, reply.text)

    assert len(seen) > len(ROUTES)
    for statement in seen:
        compiled = statement.compile(dialect=psycopg_dialect())
        untyped = [
            name for name, bind in compiled.binds.items() if bind.value is None and isinstance(bind.type, NullType)
        ]
        assert untyped == [], str(compiled)
