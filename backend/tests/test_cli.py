import io
from datetime import date

import pytest
from accountable import cli, db, users
from accountable.company import documents
from accountable.company.sample_data import SAMPLE_COMPANY, sample_logo
from accountable.company.tables import company_settings
from accountable.crm.tables import organizations
from accountable.invoices.tables import invoice_lines, invoice_payments, invoices
from accountable.quotes.tables import quote_lines, quotes
from conftest import TODAY, insert_row
from sqlalchemy import func, select, update

# Every table seed and empty delete from: all but the people and the company settings.
WIPED = [table for table in db.metadata.sorted_tables if table not in cli.KEPT]


def counts() -> dict[str, int]:
    with db.reading() as conn:
        return {table.name: conn.execute(select(func.count()).select_from(table)).scalar_one() for table in WIPED}


def take_number(kind: documents.DocumentKind) -> str:
    with db.writing() as conn:
        return documents.take_number(conn, kind)


def answer(monkeypatch, text: str) -> None:
    monkeypatch.setattr("sys.stdin", io.StringIO(text))


@pytest.fixture
def with_records(make):
    organization = make.organization()
    contact = make.contact(organization_id=organization)
    deal = make.deal(organization_id=organization, main_contact_id=contact)
    make.activity(deal_id=deal)
    product = make.product()
    make.bill(organization)
    with db.writing() as conn:
        dates = {"quote_date": TODAY, "valid_until": TODAY}
        quote = insert_row(
            conn,
            quotes,
            number=documents.take_number(conn, "quote"),
            deal_id=deal,
            status="draft",
            subtotal_cents=4950,
            **dates,
        )
        line = {"position": 1, "product_id": product, "name": "Pro license", "quantity": 1, "unit_price_cents": 4950}
        insert_row(conn, quote_lines, quote_id=quote, **line)
        invoice = insert_row(conn, invoices, deal_id=deal, status="issued", bill_to="Harbor & Pine", number="INV-0001")
        insert_row(
            conn,
            invoice_lines,
            invoice_id=invoice,
            product_id=product,
            position=0,
            description="Pro license",
            quantity=1,
            unit_price_cents=4950,
        )
        insert_row(
            conn, invoice_payments, invoice_id=invoice, paid_on=date(2026, 10, 31), amount_cents=100, method="cash"
        )


EMPTY = {table.name: 0 for table in WIPED}


def test_every_table_but_the_people_and_the_settings_is_wiped():
    # The check is looking in the right place.
    assert {"stage_changes", "products", "number_counters", "bills", "quotes", "quote_lines"} <= set(EMPTY)
    assert {"invoices", "invoice_lines", "invoice_payments"} <= set(EMPTY)
    assert {"users", "company_settings"}.isdisjoint(EMPTY)


def test_the_wipe_sees_every_areas_tables():
    """A table is in the metadata only once its module is imported, and the wipe goes by the metadata."""
    source = (db.ROOT / "backend" / "accountable" / "cli.py").read_text()
    areas = sorted(path.parent.name for path in (db.ROOT / "backend" / "accountable").glob("*/tables.py"))
    # The check is looking in the right place.
    assert {"bills", "company", "crm", "invoices", "products", "quotes"} <= set(areas)
    for area in areas:
        assert f"from accountable.{area} import tables" in source, area


@pytest.mark.parametrize("command", ["seed", "empty"])
def test_shows_what_will_be_lost_and_needs_yes(with_records, monkeypatch, capsys, command):
    answer(monkeypatch, "yes\n")
    assert cli.main([command]) == 0
    output = capsys.readouterr().out
    lost = "1 organization, 1 contact, 1 deal, 1 activity, 1 product, 1 bill, 1 quote, 1 invoice, 1 invoice payment."
    assert lost in output
    assert "can't be undone" in output


def test_counts_read_naturally_when_there_are_several(make, monkeypatch, capsys):
    make.organization()
    make.organization()
    answer(monkeypatch, "no\n")
    cli.main(["empty"])
    lost = "2 organizations, 0 contacts, 0 deals, 0 activities, 0 products, 0 bills, 0 quotes, 0 invoices"
    assert f"{lost}, 0 invoice payments." in capsys.readouterr().out


