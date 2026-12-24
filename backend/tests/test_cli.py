import importlib
import io
import os
from datetime import date

import pytest
from accountable import cli, db, people, settings
from accountable.crm.tables import activities, contacts, deals, organizations, stage_changes
from accountable.sign_in import SignedIn
from sqlalchemy import func, select


def counts() -> dict[str, int]:
    with db.reading() as conn:
        return {
            table.name: conn.execute(select(func.count()).select_from(table)).scalar_one()
            for table in (organizations, contacts, deals, activities, stage_changes)
        }


def answer(monkeypatch, text: str) -> None:
    monkeypatch.setattr("sys.stdin", io.StringIO(text))


@pytest.fixture
def with_records(make):
    organization = make.organization()
    contact = make.contact(organization_id=organization)
    deal = make.deal(organization_id=organization, main_contact_id=contact)
    make.activity(deal_id=deal)


EMPTY = {"organizations": 0, "contacts": 0, "deals": 0, "activities": 0, "stage_changes": 0}


@pytest.mark.parametrize("command", ["seed", "empty"])
def test_shows_what_will_be_lost_and_needs_yes(with_records, monkeypatch, capsys, command):
    answer(monkeypatch, "yes\n")
    assert cli.main([command]) == 0
    output = capsys.readouterr().out
    assert "1 organization, 1 contact, 1 deal, 1 activity" in output
    assert "can't be undone" in output


def test_counts_read_naturally_when_there_are_several(make, monkeypatch, capsys):
    make.organization()
    make.organization()
    answer(monkeypatch, "no\n")
    cli.main(["empty"])
    assert "2 organizations, 0 contacts, 0 deals, 0 activities" in capsys.readouterr().out


def test_seed_replaces_everything_with_the_sample_data(with_records, monkeypatch):
    answer(monkeypatch, "yes\n")
    cli.main(["seed"])
    after = counts()
    assert (after["organizations"], after["contacts"], after["deals"], after["activities"]) == (24, 75, 80, 300)


def test_empty_removes_every_record(with_records, monkeypatch):
    answer(monkeypatch, "yes\n")
    cli.main(["empty"])
    assert counts() == EMPTY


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


def test_seed_before_the_first_start_builds_the_database(tmp_path, monkeypatch, capsys):
    path = tmp_path / "first.db"
    monkeypatch.setenv("ACCOUNTABLE_DB", str(path))
    db.dispose()
    assert cli.main(["seed"]) == 0
    assert counts()["deals"] == 80
    assert "Sample data added" in capsys.readouterr().out
    db.dispose()


def test_empty_before_the_first_start_leaves_an_empty_database(tmp_path, monkeypatch):
    path = tmp_path / "first.db"
    monkeypatch.setenv("ACCOUNTABLE_DB", str(path))
    db.dispose()
    assert cli.main(["empty"]) == 0
    assert path.exists()
    assert counts() == EMPTY
    db.dispose()


@pytest.fixture
def aimed_at_supabase(monkeypatch):
    """A terminal set up for the team's data, with invented settings and local mode off."""
    monkeypatch.setenv("DATABASE_URL", "postgresql://postgres.invented:invented-password@db.example:5432/postgres")
    monkeypatch.setenv("SUPABASE_URL", "https://invented.example")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_invented")
    monkeypatch.delenv("ACCOUNTABLE_LOCAL")
    assert settings.is_local() is False


@pytest.mark.parametrize(("command", "deals_after"), [("seed", 80), ("empty", 0)])
def test_only_the_local_file_changes_whatever_the_settings_say(
    with_records, aimed_at_supabase, monkeypatch, command, deals_after
):
    def no_postgres(*_args, **_kwargs):
        raise AssertionError("reached for Postgres")

    monkeypatch.setattr(db, "_postgres_engine", no_postgres)
    db.dispose()

    assert cli.main([command, "--yes"]) == 0

    assert settings.is_local() is True
    assert db.engine().dialect.name == "sqlite"
    assert counts()["deals"] == deals_after


def test_importing_the_commands_does_not_turn_local_mode_on(aimed_at_supabase):
    # The app imports them for the sample data, on Render too.
    importlib.reload(cli)
    assert "ACCOUNTABLE_LOCAL" not in os.environ


@pytest.mark.parametrize("command", ["seed", "empty"])
def test_people_are_kept(with_records, command):
    signed_in = SignedIn(id="someone", email="someone@accountable.example", name="Someone Else")
    with db.writing() as conn:
        people.remember(conn, signed_in)
    cli.main([command, "--yes"])
    with db.reading() as conn:
        assert "Someone Else" in conn.scalars(select(people.people.c.name)).all()


def test_sample_data_is_dated_from_the_teams_today(database, monkeypatch):
    monkeypatch.setattr(settings, "today", lambda: date(2031, 5, 14))
    cli.main(["seed", "--yes"])
    with db.reading() as conn:
        wins = conn.scalars(select(deals.c.close_date).where(deals.c.stage == "won")).all()
    assert max(wins) <= date(2031, 5, 14)
    assert sum(win >= date(2031, 5, 1) for win in wins) >= 2
