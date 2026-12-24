"""Who added each record and who last changed it. Dana adds the records here, and Theo changes them."""

from datetime import date, datetime

import pytest
from accountable import db, people
from accountable.crm.tables import activities, contacts, deals, organizations
from accountable.sign_in import TEAMMATES, SignedIn
from conftest import signed_in_as
from fastapi.testclient import TestClient
from sqlalchemy import select, update

DANA, THEO, MEI = TEAMMATES
TABLES = {"organizations": organizations, "contacts": contacts, "deals": deals, "activities": activities}
KINDS = list(TABLES)
KINDS_WITH_A_PAGE = ["organizations", "contacts", "deals"]


@pytest.fixture
def theo(signed_out_api) -> TestClient:
    return TestClient(signed_out_api.app, base_url="http://localhost", headers=signed_in_as(THEO))


@pytest.fixture
def records(make) -> dict[str, int]:
    """One of each, all added by Dana."""
    organization = make.organization()
    contact = make.contact(organization_id=organization, status="lead")
    deal = make.deal(organization_id=organization, main_contact_id=contact)
    activity = make.activity(deal_id=deal, follow_up_date=date(2026, 11, 2))
    return {"organizations": organization, "contacts": contact, "deals": deal, "activities": activity}


def new_record(kind: str, records: dict[str, int]) -> dict:
    return {
        "organizations": {"name": "Lantern Hotels"},
        "contacts": {"name": "Elena Petrova", "organization_id": records["organizations"]},
        "deals": {
            "name": "Multi-site rollout",
            "organization_id": records["organizations"],
            "main_contact_id": records["contacts"],
            "value": 42000,
            "close_date": "2026-12-18",
        },
        "activities": {"description": "Sent the proposal", "contact_id": records["contacts"]},
    }[kind]


def edit(kind: str) -> dict:
    return {"description": "Reworded"} if kind == "activities" else {"name": "Renamed"}


def people_on(kind: str, record: int) -> tuple[str | None, str | None]:
    """Who added it, then who last changed it."""
    table = TABLES[kind]
    with db.reading() as conn:
        row = conn.execute(select(table.c.created_by, table.c.updated_by).where(table.c.id == record)).one()
    return row.created_by, row.updated_by


def forget_people(kind: str, record: int) -> None:
    """Makes it a record from before Accountable had sign-in."""
    table = TABLES[kind]
    with db.writing() as conn:
        conn.execute(update(table).where(table.c.id == record).values(created_by=None, updated_by=None))


# What counts as changing a record


@pytest.mark.parametrize("kind", KINDS)
def test_whoever_adds_a_record_is_the_first_to_have_changed_it(theo, records, kind):
    added = theo.post(f"/api/{kind}", json=new_record(kind, records))
    assert added.status_code == 201
    assert people_on(kind, added.json()["id"]) == (THEO.id, THEO.id)


@pytest.mark.parametrize("kind", KINDS)
def test_saving_a_form(theo, records, kind):
    assert theo.patch(f"/api/{kind}/{records[kind]}", json=edit(kind)).status_code == 200
    assert people_on(kind, records[kind]) == (DANA.id, THEO.id)


def test_moving_a_deal_to_another_stage_on_the_board(theo, records):
    theo.post(f"/api/deals/{records['deals']}/move", json={"stage": "proposal"})
    assert people_on("deals", records["deals"]) == (DANA.id, THEO.id)


def test_changing_a_deals_stage_in_its_form(theo, records):
    theo.patch(f"/api/deals/{records['deals']}", json={"stage": "proposal"})
    assert people_on("deals", records["deals"]) == (DANA.id, THEO.id)


def test_ticking_and_unticking_a_follow_up(api, theo, records):
    follow_up = f"/api/activities/{records['activities']}"
    theo.patch(follow_up, json={"follow_up_done": True})
    assert people_on("activities", records["activities"]) == (DANA.id, THEO.id)
    api.patch(follow_up, json={"follow_up_done": False})
    assert people_on("activities", records["activities"]) == (DANA.id, DANA.id)


@pytest.mark.parametrize("on_the_board", [True, False])
def test_winning_a_deal_also_changes_the_contact_it_makes_a_customer(theo, records, on_the_board):
    deal = f"/api/deals/{records['deals']}"
    won = {"stage": "won"}
    reply = theo.post(f"{deal}/move", json=won) if on_the_board else theo.patch(deal, json=won)
    assert reply.status_code == 200
    assert people_on("deals", records["deals"]) == (DANA.id, THEO.id)
    assert people_on("contacts", records["contacts"]) == (DANA.id, THEO.id)


def test_adding_a_deal_at_won_changes_its_contact_too(theo, records):
    theo.post("/api/deals", json={**new_record("deals", records), "stage": "won", "close_date": None})
    assert people_on("contacts", records["contacts"]) == (DANA.id, THEO.id)


# What doesn't


