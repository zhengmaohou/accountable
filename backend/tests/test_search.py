"""The top bar's search: GET /api/search. Each test is one of K1 to K4 or K7."""

import unicodedata

import pytest

NOTHING = {"total": 0, "items": []}


@pytest.fixture
def search(api):
    def run(text: str) -> dict:
        reply = api.get("/api/search", params={"q": text})
        assert reply.status_code == 200
        return reply.json()

    return run


@pytest.fixture
def organizations_found(search):
    """The names of the organizations a search finds, in order."""

    def run(text: str) -> list[str]:
        return [item["name"] for item in search(text)["organizations"]["items"]]

    return run


@pytest.mark.parametrize("text", ["Harbor", "harbor", "HARBOR", "arbo", "r & p", "pine"])
def test_finds_every_kind_by_any_part_of_a_name_in_any_case(search, make, text):
    make.organization("Harbor & Pine")
    make.contact("Harbor & Pine reception")
    make.deal("Refit for Harbor & Pine")
    make.organization("Somewhere else")

    found = search(text)

    assert [item["name"] for item in found["organizations"]["items"]] == ["Harbor & Pine"]
    assert [item["name"] for item in found["contacts"]["items"]] == ["Harbor & Pine reception"]
    assert [item["name"] for item in found["deals"]["items"]] == ["Refit for Harbor & Pine"]


def test_each_result_says_what_tells_it_from_another_with_the_same_name(search, make):
    organization = make.organization("Harbor & Pine")
    contact = make.contact("Sam Carter", organization_id=organization)
    deal = make.deal("Sam's refit", organization_id=organization, stage="proposal")

    found = search("sam")

    assert found == {
        "organizations": NOTHING,
        "contacts": {
            "total": 1,
            "items": [{"id": contact, "name": "Sam Carter", "organization_name": "Harbor & Pine"}],
        },
        "deals": {
            "total": 1,
            "items": [
                {"id": deal, "name": "Sam's refit", "organization_name": "Harbor & Pine", "stage": "proposal"},
            ],
        },
    }


def test_a_record_with_no_organization_is_still_found(search, make):
    make.contact("Sam Carter")
    make.deal("Sam's refit")

    found = search("sam")

    assert found["contacts"]["items"][0]["organization_name"] is None
    assert found["deals"]["items"][0]["organization_name"] is None


def test_only_names_are_searched(search, make):
    organization = make.organization("Harbor & Pine", industry="Boats", notes="Boats")
    make.contact("Sam Carter", organization_id=organization, email="boats@harbor.example")

    assert search("boats") == {"organizations": NOTHING, "contacts": NOTHING, "deals": NOTHING}
    assert search("harbor")["contacts"] == NOTHING


def test_names_that_start_with_the_search_come_first_then_the_rest_each_in_alphabetical_order(
    organizations_found, make
):
    for name in ["Zed Art", "art supplies", "Modern Art", "Art Deco", "ARTISAN"]:
        make.organization(name)

    assert organizations_found("art") == ["Art Deco", "art supplies", "ARTISAN", "Modern Art", "Zed Art"]


def test_an_accented_letter_sorts_beside_the_plain_one(organizations_found, make):
    for name in ["Zeta Co", "Écluse Co", "Fable Co", "Eagle Co"]:
        make.organization(name)

    assert organizations_found("co") == ["Eagle Co", "Écluse Co", "Fable Co", "Zeta Co"]


def test_shows_five_of_each_kind_with_the_full_count(search, make):
    for number in range(7):
        make.organization(f"Acme {number}")
    for number in range(6):
        make.contact(f"Acme contact {number}")
    for number in range(5):
        make.deal(f"Acme deal {number}")

    found = search("acme")

    assert [item["name"] for item in found["organizations"]["items"]] == [f"Acme {number}" for number in range(5)]
    assert {kind: (group["total"], len(group["items"])) for kind, group in found.items()} == {
        "organizations": (7, 5),
        "contacts": (6, 5),
        "deals": (5, 5),
    }


@pytest.mark.parametrize("text", ["tomás", "TOMÁS", "Tomás"])
def test_case_is_ignored_for_accented_letters_too(organizations_found, make, text):
    make.organization("Tomás Imports")
    assert organizations_found(text) == ["Tomás Imports"]


def test_accents_count(organizations_found, make):
    make.organization("Tomás Imports")
    make.organization("Tomas Exports")
    assert organizations_found("tomas") == ["Tomas Exports"]
    assert organizations_found("tomás") == ["Tomás Imports"]


@pytest.mark.parametrize("stored, typed", [("NFC", "NFD"), ("NFD", "NFC")])
def test_an_accent_matches_however_it_was_typed(organizations_found, make, stored, typed):
    """An accented letter can be one character or two, and they look the same."""
    name = unicodedata.normalize(stored, "Tomás Imports")
    make.organization(name)
    assert organizations_found(unicodedata.normalize(typed, "tomás")) == [name]


@pytest.mark.parametrize("text, name", [("%", "100% Wool"), ("_", "snake_case"), ("\\", "Back\\slash"), ("*", "A*")])
def test_every_character_is_looked_for_as_typed(organizations_found, make, text, name):
    for each in ["100% Wool", "snake_case", "Back\\slash", "A*", "Plain"]:
        make.organization(each)
    assert organizations_found(text) == [name]


def test_spaces_at_either_end_are_ignored_but_not_the_ones_between(organizations_found, make):
    make.organization("Harbor & Pine")
    assert organizations_found("  harbor &  ") == ["Harbor & Pine"]
    assert organizations_found("harbor  &") == []


@pytest.mark.parametrize("query", ["", "?q=", "?q=%20%20"])
def test_an_empty_search_finds_nothing(api, make, query):
    make.organization("Harbor & Pine")
    reply = api.get(f"/api/search{query}")
    assert reply.status_code == 200
    assert reply.json() == {"organizations": NOTHING, "contacts": NOTHING, "deals": NOTHING}


def test_a_search_can_be_100_characters_and_no_longer(api, make):
    name = "a" * 100
    make.organization(name)
    assert api.get("/api/search", params={"q": name}).json()["organizations"]["total"] == 1

    reply = api.get("/api/search", params={"q": name + "a"})
    assert reply.status_code == 422
    assert "q" in reply.json()["fields"]


@pytest.mark.parametrize("query", ["%00", "%ED%A0%80", "%FF"])
def test_text_no_name_could_hold_finds_nothing(api, make, query):
    make.organization("Harbor & Pine")
    reply = api.get(f"/api/search?q={query}")
    assert reply.status_code == 200
    assert reply.json()["organizations"] == NOTHING
