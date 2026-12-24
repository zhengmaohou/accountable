import threading
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor

import pytest
from accountable import db, people, sign_in
from accountable.sign_in import SignedIn
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select

DANA = SignedIn(id="dana-1", email="dana@accountable.example", name="Dana Brooks")
NO_NAME = SignedIn(id="theo-1", email="theo@accountable.example", name=None)


@pytest.fixture
def open_as(database) -> Callable[[SignedIn], TestClient]:
    """An app with only the people routes, opened as whoever is asked for."""
    app = FastAPI()
    app.include_router(people.router, prefix="/api")

    def client(signed_in: SignedIn) -> TestClient:
        app.dependency_overrides[sign_in.signed_in] = lambda: signed_in
        return TestClient(app, base_url="http://localhost")

    return client


def stored() -> list[tuple]:
    table = people.people
    with db.reading() as conn:
        rows = conn.execute(select(table.c.id, table.c.email, table.c.name).order_by(table.c.id))
        return [tuple(row) for row in rows]


def test_a_first_request_adds_the_person(open_as):
    assert stored() == []
    open_as(DANA).get("/api/me")
    assert stored() == [("dana-1", "dana@accountable.example", "Dana Brooks")]


def test_a_new_name_or_email_updates_the_person(open_as):
    open_as(DANA).get("/api/me")
    open_as(SignedIn(id="dana-1", email="d.brooks@accountable.example", name="Dana Brooks-Lee")).get("/api/me")
    assert stored() == [("dana-1", "d.brooks@accountable.example", "Dana Brooks-Lee")]

    open_as(SignedIn(id="dana-1", email="d.brooks@accountable.example", name=None)).get("/api/me")
    assert stored() == [("dana-1", "d.brooks@accountable.example", None)]


def test_two_people_can_share_an_email_and_a_name(open_as):
    open_as(DANA).get("/api/me")
    open_as(SignedIn(id="dana-2", email=DANA.email, name=DANA.name)).get("/api/me")
    assert [row[0] for row in stored()] == ["dana-1", "dana-2"]


def test_a_known_person_does_not_wait_for_a_write(open_as):
    client = open_as(DANA)
    client.get("/api/me")
    with db.writing():
        assert client.get("/api/me").status_code == 200


def test_first_requests_at_the_same_moment_add_one_row(database):
    ready = threading.Barrier(5)

    def first_request(_number):
        ready.wait()
        return people.current_person(DANA)

    with ThreadPoolExecutor(5) as pool:
        found = list(pool.map(first_request, range(5)))

    assert {person.shown_name for person in found} == {"Dana Brooks"}
    assert len(stored()) == 1


@pytest.mark.parametrize(
    ("name", "initials"),
    [
        ("Dana Brooks", "DB"),
        ("Dana", "D"),
        ("Dana van Brooks", "DB"),
        ("dana brooks", "DB"),
        ("  Dana   Brooks  ", "DB"),
        ("Élodie Örn", "ÉÖ"),
        (None, "T"),
    ],
)
def test_initials(open_as, name, initials):
    signed_in = SignedIn(id="1", email="theo@accountable.example", name=name)
    assert open_as(signed_in).get("/api/me").json()["initials"] == initials


def test_me_says_who_is_signed_in_and_the_teams_time_zone(open_as):
    assert open_as(DANA).get("/api/me").json() == {
        "name": "Dana Brooks",
        "email": "dana@accountable.example",
        "initials": "DB",
        "time_zone": "America/New_York",
    }


def test_me_without_a_display_name_gives_the_email(open_as):
    assert open_as(NO_NAME).get("/api/me").json() == {
        "name": "theo@accountable.example",
        "email": "theo@accountable.example",
        "initials": "T",
        "time_zone": "America/New_York",
    }


def test_a_sign_in_with_no_name_and_no_email_still_gets_an_answer(open_as):
    nobody_known = SignedIn(id="1", email="", name=None)
    reply = open_as(nobody_known).get("/api/me")
    assert reply.status_code == 200
    assert reply.json()["initials"] == ""


def test_the_name_shown_for_someone_stored_follows_the_same_rule(database):
    with db.writing() as conn:
        people.remember(conn, DANA)
        people.remember(conn, NO_NAME)
        shown = conn.scalars(select(people.SHOWN_NAME).order_by(people.people.c.id)).all()
    assert shown == ["Dana Brooks", "theo@accountable.example"]
