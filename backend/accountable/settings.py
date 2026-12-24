"""What this copy is told about where it runs, and the team's time zone.

Local mode comes first: it decides whether the Supabase settings can be read at all.
"""

import os
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2]

# The one place the team's time zone is set. The frontend gets it from GET /me.
TEAM_TIME_ZONE = "America/New_York"


class SettingsError(RuntimeError):
    """A setting is missing or wrong. The message never holds a value."""


@dataclass(frozen=True)
class Supabase:
    database_url: str = field(repr=False)  # Holds the password.
    url: str
    publishable_key: str


def team_date(now: datetime) -> date:
    """The date where the team is. A time with no zone is in UTC, as the database stores it."""
    in_utc = now if now.tzinfo else now.replace(tzinfo=UTC)
    return in_utc.astimezone(ZoneInfo(TEAM_TIME_ZONE)).date()


def today() -> date:
    return team_date(datetime.now(UTC))


def _on_render() -> bool:
    return bool(os.environ.get("RENDER"))


def is_local() -> bool:
    """True with the local file and the made-up teammates, which need no password."""
    if os.environ.get("ACCOUNTABLE_LOCAL") != "1":
        return False
    if _on_render():
        raise SettingsError("ACCOUNTABLE_LOCAL can't be set on Render, because local mode has no passwords.")
    return True


def supabase() -> Supabase:
    if is_local():
        raise SettingsError("Local mode never uses Supabase.")
    names = ("DATABASE_URL", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY")
    values = {name: os.environ.get(name, "").strip() for name in names}
    missing = [name for name, value in values.items() if not value]
    if missing:
        raise SettingsError(f"Missing from the settings: {', '.join(missing)}.")
    return Supabase(
        database_url=values["DATABASE_URL"],
        url=values["SUPABASE_URL"].rstrip("/"),
        publishable_key=values["SUPABASE_PUBLISHABLE_KEY"],
    )


def allowed_hosts() -> list[str]:
    """The names this copy answers to."""
    if not _on_render():
        return ["localhost", "127.0.0.1"]
    host = os.environ.get("RENDER_EXTERNAL_HOSTNAME", "").strip()
    if not host:
        raise SettingsError("Missing from the settings: RENDER_EXTERNAL_HOSTNAME.")
    return [host]
