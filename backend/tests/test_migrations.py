from datetime import date, datetime

import pytest
from accountable import db
from accountable.crm.tables import activities, contacts, deals, organizations, stage_changes
from accountable.people import people
from alembic import op
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from conftest import insert_row
from sqlalchemy import MetaData, Table, column, delete, insert, inspect, select, table
from sqlalchemy.dialects import sqlite


def live() -> dict:
    inspector = inspect(db.engine())
    return {
        name: {
            "columns": {
                column["name"]: (str(column["type"]), column["nullable"]) for column in inspector.get_columns(name)
            },
            "indexes": {index["name"]: tuple(index["column_names"]) for index in inspector.get_indexes(name)},
            "checks": {check["name"]: check["sqltext"] for check in inspector.get_check_constraints(name)},
            "foreign_keys": {
                (tuple(key["constrained_columns"]), key["referred_table"], key["options"].get("ondelete"))
                for key in inspector.get_foreign_keys(name)
            },
        }
        for name in inspector.get_table_names()
        if name != "alembic_version"
    }


def declared() -> dict:
    result = {}
    for name, declared_table in db.metadata.tables.items():
        result[name] = {
            "columns": {
                column.name: (column.type.compile(dialect=sqlite.dialect()), column.nullable)
                for column in declared_table.columns
            },
            "indexes": {index.name: tuple(column.name for column in index.columns) for index in declared_table.indexes},
            "checks": {
                constraint.name: str(constraint.sqltext)
                for constraint in declared_table.constraints
                if constraint.__class__.__name__ == "CheckConstraint"
            },
            "foreign_keys": {
                (tuple(key.constraint.column_keys), key.column.table.name, key.ondelete)
                for key in declared_table.foreign_keys
            },
        }
    return result


def test_the_automatic_comparison_finds_no_differences(database):
    with db.engine().connect() as connection:
        context = MigrationContext.configure(connection, opts={"render_as_batch": True})
        assert compare_metadata(context, db.metadata) == []


def test_every_table_column_and_nullable_matches(database):
    actual, expected = live(), declared()
    assert set(actual) == set(expected)
    for name in expected:
        assert actual[name]["columns"] == expected[name]["columns"], name


def test_indexes_match(database):
    actual, expected = live(), declared()
    for name in expected:
        assert actual[name]["indexes"] == expected[name]["indexes"], name


def test_the_spec_indexes_exist(database):
    indexes = {name: set(table["indexes"].values()) for name, table in live().items()}
    assert ("stage", "position") in indexes["deals"]
    assert ("organization_id",) in indexes["contacts"]
    assert ("organization_id",) in indexes["deals"]
    assert ("main_contact_id",) in indexes["deals"]
    assert ("contact_id",) in indexes["activities"]
    assert ("deal_id",) in indexes["activities"]
    assert ("occurred_at",) in indexes["activities"]
    assert ("follow_up_date",) in indexes["activities"]
    assert ("deal_id",) in indexes["stage_changes"]
    assert ("changed_at",) in indexes["stage_changes"]


def test_the_check_constraint_matches(database):
    actual, expected = live(), declared()
    assert actual["activities"]["checks"] == {"ck_activities_one_parent": "(contact_id IS NULL) != (deal_id IS NULL)"}
    assert list(actual["activities"]["checks"].values()) == list(expected["activities"]["checks"].values())


def test_foreign_keys_and_their_delete_rules_match(database):
    actual, expected = live(), declared()
    for name in expected:
        assert actual[name]["foreign_keys"] == expected[name]["foreign_keys"], name


def built_tables() -> dict[str, str]:
    master = table("sqlite_master", column("type"), column("name"), column("sql"))
    with db.reading() as conn:
        rows = conn.execute(select(master.c.name, master.c.sql).where(master.c.type == "table"))
        return {row.name: row.sql for row in rows}


def test_every_table_is_set_never_to_reuse_an_id(database):
    built = built_tables()
    numbered = {name: table for name, table in db.metadata.tables.items() if table is not people}
    assert len(numbered) == 5
    for name, declared_table in numbered.items():
        assert declared_table.dialect_options["sqlite"]["autoincrement"] is True, name
        assert "AUTOINCREMENT" in built[name], name


RECORDS = (organizations, contacts, deals, activities, stage_changes)
WHEN = datetime(2026, 10, 31, 12, 0)


def everything() -> dict[str, list[dict]]:
    """Every row, with the columns each table has now, whichever migrations have run."""
    with db.reading() as conn:
        reflected = [Table(record.name, MetaData(), autoload_with=conn) for record in RECORDS]
        return {
            record.name: [dict(row) for row in conn.execute(select(record).order_by(record.c.id)).mappings()]
            for record in reflected
        }


