import io
from datetime import date, datetime

import pytest
from accountable import db
from accountable.bills.tables import bills, number_key
from accountable.company import documents
from accountable.company.tables import company_settings, number_counters
from accountable.crm.tables import activities, contacts, deals, organizations, stage_changes
from accountable.invoices.tables import invoice_lines, invoice_payments, invoices
from accountable.products.tables import products
from accountable.quotes.tables import quote_lines, quotes
from accountable.users import users
from alembic import command, op
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from conftest import insert_row
from sqlalchemy import column, delete, func, insert, inspect, select, table, update
from sqlalchemy.exc import IntegrityError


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
            "columns": {column.name: (str(column.type), column.nullable) for column in declared_table.columns},
            "indexes": {index.name: tuple(column.name for column in index.columns) for index in declared_table.indexes},
            "checks": {
                constraint.name: str(constraint.sqltext.compile(compile_kwargs={"literal_binds": True}))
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
    assert ("deal_id",) in indexes["quotes"]
    assert ("quote_id", "position") in indexes["quote_lines"]
    assert ("product_id",) in indexes["quote_lines"]
    assert ("deal_id",) in indexes["invoices"]
    assert ("invoice_id",) in indexes["invoice_lines"]
    assert ("product_id",) in indexes["invoice_lines"]
    assert ("invoice_id",) in indexes["invoice_payments"]
    assert ("paid_on",) in indexes["invoice_payments"]


def test_product_names_have_a_unique_index(database):
    unique = {
        tuple(index["column_names"]): index["unique"] for index in inspect(db.engine()).get_indexes(products.name)
    }
    assert unique[("name_key",)]


def test_each_kind_of_document_has_one_counter(database):
    unique = {
        tuple(index["column_names"]): index["unique"]
        for index in inspect(db.engine()).get_indexes(number_counters.name)
    }
    assert unique[("kind",)]


def test_one_suppliers_bill_numbers_have_a_unique_index(database):
    unique = {tuple(index["column_names"]): index["unique"] for index in inspect(db.engine()).get_indexes(bills.name)}
    assert unique[("organization_id", "number_key")]


def test_invoice_numbers_have_a_unique_index(database):
    unique = {
        tuple(index["column_names"]): index["unique"] for index in inspect(db.engine()).get_indexes(invoices.name)
    }
    assert unique[("number",)]


def test_an_invoice_holds_its_deal_and_takes_its_lines_with_it(database):
    """No delete rule on the deal, so the database refuses that delete too (D4), and a draft's lines go with it."""
    keys = live()
    assert (("deal_id",), "deals", None) in keys["invoices"]["foreign_keys"]
    assert (("invoice_id",), "invoices", "CASCADE") in keys["invoice_lines"]["foreign_keys"]
    assert (("product_id",), "products", None) in keys["invoice_lines"]["foreign_keys"]
    assert (("invoice_id",), "invoices", None) in keys["invoice_payments"]["foreign_keys"]


def test_every_foreign_key_has_an_index(database):
    """One that starts with the key's columns will do, as the unique index on a bill's supplier and number does."""
    for name, built in live().items():
        indexed = set(built["indexes"].values())
        for columns, _referred, _ondelete in built["foreign_keys"]:
            assert any(index[: len(columns)] == columns for index in indexed), (name, columns)
    assert ("organization_id",) not in set(live()["bills"]["indexes"].values())  # The unique one is all it needs.


def test_users_and_who_added_each_record_are_built(database):
    built = live()
    assert built["users"]["columns"]["id"] == ("TEXT", False)
    assert built["users"]["columns"]["email"] == ("TEXT", False)
    for record in (
        "organizations",
        "contacts",
        "deals",
        "activities",
        "products",
        "bills",
        "quotes",
        "invoices",
        "invoice_payments",
    ):
        assert (("created_by",), "users", None) in built[record]["foreign_keys"], record
        assert (("updated_by",), "users", None) in built[record]["foreign_keys"], record
    assert (("created_by",), "users", None) in built["stage_changes"]["foreign_keys"]
    assert built["deals"]["columns"]["value"] == ("BIGINT", False)
    assert built["products"]["columns"]["unit_price_cents"] == ("BIGINT", False)
    assert built["quotes"]["columns"]["subtotal_cents"] == ("BIGINT", False)
    assert built["quote_lines"]["columns"]["unit_price_cents"] == ("BIGINT", False)


def test_a_bill_is_built_with_its_supplier_required_and_its_money_in_64_bits(database):
    built = live()["bills"]
    assert built["columns"]["organization_id"] == ("INTEGER", False)
    assert built["columns"]["amount_cents"] == ("BIGINT", False)
    assert built["columns"]["tax_cents"] == ("BIGINT", False)
    assert built["columns"]["paid_on"] == ("DATE", True)
    # No delete rule, so the database too refuses to delete an organization that has bills (D4).
    assert (("organization_id",), "organizations", None) in built["foreign_keys"]


def test_the_database_refuses_to_delete_an_organization_that_has_bills(database):
    with db.writing() as conn:
        supplier = insert_row(conn, organizations, name="Lumen Stack")
        insert_row(
            conn,
            bills,
            organization_id=supplier,
            number="LS-20418",
            number_key=number_key("LS-20418"),
            bill_date=date(2026, 10, 1),
            due_date=date(2026, 10, 31),
            amount_cents=125000,
            tax_cents=0,
            category="software",
        )
    with pytest.raises(IntegrityError), db.writing() as conn:
        conn.execute(delete(organizations).where(organizations.c.id == supplier))


def test_the_database_refuses_a_second_bill_with_a_suppliers_number(database):
    bill = {
        "number": "LS-20418",
        "number_key": number_key("LS-20418"),
        "bill_date": date(2026, 10, 1),
        "due_date": date(2026, 10, 31),
        "amount_cents": 125000,
        "tax_cents": 0,
        "category": "software",
    }
    with db.writing() as conn:
        supplier = insert_row(conn, organizations, name="Lumen Stack")
        another = insert_row(conn, organizations, name="Signal Yard")
        insert_row(conn, bills, organization_id=supplier, **bill)
        insert_row(conn, bills, organization_id=another, **bill)  # Two suppliers can each have the number.
    with pytest.raises(IntegrityError), db.writing() as conn:
        insert_row(conn, bills, organization_id=supplier, **{**bill, "number": "ls-20418"})


def test_the_check_constraints_match(database):
    actual, expected = live(), declared()
    assert actual["activities"]["checks"] == {"ck_activities_one_parent": "(contact_id IS NULL) != (deal_id IS NULL)"}
    assert actual["company_settings"]["checks"] == {"ck_company_settings_one_row": "id = 1"}
    assert actual["quotes"]["checks"] == {"ck_quotes_status": "status IN ('draft', 'sent', 'accepted', 'declined')"}
    for name in expected:
        assert actual[name]["checks"] == expected[name]["checks"], name


def test_foreign_keys_and_their_delete_rules_match(database):
    actual, expected = live(), declared()
    for name in expected:
        assert actual[name]["foreign_keys"] == expected[name]["foreign_keys"], name


def test_a_quote_holds_its_deal_and_goes_with_no_delete_rule(database):
    """So the database refuses the delete of a deal with quotes too, should one get past the route's check (D4)."""
    built = live()
    assert (("deal_id",), "deals", None) in built["quotes"]["foreign_keys"]
    assert (("quote_id",), "quotes", "CASCADE") in built["quote_lines"]["foreign_keys"]
    assert (("product_id",), "products", None) in built["quote_lines"]["foreign_keys"]
    assert built["quotes"]["columns"]["deal_id"] == ("INTEGER", False)


def a_deal(conn) -> int:
    return insert_row(
        conn,
        deals,
        name="Annual support",
        stage="proposal",
        value=1,
        probability=40,
        close_date=WHEN.date(),
        position=0,
    )


def a_quote(conn, deal: int, status: str) -> int:
    dates = {"quote_date": WHEN.date(), "valid_until": WHEN.date()}
    return insert_row(conn, quotes, number="QT-0001", deal_id=deal, status=status, subtotal_cents=0, **dates)


def test_the_database_keeps_a_deal_to_one_accepted_quote(database):
    """QT19: any number of drafts, sent and declined quotes, and one accepted."""
    with db.writing() as conn:
        deal, other_deal = a_deal(conn), a_deal(conn)
        for status in ("draft", "draft", "sent", "sent", "declined", "declined", "accepted"):
            a_quote(conn, deal, status)
        a_quote(conn, other_deal, "accepted")
        waiting = a_quote(conn, deal, "sent")
    with pytest.raises(IntegrityError), db.writing() as conn:
        conn.execute(update(quotes).where(quotes.c.id == waiting).values(status="accepted"))


def test_the_database_refuses_a_status_that_isnt_one_of_the_four(database):
    with pytest.raises(IntegrityError), db.writing() as conn:
        a_quote(conn, a_deal(conn), "expired")


def test_the_database_refuses_to_delete_a_deal_with_a_quote(database):
    with db.writing() as conn:
        deal = a_deal(conn)
        a_quote(conn, deal, "draft")
    with pytest.raises(IntegrityError), db.writing() as conn:
        conn.execute(delete(deals).where(deals.c.id == deal))


def built_tables() -> dict[str, str]:
    master = table("sqlite_master", column("type"), column("name"), column("sql"))
    with db.reading() as conn:
        rows = conn.execute(select(master.c.name, master.c.sql).where(master.c.type == "table"))
        return {row.name: row.sql for row in rows}


# Users keep the id Supabase gave them, so only the numbered tables need this.
NUMBERED = sorted(set(db.metadata.tables) - {"users"})


def test_every_numbered_table_is_set_never_to_reuse_an_id(database):
    built = built_tables()
    for name in NUMBERED:
        assert db.metadata.tables[name].dialect_options["sqlite"]["autoincrement"] is True, name
        assert "AUTOINCREMENT" in built[name], name


RECORDS = (organizations, contacts, deals, activities, stage_changes)
WHO = ("created_by", "updated_by")
WHEN = datetime(2026, 10, 31, 12, 0)


def everything() -> dict[str, list[tuple]]:
    """Every row, in the columns a database from before sign-in already has."""
    with db.reading() as conn:
        return {
            record.name: [
                tuple(row)
                for row in conn.execute(select(*(c for c in record.c if c.name not in WHO)).order_by(record.c.id))
            ]
            for record in RECORDS
        }


def who_added_and_changed() -> list:
    with db.reading() as conn:
        return [
            value
            for record in RECORDS
            for row in conn.execute(select(*(c for c in record.c if c.name in WHO)))
            for value in row
        ]


def nothing(_conn) -> None:
    pass


def fill_at(path, revision: str) -> None:
    """A database at an older revision, with every kind of link in it."""
    db._upgrade(path, revision)
    with db.writing() as conn:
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
        conn.execute(
            insert(activities),
            [
                {
                    "type": "call",
                    "contact_id": contact,
                    "deal_id": None,
                    "description": "On the contact",
                    "occurred_at": WHEN,
                },
                {
                    "type": "note",
                    "contact_id": None,
                    "deal_id": deal,
                    "description": "On the deal",
                    "occurred_at": WHEN,
                },
            ],
        )
    db.dispose()


@pytest.fixture
def older_database(tmp_path, monkeypatch):
    """A database from before ids were kept."""
    path = tmp_path / "older.db"
    monkeypatch.setenv("ACCOUNTABLE_DB", str(path))
    db.dispose()
    fill_at(path, "0001")
    yield path
    db.dispose()


@pytest.fixture
def database_from_before_sign_in(tmp_path, monkeypatch):
    path = tmp_path / "before-sign-in.db"
    monkeypatch.setenv("ACCOUNTABLE_DB", str(path))
    db.dispose()
    fill_at(path, "0002")
    yield path
    db.dispose()


def test_upgrading_an_older_database_keeps_every_row_and_link(older_database):
    before = everything()
    db.dispose()

    assert db.prepare_database(nothing) is False

    assert all(before.values())
    assert everything() == before
    with db.reading() as conn:
        assert conn.exec_driver_sql("PRAGMA foreign_key_check").all() == []


def test_an_upgraded_database_never_reuses_an_id(older_database):
    db.prepare_database(nothing)
    built = built_tables()
    assert all("AUTOINCREMENT" in built[record.name] for record in RECORDS)

    with db.writing() as conn:
        newest = conn.execute(select(deals.c.id)).scalar_one()
        conn.execute(delete(deals))
        added = insert_row(
            conn, deals, name="Next", stage="new", value=1, probability=5, close_date=date(2026, 12, 18), position=0
        )
    assert added > newest


def test_the_delete_rules_still_work_after_an_upgrade(older_database):
    db.prepare_database(nothing)

    with db.writing() as conn:
        conn.execute(delete(organizations))
    assert everything()["contacts"][0][5] is None  # organization_id
    assert everything()["deals"][0][2] is None  # organization_id

    with db.writing() as conn:
        conn.execute(delete(contacts))
    after = everything()
    assert after["deals"][0][3] is None  # main_contact_id
    assert [row[4] for row in after["activities"]] == ["On the deal"]

    with db.writing() as conn:
        conn.execute(delete(deals))
    after = everything()
    assert after["activities"] == [] and after["stage_changes"] == []


def test_an_upgrade_that_stops_partway_changes_nothing(older_database, monkeypatch):
    before = everything()
    db.dispose()
    real = op.batch_alter_table
    tables_reached = []

    def stops_at_the_third_table(*args, **kwargs):
        tables_reached.append(args[0])
        if len(tables_reached) == 3:
            raise RuntimeError("stopped partway")
        return real(*args, **kwargs)

    with monkeypatch.context() as patch:
        patch.setattr(op, "batch_alter_table", stops_at_the_third_table)
        with pytest.raises(RuntimeError):
            db.prepare_database(nothing)

    assert len(tables_reached) == 3
    assert everything() == before
    assert not [name for name in inspect(db.engine()).get_table_names() if name.startswith("_alembic")]
    assert "AUTOINCREMENT" not in built_tables()["organizations"]

    # Nothing is left in the way of the next start.
    db.dispose()
    db.prepare_database(nothing)
    assert everything() == before
    assert "AUTOINCREMENT" in built_tables()["stage_changes"]


def test_an_upgrade_adds_the_products_table_with_no_products_in_it(older_database):
    """Sample products only go into a new database (M1), so an existing one starts with none."""
    db.prepare_database(nothing)
    assert products.name in inspect(db.engine()).get_table_names()
    with db.reading() as conn:
        assert conn.execute(select(func.count()).select_from(products)).scalar_one() == 0


def test_upgrading_from_before_sign_in_keeps_every_row_with_no_one_recorded(database_from_before_sign_in):
    before = everything()

    assert db.prepare_database(nothing) is False

    assert all(before.values())
    assert everything() == before
    assert who_added_and_changed() and set(who_added_and_changed()) == {None}
    with db.reading() as conn:
        assert conn.execute(select(func.count()).select_from(users)).scalar_one() == 0
        assert conn.exec_driver_sql("PRAGMA foreign_key_check").all() == []
    assert "AUTOINCREMENT" in built_tables()["deals"]


def test_an_upgrade_to_sign_in_that_stops_partway_changes_nothing(database_from_before_sign_in, monkeypatch):
    before = everything()
    db.dispose()
    real = op.batch_alter_table
    tables_reached = []

    def stops_at_the_third_table(*args, **kwargs):
        tables_reached.append(args[0])
        if len(tables_reached) == 3:
            raise RuntimeError("stopped partway")
        return real(*args, **kwargs)

    with monkeypatch.context() as patch:
        patch.setattr(op, "batch_alter_table", stops_at_the_third_table)
        with pytest.raises(RuntimeError):
            db.prepare_database(nothing)

    assert tables_reached == ["organizations", "contacts", "deals"]
    assert "users" not in inspect(db.engine()).get_table_names()
    assert "created_by" not in [c["name"] for c in inspect(db.engine()).get_columns("organizations")]
    assert everything() == before

    db.dispose()
    db.prepare_database(nothing)
    assert everything() == before


# B13: what a database that already existed starts with, and the clearing steps put back.
BLANK_SETTINGS = {
    "id": 1,
    "company_name": None,
    "address": None,
    "email": None,
    "phone": None,
    "tax_label": "Sales tax",
    "tax_rate": 0,
    "payment_terms_days": 30,
    "quote_prefix": "QT-",
    "invoice_prefix": "INV-",
    "design": "classic",
    "accent_color": "#073B4C",
    "logo": None,
    "logo_type": None,
    "logo_fingerprint": None,
    "opening_balance_cents": None,
    "opening_balance_on": None,
    "updated_by": None,
}


def the_settings() -> list[dict]:
    with db.reading() as conn:
        return [dict(row._mapping) for row in conn.execute(select(company_settings))]


@pytest.fixture
def database_from_before_settings(tmp_path, monkeypatch):
    path = tmp_path / "before-settings.db"
    monkeypatch.setenv("ACCOUNTABLE_DB", str(path))
    db.dispose()
    fill_at(path, "0004")
    yield path
    db.dispose()


def test_upgrading_from_before_the_settings_keeps_every_row_and_adds_the_blank_settings(database_from_before_settings):
    before = everything()
    assert "company_settings" not in inspect(db.engine()).get_table_names()
    db.dispose()

    assert db.prepare_database(nothing) is False

    assert all(before.values())
    assert everything() == before
    assert set(who_added_and_changed()) == {None}
    [settings] = the_settings()
    added_at = settings.pop("created_at")
    assert settings.pop("updated_at") == added_at
    assert settings == BLANK_SETTINGS
    with db.reading() as conn:
        assert conn.exec_driver_sql("PRAGMA foreign_key_check").all() == []


@pytest.fixture
def database_from_before_the_counters(tmp_path, monkeypatch):
    path = tmp_path / "before-counters.db"
    monkeypatch.setenv("ACCOUNTABLE_DB", str(path))
    db.dispose()
    fill_at(path, "0005")
    yield path
    db.dispose()


def test_upgrading_from_before_the_counters_keeps_every_row_and_starts_each_count_at_1(
    database_from_before_the_counters,
):
    before = everything()
    assert "number_counters" not in inspect(db.engine()).get_table_names()
    db.dispose()

    assert db.prepare_database(nothing) is False

    assert all(before.values())
    assert everything() == before
    with db.writing() as conn:
        assert conn.execute(select(func.count()).select_from(number_counters)).scalar_one() == 0
        assert documents.take_number(conn, "quote") == "QT-0001"


@pytest.fixture
def database_from_before_bills(tmp_path, monkeypatch):
    path = tmp_path / "before-bills.db"
    monkeypatch.setenv("ACCOUNTABLE_DB", str(path))
    db.dispose()
    fill_at(path, "0006")
    yield path
    db.dispose()


def test_upgrading_from_before_bills_keeps_every_row_and_adds_no_bills_or_suppliers(database_from_before_bills):
    """Sample bills, and the suppliers they're from, only go into a new database (M1)."""
    before = everything()
    assert bills.name not in inspect(db.engine()).get_table_names()
    db.dispose()

    assert db.prepare_database(nothing) is False

    assert all(before.values())
    assert everything() == before
    assert [row[1] for row in everything()["organizations"]] == ["Harbor & Pine"]  # name
    with db.reading() as conn:
        assert conn.execute(select(func.count()).select_from(bills)).scalar_one() == 0
        assert conn.exec_driver_sql("PRAGMA foreign_key_check").all() == []
    assert "AUTOINCREMENT" in built_tables()["bills"]


@pytest.fixture
def database_from_before_quotes(tmp_path, monkeypatch):
    path = tmp_path / "before-quotes.db"
    monkeypatch.setenv("ACCOUNTABLE_DB", str(path))
    db.dispose()
    fill_at(path, "0007")
    yield path
    db.dispose()


def test_upgrading_from_before_quotes_keeps_every_row_and_the_count_of_numbers(database_from_before_quotes):
    """Invoices may have taken numbers already, and a quote's first number is still 1."""
    with db.writing() as conn:
        assert [documents.take_number(conn, "invoice") for _ in range(2)] == ["INV-0001", "INV-0002"]
    before = everything()
    assert "quotes" not in inspect(db.engine()).get_table_names()
    db.dispose()

    assert db.prepare_database(nothing) is False

    assert all(before.values())
    assert everything() == before
    with db.writing() as conn:
        for added in (quotes, quote_lines):
            assert conn.execute(select(func.count()).select_from(added)).scalar_one() == 0
        assert documents.take_number(conn, "invoice") == "INV-0003"
        assert documents.take_number(conn, "quote") == "QT-0001"
        assert conn.exec_driver_sql("PRAGMA foreign_key_check").all() == []


SAVED_SETTINGS = {"company_name": "Northwind Traders", "tax_rate": 7250, "invoice_prefix": "NW-"}


@pytest.fixture
def database_from_before_invoices(tmp_path, monkeypatch):
    """With records and settings someone has saved, and the bills' and quotes' tables, as the team's database has."""
    path = tmp_path / "before-invoices.db"
    monkeypatch.setenv("ACCOUNTABLE_DB", str(path))
    db.dispose()
    fill_at(path, "0008")
    saved = table("company_settings", *(column(name) for name in SAVED_SETTINGS))
    with db.writing() as conn:
        conn.execute(update(saved).values(**SAVED_SETTINGS))
    db.dispose()
    yield path
    db.dispose()


def test_upgrading_from_before_invoices_keeps_every_row_and_gives_the_settings_the_default_look(
    database_from_before_invoices,
):
    before = everything()
    assert "invoices" not in inspect(db.engine()).get_table_names()
    db.dispose()

    assert db.prepare_database(nothing) is False

    assert all(before.values())
    assert everything() == before
    [settings] = the_settings()
    assert {name: settings[name] for name in SAVED_SETTINGS} == SAVED_SETTINGS
    assert (settings["design"], settings["accent_color"]) == ("classic", "#073B4C")
    assert (settings["logo"], settings["logo_type"], settings["logo_fingerprint"]) == (None, None, None)
    with db.reading() as conn:
        for added in (invoices, invoice_lines, invoice_payments):
            assert conn.execute(select(func.count()).select_from(added)).scalar_one() == 0
        assert conn.exec_driver_sql("PRAGMA foreign_key_check").all() == []


def settings_built_so_far() -> dict:
    """The settings' one row in whatever columns this older database has."""
    names = [found["name"] for found in inspect(db.engine()).get_columns("company_settings")]
    older = table("company_settings", *(column(name) for name in names))
    with db.reading() as conn:
        return dict(conn.execute(select(older)).one()._mapping)


@pytest.fixture
def database_from_before_the_opening_balance(tmp_path, monkeypatch):
    """With settings someone has saved, as the team's database has."""
    path = tmp_path / "before-opening-balance.db"
    monkeypatch.setenv("ACCOUNTABLE_DB", str(path))
    db.dispose()
    fill_at(path, "0009")
    saved = table("company_settings", *(column(name) for name in SAVED_SETTINGS))
    with db.writing() as conn:
        conn.execute(update(saved).values(**SAVED_SETTINGS))
    db.dispose()
    yield path
    db.dispose()


def test_upgrading_from_before_the_opening_balance_keeps_the_settings_and_leaves_it_blank(
    database_from_before_the_opening_balance,
):
    before, settings_before = everything(), settings_built_so_far()
    assert "opening_balance_cents" not in settings_before
    db.dispose()

    assert db.prepare_database(nothing) is False

    assert all(before.values())
    assert everything() == before
    assert settings_built_so_far() == {**settings_before, "opening_balance_cents": None, "opening_balance_on": None}
    with db.reading() as conn:
        assert conn.exec_driver_sql("PRAGMA foreign_key_check").all() == []


def test_a_new_database_starts_with_the_blank_settings_before_the_sample_data(database):
    [settings] = the_settings()
    assert {name: settings[name] for name in BLANK_SETTINGS} == BLANK_SETTINGS


def test_the_migrations_have_one_head():
    """Two branches each adding the next migration would leave two, and the backend wouldn't start."""
    config = Config()
    config.set_main_option("script_location", str(db.MIGRATIONS))
    assert len(ScriptDirectory.from_config(config).get_heads()) == 1


def test_the_migrations_see_every_areas_tables():
    """A table is in the metadata only once its module is imported. Without its import, autogenerate would drop it."""
    env = (db.MIGRATIONS / "env.py").read_text()
    areas = sorted(path.parent.name for path in db.MIGRATIONS.parent.glob("*/tables.py"))
    # The check is looking in the right place.
    assert {"bills", "company", "crm", "invoices", "products", "quotes"} <= set(areas)
    for area in areas:
        assert f"from accountable.{area} import tables" in env, area


@pytest.fixture(scope="module")
def postgres_sql() -> str:
    """Every migration written out for Postgres by Alembic's offline mode, which needs no database."""
    output = io.StringIO()
    config = Config(output_buffer=output)
    config.set_main_option("script_location", str(db.MIGRATIONS))
    config.set_main_option("sqlalchemy.url", "postgresql+psycopg://")
    command.upgrade(config, "head", sql=True)
    return output.getvalue()


def test_on_postgres_the_sqlite_rebuilds_are_skipped(postgres_sql):
    assert "CREATE TABLE users" in postgres_sql
    assert "_alembic_tmp" not in postgres_sql
    assert "RENAME" not in postgres_sql.upper()


def test_on_postgres_deal_values_are_64_bit(postgres_sql):
    assert "ALTER TABLE deals ALTER COLUMN value TYPE BIGINT" in postgres_sql


def test_on_postgres_prices_are_64_bit(postgres_sql):
    """Postgres's integer stops at about $21 million in cents, far short of the $1 trillion allowed (G3)."""
    created = postgres_sql[postgres_sql.index("CREATE TABLE products") :]
    assert "unit_price_cents BIGINT NOT NULL" in created[: created.index(";")]


def test_on_postgres_a_bills_money_is_64_bit(postgres_sql):
    """Postgres's integer stops at about $21 million in cents, far short of the $1 billion allowed (BL5)."""
    created = postgres_sql[postgres_sql.index("CREATE TABLE bills") :].split(";")[0]
    assert "amount_cents BIGINT NOT NULL" in created
    assert "tax_cents BIGINT NOT NULL" in created
    assert "FOREIGN KEY(organization_id) REFERENCES organizations (id)" in created
    assert "ON DELETE" not in created


def test_on_postgres_one_suppliers_bill_numbers_are_unique(postgres_sql):
    assert (
        "CREATE UNIQUE INDEX ix_bills_organization_id_number_key ON bills (organization_id, number_key)" in postgres_sql
    )


def test_on_postgres_a_quotes_cents_are_64_bit(postgres_sql):
    """As a product's price is: a subtotal and a line's price both go to $1 trillion in cents (QT9, QT10)."""
    created = postgres_sql[postgres_sql.index("CREATE TABLE quotes") :]
    assert "subtotal_cents BIGINT NOT NULL" in created[: created.index(";")]
    created = postgres_sql[postgres_sql.index("CREATE TABLE quote_lines") :]
    assert "unit_price_cents BIGINT NOT NULL" in created[: created.index(";")]


def test_on_postgres_the_one_accepted_quote_index_is_partial(postgres_sql):
    assert "CREATE UNIQUE INDEX ix_quotes_one_accepted ON quotes (deal_id) WHERE status = 'accepted'" in postgres_sql


def test_on_postgres_a_quotes_status_is_checked(postgres_sql):
    created = postgres_sql[postgres_sql.index("CREATE TABLE quotes") :].split(";")[0]
    assert "CONSTRAINT ck_quotes_status CHECK (status IN ('draft', 'sent', 'accepted', 'declined'))" in created
    assert "FOREIGN KEY(deal_id) REFERENCES deals (id)," in created


def created_table(sql: str, name: str) -> str:
    return sql[sql.index(f"CREATE TABLE {name} ") :].split(";")[0]


def test_on_postgres_every_invoice_amount_is_64_bit(postgres_sql):
    invoice = created_table(postgres_sql, "invoices")
    for cents in ("subtotal_cents", "tax_cents", "total_cents"):
        assert f"{cents} BIGINT," in invoice, cents
    assert "unit_price_cents BIGINT NOT NULL" in created_table(postgres_sql, "invoice_lines")
    assert "amount_cents BIGINT NOT NULL" in created_table(postgres_sql, "invoice_payments")


def test_on_postgres_the_logo_is_bytes_and_the_look_keeps_its_defaults(postgres_sql):
    assert "ALTER TABLE company_settings ADD COLUMN logo BYTEA;" in postgres_sql
    assert "ALTER TABLE company_settings ADD COLUMN design TEXT DEFAULT 'classic' NOT NULL;" in postgres_sql
    assert "ALTER TABLE company_settings ADD COLUMN accent_color TEXT DEFAULT '#073B4C' NOT NULL;" in postgres_sql


def test_on_postgres_the_opening_balance_is_64_bit_and_starts_blank(postgres_sql):
    """Postgres's integer stops at about $21 million in cents, far short of the $1 billion allowed (B22)."""
    assert "ALTER TABLE company_settings ADD COLUMN opening_balance_cents BIGINT;" in postgres_sql
    assert "ALTER TABLE company_settings ADD COLUMN opening_balance_on DATE;" in postgres_sql


def test_on_postgres_every_table_gets_row_level_security(postgres_sql):
    assert "bills" in db.metadata.tables  # The check is looking in the right place.
    for name in ["alembic_version", *db.metadata.tables]:
        assert f"ALTER TABLE {name} ENABLE ROW LEVEL SECURITY" in postgres_sql, name


def test_on_postgres_the_settings_table_keeps_each_default(postgres_sql):
    created = postgres_sql[postgres_sql.index("CREATE TABLE company_settings") :].split(";")[0]
    assert "tax_label TEXT DEFAULT 'Sales tax'," in created
    assert "tax_rate INTEGER DEFAULT '0' NOT NULL" in created
    assert "payment_terms_days INTEGER DEFAULT '30' NOT NULL" in created
    assert "quote_prefix TEXT DEFAULT 'QT-' NOT NULL" in created
    assert "invoice_prefix TEXT DEFAULT 'INV-' NOT NULL" in created
    assert "CONSTRAINT ck_company_settings_one_row CHECK (id = 1)" in created
    assert "FOREIGN KEY(updated_by) REFERENCES users (id)" in created
    for blank in ("company_name", "address", "email", "phone"):
        assert f"{blank} TEXT," in created, blank


def test_on_postgres_the_settings_row_is_added_with_only_its_times(postgres_sql):
    assert "INSERT INTO company_settings (id, created_at, updated_at) VALUES (1, '" in postgres_sql
