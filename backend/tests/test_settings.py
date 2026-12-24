from datetime import UTC, date, datetime

import pytest
from accountable import settings

INVENTED = {
    "DATABASE_URL": "postgresql://postgres.invented:invented-password@db.example:5432/postgres",
    "SUPABASE_URL": "https://invented.example",
    "SUPABASE_PUBLISHABLE_KEY": "sb_publishable_invented",
}


@pytest.fixture
def on_supabase(monkeypatch):
    """The settings of a copy that uses Supabase, all invented."""
    for name in ("ACCOUNTABLE_LOCAL", "RENDER", "RENDER_EXTERNAL_HOSTNAME"):
        monkeypatch.delenv(name, raising=False)
    for name, value in INVENTED.items():
        monkeypatch.setenv(name, value)


def test_the_three_settings_are_read(on_supabase):
    assert settings.is_local() is False
    assert settings.supabase() == settings.Supabase(
        database_url=INVENTED["DATABASE_URL"],
        url="https://invented.example",
        publishable_key="sb_publishable_invented",
    )


def test_a_slash_at_the_end_of_the_projects_address_is_dropped(on_supabase, monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://invented.example/")
    assert settings.supabase().url == "https://invented.example"


@pytest.mark.parametrize("missing", INVENTED)
@pytest.mark.parametrize("value", [None, "", "  "])
def test_a_missing_setting_is_named_and_no_value_is_shown(on_supabase, monkeypatch, missing, value):
    if value is None:
        monkeypatch.delenv(missing)
    else:
        monkeypatch.setenv(missing, value)

    with pytest.raises(settings.SettingsError) as error:
        settings.supabase()

    message = str(error.value)
    assert missing in message
    for name, invented in INVENTED.items():
        assert invented not in message
        assert name == missing or name not in message


def test_the_settings_never_show_the_password_when_printed(on_supabase):
    assert "invented-password" not in repr(settings.supabase())


def test_local_mode_never_gives_out_the_supabase_settings(on_supabase, monkeypatch):
    monkeypatch.setenv("ACCOUNTABLE_LOCAL", "1")
    assert settings.is_local() is True
    with pytest.raises(settings.SettingsError) as error:
        settings.supabase()
    assert "invented" not in str(error.value)


@pytest.mark.parametrize("value", ["", "0", "true"])
def test_only_1_turns_local_mode_on(on_supabase, monkeypatch, value):
    monkeypatch.setenv("ACCOUNTABLE_LOCAL", value)
    assert settings.is_local() is False


def test_local_mode_is_refused_on_render(monkeypatch):
    monkeypatch.setenv("ACCOUNTABLE_LOCAL", "1")
    monkeypatch.setenv("RENDER", "true")
    with pytest.raises(settings.SettingsError, match="Render"):
        settings.is_local()


def test_only_this_computer_is_allowed_away_from_render(monkeypatch):
    monkeypatch.delenv("RENDER", raising=False)
    monkeypatch.setenv("RENDER_EXTERNAL_HOSTNAME", "accountable.onrender.com")
    assert settings.allowed_hosts() == ["localhost", "127.0.0.1"]


def test_only_the_services_own_name_is_allowed_on_render(monkeypatch):
    monkeypatch.setenv("RENDER", "true")
    monkeypatch.setenv("RENDER_EXTERNAL_HOSTNAME", "accountable.onrender.com")
    assert settings.allowed_hosts() == ["accountable.onrender.com"]


def test_a_missing_host_name_on_render_stops_the_start(monkeypatch):
    monkeypatch.setenv("RENDER", "true")
    monkeypatch.delenv("RENDER_EXTERNAL_HOSTNAME", raising=False)
    with pytest.raises(settings.SettingsError, match="RENDER_EXTERNAL_HOSTNAME"):
        settings.allowed_hosts()


@pytest.mark.parametrize(
    ("now", "expected"),
    [
        (datetime(2026, 11, 1, 3, 0), date(2026, 10, 31)),
        (datetime(2026, 11, 1, 3, 59, 59), date(2026, 10, 31)),
        (datetime(2026, 11, 1, 4, 0), date(2026, 11, 1)),  # Summer time, so midnight is 04:00 UTC
        (datetime(2026, 11, 2, 4, 59), date(2026, 11, 1)),
        (datetime(2026, 11, 2, 5, 0), date(2026, 11, 2)),  # Winter time, so it's 05:00 UTC
        (datetime(2026, 3, 8, 4, 59), date(2026, 3, 7)),
        (datetime(2026, 3, 8, 5, 0), date(2026, 3, 8)),
        (datetime(2026, 3, 9, 4, 0), date(2026, 3, 9)),
        (datetime(2026, 11, 1, 3, 0, tzinfo=UTC), date(2026, 10, 31)),
    ],
)
def test_the_date_is_the_teams_whichever_side_of_midnight_utc_is_on(now, expected):
    assert settings.team_date(now) == expected