def test_winning_a_deal_leaves_a_contact_who_was_already_a_customer(theo, make):
    contact = make.contact(status="customer")
    deal = make.deal(main_contact_id=contact)
    theo.post(f"/api/deals/{deal}/move", json={"stage": "won"})
    assert people_on("contacts", contact) == (DANA.id, DANA.id)


def test_moving_a_card_within_its_column(theo, make):
    lower, upper = make.deal("Lower"), make.deal("Upper")
    moved = theo.post(f"/api/deals/{lower}/move", json={"stage": "new", "before_deal_id": upper})
    assert moved.json()["deal"]["position"] == 0
    assert people_on("deals", lower) == (DANA.id, DANA.id)
    assert people_on("deals", upper) == (DANA.id, DANA.id)


def test_being_renumbered_when_another_card_arrives(theo, make):
    waiting = make.deal("Waiting", stage="proposal")
    arriving = make.deal("Arriving")
    theo.post(f"/api/deals/{arriving}/move", json={"stage": "proposal", "before_deal_id": waiting})
    assert people_on("deals", waiting) == (DANA.id, DANA.id)
    assert people_on("deals", arriving) == (DANA.id, THEO.id)


def test_losing_a_link_because_another_record_was_deleted(theo, records):
    theo.delete(f"/api/organizations/{records['organizations']}")
    assert theo.get(f"/api/contacts/{records['contacts']}").json()["organization_id"] is None
    assert people_on("contacts", records["contacts"]) == (DANA.id, DANA.id)

    theo.delete(f"/api/contacts/{records['contacts']}")
    assert theo.get(f"/api/deals/{records['deals']}").json()["main_contact_id"] is None
    assert people_on("deals", records["deals"]) == (DANA.id, DANA.id)


# Who it's taken from


@pytest.mark.parametrize("kind", KINDS)
def test_a_person_named_in_the_request_is_ignored(theo, records, kind):
    claimed = {"created_by": MEI.id, "updated_by": MEI.id, "person_id": MEI.id, "added_by": MEI.name}

    added = theo.post(f"/api/{kind}?person_id={MEI.id}", json={**new_record(kind, records), **claimed})
    assert added.json()["added_by"] == "Theo Grant"
    assert people_on(kind, added.json()["id"]) == (THEO.id, THEO.id)

    theo.patch(f"/api/{kind}/{records[kind]}?person_id={MEI.id}", json={**edit(kind), **claimed})
    assert people_on(kind, records[kind]) == (DANA.id, THEO.id)


def test_a_person_named_when_moving_a_deal_is_ignored(theo, records):
    theo.post(f"/api/deals/{records['deals']}/move", json={"stage": "won", "updated_by": MEI.id, "person_id": MEI.id})
    assert people_on("deals", records["deals"]) == (DANA.id, THEO.id)
    assert people_on("contacts", records["contacts"]) == (DANA.id, THEO.id)


# What the replies say


@pytest.mark.parametrize("kind", KINDS_WITH_A_PAGE)
def test_a_record_says_who_added_it_and_when(theo, records, kind):
    table, record = TABLES[kind], records[kind]
    with db.writing() as conn:
        conn.execute(update(table).where(table.c.id == record).values(created_at=datetime(2026, 10, 31, 15, 0)))
    expected = {"added_by": "Dana Brooks", "created_at": "2026-10-31T15:00:00Z"}

    listed = next(row for row in theo.get(f"/api/{kind}").json() if row["id"] == record)
    replies = [theo.get(f"/api/{kind}/{record}").json(), listed]
    replies.append(theo.patch(f"/api/{kind}/{record}", json=edit(kind)).json())
    for reply in replies:
        assert {name: reply[name] for name in expected} == expected


def test_a_moved_deal_still_says_who_added_it(theo, records):
    moved = theo.post(f"/api/deals/{records['deals']}/move", json={"stage": "proposal"}).json()
    assert moved["deal"]["added_by"] == "Dana Brooks"


@pytest.mark.parametrize("kind", KINDS)
def test_a_record_from_before_sign_in_has_no_one(theo, records, kind):
    forget_people(kind, records[kind])
    changed = theo.patch(f"/api/{kind}/{records[kind]}", json=edit(kind)).json()
    assert changed["added_by"] is None
    assert people_on(kind, records[kind]) == (None, THEO.id)


def test_records_from_before_sign_in_are_still_listed(api, records):
    for kind in KINDS:
        forget_people(kind, records[kind])
    for kind in KINDS_WITH_A_PAGE:
        assert [row["added_by"] for row in api.get(f"/api/{kind}").json()] == [None]
        assert api.get(f"/api/{kind}/{records[kind]}").json()["added_by"] is None


def test_someone_with_no_display_name_shows_as_their_email_even_after_they_have_gone(api, make):
    with db.writing() as conn:
        people.remember(conn, SignedIn(id="left-the-team", email="ada@accountable.example", name=None))
    organization = make.organization(created_by="left-the-team")
    assert api.get(f"/api/organizations/{organization}").json()["added_by"] == "ada@accountable.example"
