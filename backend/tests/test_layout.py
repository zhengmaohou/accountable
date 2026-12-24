"""The plan's layout rules, checked so they can't slip unnoticed."""

import re
from pathlib import Path

PACKAGE = Path(__file__).resolve().parents[1] / "accountable"
MAY_NAME_CRM = {"main.py", "cli.py", "migrations/env.py"}


def sources() -> list[Path]:
    return [path for path in PACKAGE.rglob("*.py") if "__pycache__" not in path.parts]


def test_only_main_cli_and_the_migrations_name_crm():
    found = {
        path.relative_to(PACKAGE).as_posix()
        for path in sources()
        if "crm" not in path.relative_to(PACKAGE).parts[:1]
        and re.search(r"accountable\.crm|import crm", path.read_text())
    }
    assert found <= MAY_NAME_CRM


def test_db_never_imports_crm():
    assert "crm" not in (PACKAGE / "db.py").read_text()


def test_there_is_no_raw_sql():
    for path in sources():
        text = path.read_text()
        assert "exec_driver_sql" not in text, path
        assert not re.search(r"\bfrom sqlalchemy import [^\n]*\btext\b", text), path
        assert not re.search(r"""CheckConstraint\(\s*['"]""", text), path


def test_code_for_one_kind_of_database_stays_in_db_and_the_migrations():
    for path in sources():
        if path.name != "db.py" and "migrations" not in path.parts:
            assert not re.search(r"sqlite3|psycopg|sqlalchemy\.dialects|\bdialect\b", path.read_text()), path


def test_today_only_ever_comes_from_the_teams_time_zone():
    """The computer's own date can be a day out, above all on a server set to UTC."""
    for path in sources():
        assert not re.search(r"\bdate\.today\(|\bdatetime\.(now|today)\(\)|\butcnow\(", path.read_text()), path


def test_only_the_token_check_reads_tokens():
    """So there's one place that decides who's signed in."""
    found = {path.name for path in sources() if re.search(r"\bimport jwt\b|\bfrom jwt\b", path.read_text())}
    assert found == {"sign_in.py"}
