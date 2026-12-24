"""Today is the team's date, on a server whose clock is in UTC and past midnight there."""

from datetime import date, datetime, timedelta

import pytest
from accountable import settings
from accountable.main import app

# 03:00 UTC on Nov 1 is 11pm on Oct 31 in New York.
LATE_ON_HALLOWEEN = datetime(2026, 11, 1, 3, 0)
# The clocks change at 2am in New York, on Mar 8 and Nov 1.
CLOCK_CHANGES = [
    (datetime(2026, 3, 8, 4, 30), date(2026, 3, 7)),
    (datetime(2026, 3, 8, 5, 30), date(2026, 3, 8)),
    (datetime(2026, 3, 9, 3, 30), date(2026, 3, 8)),
    (datetime(2026, 11, 1, 3, 30), date(2026, 10, 31)),
    (datetime(2026, 11, 2, 4, 30), date(2026, 11, 1)),
    (datetime(2026, 11, 2, 5, 30), date(2026, 11, 2)),
]


@pytest.fixture
def at(api):
    """The API as it answers at this time in UTC."""

    def moment(now: datetime):
        app.dependency_overrides[settings.today] = lambda: settings.team_date(now)
        return api

    return moment


def test_a_deal_due_today_is_not_late_until_the_teams_day_ends(at, make):
    make.deal(close_date=date(2026, 10, 31), value=500)
    assert at(LATE_ON_HALLOWEEN).get("/api/dashboard").json()["late_deals"] == 0
    assert at(LATE_ON_HALLOWEEN + timedelta(hours=1)).get("/api/dashboard").json()["late_deals"] == 1


def test_a_win_closes_on_the_teams_date(at, make):
    deal = make.deal(close_date=date(2026, 12, 18))
    won = at(LATE_ON_HALLOWEEN).post(f"/api/deals/{deal}/move", json={"stage": "won", "before_deal_id": None}).json()
    assert won["deal"]["close_date"] == "2026-10-31"


def test_a_follow_up_due_today_is_not_overdue(at, make):
    make.activity(contact_id=make.contact(), follow_up_date=date(2026, 10, 31))
    assert at(LATE_ON_HALLOWEEN).get("/api/dashboard").json()["overdue_follow_ups"] == 0
    assert at(LATE_ON_HALLOWEEN + timedelta(hours=1)).get("/api/dashboard").json()["overdue_follow_ups"] == 1


def test_the_dashboards_months_follow_the_team(at, make):
    make.deal(name="In October", stage="won", close_date=date(2026, 10, 31), value=700)

    dashboard = at(LATE_ON_HALLOWEEN).get("/api/dashboard").json()
    assert dashboard["today"] == "2026-10-31"
    assert dashboard["months"][-1]["month"] == "2026-10"
    assert dashboard["revenue_this_month"] == 700

    dashboard = at(LATE_ON_HALLOWEEN + timedelta(hours=1)).get("/api/dashboard").json()
    assert dashboard["today"] == "2026-11-01"
    assert dashboard["months"][-1]["month"] == "2026-11"
    assert (dashboard["revenue_this_month"], dashboard["revenue_last_month"]) == (0, 700)


@pytest.mark.parametrize(("now", "today"), CLOCK_CHANGES)
def test_late_deals_are_right_on_the_days_the_clocks_change(at, make, now, today):
    make.deal(name="Due today", close_date=today)
    make.deal(name="Due the day before", close_date=today - timedelta(days=1))
    dashboard = at(now).get("/api/dashboard").json()
    assert dashboard["today"] == today.isoformat()
    assert dashboard["late_deals"] == 1