def test_seed_replaces_everything_with_the_sample_data(with_records, monkeypatch):
    take_some_numbers()
    answer(monkeypatch, "yes\n")
    cli.main(["seed"])
    after = counts()
    assert {
        name: after[name] for name in ("organizations", "contacts", "deals", "activities", "products", "bills")
    } == {
        "organizations": 29,
        "contacts": 75,
        "deals": 80,
        "activities": 300,
        "products": 12,
        "bills": 72,
    }
    assert after["quotes"] == 40
    assert after["quote_lines"] >= 120
    assert after["invoices"] == 33
    assert 25 <= after["invoice_payments"] <= 45
    assert after["invoice_lines"] >= 2 * 33
    # Each count starts again at 1, and the sample quotes take theirs from there, so the next carries on (M8).
    with db.reading() as conn:
        numbers = list(conn.scalars(select(quotes.c.number).order_by(quotes.c.id)))
    assert (numbers[0], numbers[-1]) == ("QT-0001", "QT-0040")
    # So do the 30 sample invoices that have a number, from INV-0001 (IN35).
    assert (take_number("quote"), take_number("invoice")) == ("QT-0041", "INV-0031")


def test_empty_removes_every_record(with_records, monkeypatch):
    """Bills go before the organizations they hold, and quotes and invoices before their deals (D4).

    In any other order the database would refuse.
    """
    before = counts()
    assert (before["bills"], before["quotes"], before["quote_lines"]) == (1, 1, 1)
    assert (before["invoices"], before["invoice_lines"], before["invoice_payments"]) == (1, 1, 1)
    answer(monkeypatch, "yes\n")
    cli.main(["empty"])
    assert counts() == EMPTY


def take_some_numbers() -> None:
    for _ in range(3):
        take_number("quote")
    take_number("invoice")


def test_empty_starts_each_count_again_at_1(database):
    take_some_numbers()
    assert cli.main(["empty", "--yes"]) == 0
    assert (take_number("quote"), take_number("invoice")) == ("QT-0001", "INV-0001")


@pytest.mark.parametrize("command", ["seed", "empty"])
@pytest.mark.parametrize("reply", ["no\n", "y\n", "\n", "YESS\n"])
def test_any_other_answer_wipes_nothing(with_records, monkeypatch, command, reply):
    before = counts()
    answer(monkeypatch, reply)
    assert cli.main([command]) == 1
    assert counts() == before


@pytest.mark.parametrize("command", ["seed", "empty"])
def test_nobody_at_the_keyboard_wipes_nothing(with_records, monkeypatch, capsys, command):
    before = counts()
    answer(monkeypatch, "")
    assert cli.main([command]) == 1
    assert counts() == before
    assert "nothing was changed" in capsys.readouterr().out.lower()


def test_yes_flag_skips_the_question(with_records, monkeypatch):
    def no_question(*_args):
        raise AssertionError("asked a question")

    monkeypatch.setattr("builtins.input", no_question)
    assert cli.main(["empty", "--yes"]) == 0
    assert counts() == EMPTY


@pytest.mark.parametrize("command", ["seed", "empty"])
def test_works_with_the_apps_connection_open(with_records, command):
    with db.engine().connect() as appconnection:
        appconnection.execute(select(organizations)).all()
        assert cli.main([command, "--yes"]) == 0


def test_leaves_the_file_and_tables_in_place(with_records, database):
    before = database.stat().st_ino
    cli.main(["empty", "--yes"])
    assert database.stat().st_ino == before
    assert counts() == EMPTY


def everyone() -> set[str]:
    with db.reading() as conn:
        return set(conn.scalars(select(users.users.c.id)))


@pytest.mark.parametrize("command", ["seed", "empty"])
def test_the_teammates_and_everyone_else_who_signed_in_stay(with_records, command):
    with db.writing() as conn:
        users.add_missing_teammates(conn)
        users.remember(conn, "someone-real", "Sam Real", "sam@company.example")
    before = everyone()

    assert cli.main([command, "--yes"]) == 0

    assert everyone() == before
    assert {teammate.id for teammate in users.TEAMMATES} <= before


@pytest.mark.parametrize("command", ["seed", "empty"])
@pytest.mark.parametrize("address", ["postgresql://someone@db.example/postgres", ""])
def test_refuses_with_the_shared_apps_database_set(with_records, monkeypatch, capsys, command, address):
    before = counts()
    with monkeypatch.context() as patch:
        patch.setenv("DATABASE_URL", address)
        patch.setattr("builtins.input", lambda *_args: "yes")
        assert cli.main([command]) == 2
    assert counts() == before
    assert "nothing was changed" in capsys.readouterr().err.lower()


