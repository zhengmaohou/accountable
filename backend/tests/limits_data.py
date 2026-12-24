"""Fills a database to the Q1 limits: 1,000 contacts, 500 deals, 5,000 activities.

Run on its own, it replaces everything in the ACCOUNTABLE_DB database, for the
end-to-end stress tests. It refuses to touch the real data folder.
"""

import os
import sys
from datetime import date, timedelta
from itertools import pairwise
from pathlib import Path

from sqlalchemy import Connection, insert

ORGANIZATIONS = 120
CONTACTS = 1000
DEALS = 500
ACTIVITIES = 5000

# Won and Lost get long columns, the worst case for dragging.
STAGE_SHARE = (
    ["new"] * 60 + ["qualified"] * 60 + ["proposal"] * 50 + ["negotiation"] * 30 + ["won"] * 240 + ["lost"] * 60
)


def _path_to(stage: str, longest: int) -> list[str]:
    """The stages a deal went through, starting with up to this many of the open ones."""
    from accountable.crm.rules import STAGES

    return [*STAGES[: min(longest, STAGES.index(stage))], stage]


def fill(conn: Connection, today: date) -> None:
    from accountable import people
    from accountable.crm import rules, sample_data
    from accountable.crm.tables import activities, contacts, deals, organizations, stage_changes
    from accountable.sign_in import TEAMMATES

    now = sample_data.moment(today - timedelta(days=1), 3)
    for teammate in TEAMMATES:
        people.remember(conn, teammate)

    def added_by(number: int) -> dict[str, str]:
        person_id = TEAMMATES[number % len(TEAMMATES)].id
        return {"created_by": person_id, "updated_by": person_id}

    organization_ids = conn.scalars(
        insert(organizations).returning(organizations.c.id, sort_by_parameter_order=True),
        [
            {
                "name": f"Organization {number:03d} and Partners Holdings",
                "website": f"https://org{number}.example",
                "industry": f"Industry {number % 12}",
                **added_by(number),
            }
            for number in range(ORGANIZATIONS)
        ],
    ).all()

    winners = {number for number, stage in enumerate(STAGE_SHARE) if stage == "won"}
    contact_ids = conn.scalars(
        insert(contacts).returning(contacts.c.id, sort_by_parameter_order=True),
        [
            {
                "name": f"Contact {number:04d}",
                "email": f"contact{number}@limits.example",
                "phone": f"555-{number:04d}",
                "job_title": f"Job title {number % 20}",
                "organization_id": organization_ids[number % ORGANIZATIONS],
                "status": "customer" if number in winners else ("lead", "qualified", "customer")[number % 3],
                **added_by(number),
            }
            for number in range(CONTACTS)
        ],
    ).all()

    # Written straight in, because walking 500 deals through rules.py takes a second.
    deal_ids = conn.scalars(
        insert(deals).returning(deals.c.id, sort_by_parameter_order=True),
        [
            {
                "name": f"Deal {number:03d} for a long stretch of work",
                "organization_id": organization_ids[number % ORGANIZATIONS],
                "main_contact_id": contact_ids[number % CONTACTS],
                "stage": stage,
                "value": 5000 + number * 137 % 90000,
                "probability": rules.USUAL_PROBABILITY[stage],
                "close_date": (
                    today - timedelta(days=number % 330)
                    if stage in rules.CLOSED_STAGES
                    else today + timedelta(days=number % 90 - 10)
                ),
                "position": -number,
                **added_by(number),
            }
            for number, stage in enumerate(STAGE_SHARE)
        ],
    ).all()

    conn.execute(
        insert(stage_changes),
        [
            {"deal_id": deal_id, "from_stage": before, "to_stage": after, "changed_at": now}
            for number, deal_id in enumerate(deal_ids)
            for before, after in pairwise(_path_to(STAGE_SHARE[number], longest=1 + number % 4))
        ],
    )

    rows = []
    for number in range(ACTIVITIES):
        on_deal = number % 2 == 0
        waiting = number % 25 == 0
        rows.append(
            {
                "type": ("note", "call", "email")[number % 3],
                "deal_id": deal_ids[number % DEALS] if on_deal else None,
                "contact_id": None if on_deal else contact_ids[number % CONTACTS],
                "description": f"Activity number {number}",
                "occurred_at": now - timedelta(minutes=number * 37),
                "follow_up_date": today + timedelta(days=number % 40 - 20) if waiting else None,
                "follow_up_done": False,
                **added_by(number),
            }
        )
    conn.execute(insert(activities), rows)


def main() -> int:
    os.environ["ACCOUNTABLE_LOCAL"] = "1"  # So it can't reach the team's data.
    from accountable import cli, db, settings

    path = db.database_path()
    if "ACCOUNTABLE_DB" not in os.environ or path.is_relative_to((settings.ROOT / "data").resolve()):
        print(f"Refusing to fill {path}.", file=sys.stderr)
        return 2
    db.prepare_database(lambda _conn: None)
    with db.writing() as conn:
        cli._wipe(conn)
        fill(conn, settings.today())
    print(f"Filled {Path(path).name} to the limits.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