def with_no_one_recorded(rows: dict[str, list[dict]]) -> dict[str, list[dict]]:
    """How rows from before sign-in should look after the upgrade."""
    return {
        name: [row if name == "stage_changes" else {**row, "created_by": None, "updated_by": None} for row in table]
        for name, table in rows.items()
    }


def nothing(_conn) -> None:
    pass


def add_one_of_each(conn) -> None:
    organization = insert_row(conn, organizations, name="Harbor & Pine")
    contact = insert_row(conn, contacts, name="Sam Carter", status="lead", organization_id=organization)
    deal = insert_row(
        conn,
        deals,
        name="Annual support",
        organization_id=organization,
        main_contact_id=contact,
        stage="proposal",
        value=36000,
        probability=40,
        close_date=date(2026, 12, 18),
        position=0,
    )
    conn.execute(insert(stage_changes).values(deal_id=deal, from_stage="new", to_stage="proposal", changed_at=WHEN))
    conn.execute(insert(activities).values(type="call", contact_id=contact, description="A call", occurred_at=WHEN))
    conn.execute(insert(activities).values(type="note", deal_id=deal, description="A note", occurred_at=WHEN))


def newest_ids() -> dict[str, int]:
    return {name: rows[-1]["id"] for name, rows in everything().items()}


@pytest.fixture(params=["0001", "0002", "0003"])
def older_database(request, tmp_path, monkeypatch):
    """A database from an earlier version, with every kind of link in it."""
    path = tmp_path / "older.db"
    monkeypatch.setenv("ACCOUNTABLE_DB", str(path))
    db.dispose()
    db._upgrade_file(path, request.param)
    with db.writing() as conn:
        add_one_of_each(conn)
    db.dispose()
    yield path
    db.dispose()


def test_upgrading_an_older_database_keeps_every_row_and_link(older_database):
    before = everything()
    db.dispose()

    assert db.prepare_database(nothing) is False

    assert all(before.values())
    assert everything() == with_no_one_recorded(before)
    with db.reading() as conn:
        assert conn.exec_driver_sql("PRAGMA foreign_key_check").all() == []


def test_an_upgraded_database_never_reuses_an_id(older_database):
    db.prepare_database(nothing)
    built = built_tables()
    assert all("AUTOINCREMENT" in built[record.name] for record in RECORDS)

    newest = newest_ids()
    with db.writing() as conn:
        for record in reversed(RECORDS):
            conn.execute(delete(record))
        add_one_of_each(conn)
    assert all(rows[0]["id"] > newest[name] for name, rows in everything().items())


@pytest.mark.parametrize("older_database", ["0002"], indirect=True)
def test_an_id_deleted_before_the_upgrade_is_not_used_again_after_it(older_database):
    with db.writing() as conn:
        add_one_of_each(conn)
    deleted = newest_ids()
    with db.writing() as conn:
        for record in reversed(RECORDS):
            conn.execute(delete(record).where(record.c.id == deleted[record.name]))
    db.dispose()

    db.prepare_database(nothing)
    with db.writing() as conn:
        add_one_of_each(conn)

    added = {name: [row["id"] for row in rows if row["id"] >= deleted[name]] for name, rows in everything().items()}
    for name, ids in added.items():
        assert ids and deleted[name] not in ids, name


def test_the_delete_rules_still_work_after_an_upgrade(older_database):
    db.prepare_database(nothing)

    with db.writing() as conn:
        conn.execute(delete(organizations))
    assert everything()["contacts"][0]["organization_id"] is None
    assert everything()["deals"][0]["organization_id"] is None

    with db.writing() as conn:
        conn.execute(delete(contacts))
    after = everything()
    assert after["deals"][0]["main_contact_id"] is None
    assert [row["description"] for row in after["activities"]] == ["A note"]

    with db.writing() as conn:
        conn.execute(delete(deals))
    after = everything()
    assert after["activities"] == [] and after["stage_changes"] == []


@pytest.mark.parametrize(
    ("older_database", "step"), [("0001", "batch_alter_table"), ("0002", "add_column")], indirect=["older_database"]
)
def test_an_upgrade_that_stops_partway_changes_nothing(older_database, step, monkeypatch):
    rows, built = everything(), built_tables()
    db.dispose()
    real = getattr(op, step)
    steps_reached = []

    def stops_at_the_third(*args, **kwargs):
        steps_reached.append(args[0])
        if len(steps_reached) == 3:
            raise RuntimeError("stopped partway")
        return real(*args, **kwargs)

    with monkeypatch.context() as patch:
        patch.setattr(op, step, stops_at_the_third)
        with pytest.raises(RuntimeError):
            db.prepare_database(nothing)

    assert len(steps_reached) == 3
    assert everything() == rows
    assert built_tables() == built

    # Nothing is left in the way of the next start.
    db.dispose()
    db.prepare_database(nothing)
    assert everything() == with_no_one_recorded(rows)
    assert "people" in built_tables()