def test_seed_before_the_first_start_builds_the_database(tmp_path, monkeypatch, capsys):
    path = tmp_path / "first.db"
    monkeypatch.setenv("ACCOUNTABLE_DB", str(path))
    db.dispose()
    assert cli.main(["seed"]) == 0
    assert (counts()["deals"], counts()["products"], counts()["bills"], counts()["quotes"]) == (80, 12, 72, 40)
    assert everyone() == {teammate.id for teammate in users.TEAMMATES}
    assert "Sample data added" in capsys.readouterr().out
    db.dispose()


def test_empty_before_the_first_start_leaves_an_empty_database(tmp_path, monkeypatch):
    path = tmp_path / "first.db"
    monkeypatch.setenv("ACCOUNTABLE_DB", str(path))
    db.dispose()
    assert cli.main(["empty"]) == 0
    assert path.exists()
    assert counts() == EMPTY
    assert everyone() == {teammate.id for teammate in users.TEAMMATES}
    db.dispose()


OUR_OWN = {
    "company_name": "Our Real Company",
    "tax_rate": 6000,
    "quote_prefix": "Q-",
    "opening_balance_cents": 123456,
    "opening_balance_on": date(2026, 5, 9),
    "updated_by": "someone-real",
}
OPENING_BALANCE = ("opening_balance_cents", "opening_balance_on")


def the_settings() -> dict:
    with db.reading() as conn:
        row = conn.execute(select(company_settings)).one()._mapping
    return {name: row[name] for name in (*SAMPLE_COMPANY, *OPENING_BALANCE, "updated_by")}


@pytest.fixture
def changed_settings(with_records):
    with db.writing() as conn:
        users.remember(conn, "someone-real", "Sam Real", "sam@company.example")
        conn.execute(update(company_settings).values(**OUR_OWN))


def test_seed_puts_the_sample_company_back_over_changed_settings(changed_settings, monkeypatch):
    monkeypatch.setattr(db, "local_today", lambda: TODAY)
    assert cli.main(["seed", "--yes"]) == 0
    assert the_settings() == {
        **SAMPLE_COMPANY,
        "opening_balance_cents": 4500000,
        "opening_balance_on": date(2025, 11, 1),  # The first day of the 12 months the cash flow shows (CF18).
        "updated_by": "teammate-dana-whitfield",
    }


def test_empty_leaves_the_settings_as_they_were(changed_settings):
    before = the_settings()
    assert cli.main(["empty", "--yes"]) == 0
    assert the_settings() == before
    assert {name: before[name] for name in OUR_OWN} == OUR_OWN


OUR_LOGO = {"logo": b"our own logo", "logo_type": "image/png", "logo_fingerprint": "ours"}


def the_logo() -> dict:
    with db.reading() as conn:
        row = conn.execute(select(company_settings)).one()._mapping
    return {name: row[name] for name in OUR_LOGO}


@pytest.fixture
def our_logo(changed_settings):
    with db.writing() as conn:
        conn.execute(update(company_settings).values(**OUR_LOGO))


def test_seed_puts_the_sample_logo_back(our_logo):
    assert cli.main(["seed", "--yes"]) == 0
    sample = sample_logo()
    assert the_logo() == {"logo": sample.data, "logo_type": "image/png", "logo_fingerprint": sample.fingerprint}


def test_seed_gives_a_company_with_no_logo_the_sample_one(changed_settings):
    assert the_logo()["logo"] is None
    assert cli.main(["seed", "--yes"]) == 0
    assert the_logo()["logo"] == sample_logo().data


def test_empty_leaves_the_logo_as_it_was(our_logo):
    assert cli.main(["empty", "--yes"]) == 0
    assert the_logo() == OUR_LOGO


def test_seed_says_the_settings_will_be_replaced_and_empty_doesnt(with_records, monkeypatch, capsys):
    answer(monkeypatch, "no\n")
    cli.main(["seed"])
    assert "The company settings will be replaced with the sample company's." in capsys.readouterr().out
    answer(monkeypatch, "no\n")
    cli.main(["empty"])
    assert "company settings" not in capsys.readouterr().out


def test_a_seed_that_isnt_confirmed_leaves_the_settings_alone(changed_settings, monkeypatch):
    before = the_settings()
    answer(monkeypatch, "no\n")
    assert cli.main(["seed"]) == 1
    assert the_settings() == before
