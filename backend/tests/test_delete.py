from datetime import date

import pytest
from accountable import db, holds, main
from accountable.bills.tables import bills
from accountable.crm.tables import activities, contacts, deals, organizations, stage_changes
from accountable.holds import Hold
from accountable.invoices.tables import invoices
from accountable.quotes.tables import quotes
from conftest import NOW, TODAY
from sqlalchemy import func, select


def count(table, *where) -> int:
    with db.reading() as conn:
        return conn.execute(select(func.count()).select_from(table).where(*where)).scalar_one()


def test_deleting_an_organization_keeps_its_contacts_and_deals(api, make, deal_row, contact_row):
    organization = make.organization()
    contacts = [make.contact(f"Contact {n}", organization_id=organization) for n in range(4)]
    deals = [make.deal(f"Deal {n}", organization_id=organization) for n in range(3)]

    impact = api.get(f"/api/organizations/{organization}/delete-impact").json()
    assert impact == {"contacts": 4, "deals": 3, "held_by": []}

    assert api.delete(f"/api/organizations/{organization}").status_code == 204

    assert api.get(f"/api/organizations/{organization}").status_code == 404
    assert len(contacts) == impact["contacts"]
    assert all(contact_row(contact).organization_id is None for contact in contacts)
    assert all(deal_row(deal).organization_id is None for deal in deals)


def test_deleting_a_contact_keeps_their_deals_and_removes_their_activities(api, make, deal_row):
    contact = make.contact()
    deals = [make.deal(f"Deal {n}", main_contact_id=contact) for n in range(2)]
    make.activity(contact_id=contact)
    make.activity(contact_id=contact)
    make.activity(contact_id=contact)

    impact = api.get(f"/api/contacts/{contact}/delete-impact").json()
    assert impact == {"deals": 2, "activities": 3}

    assert api.delete(f"/api/contacts/{contact}").status_code == 204

    assert all(deal_row(deal).main_contact_id is None for deal in deals)
    assert count(activities) == 0


def test_a_deals_activities_stay_when_its_main_contact_goes(api, make):
    contact = make.contact()
    deal = make.deal(main_contact_id=contact)
    make.activity(deal_id=deal)
    make.activity(contact_id=contact)

    api.delete(f"/api/contacts/{contact}")

    assert count(activities, activities.c.deal_id == deal) == 1
    assert count(activities) == 1


def test_deleting_a_deal_removes_its_activities_and_stage_changes(api, make):
    deal = make.deal()
    other = make.deal("Other")
    make.activity(deal_id=deal)
    make.activity(deal_id=deal)
    make.activity(deal_id=other)
    api.post(f"/api/deals/{deal}/move", json={"stage": "qualified"})

    impact = api.get(f"/api/deals/{deal}/delete-impact").json()
    assert impact == {"activities": 2, "stage_changes": 1, "won": False, "value": 10000, "held_by": []}

    assert api.delete(f"/api/deals/{deal}").status_code == 204

    assert count(activities) == 1
    assert count(stage_changes) == 0


def test_deleting_a_won_deal_says_so_and_its_revenue_leaves_the_dashboard(api, make):
    deal = make.deal(stage="won", value=7000, close_date=TODAY)
    assert api.get("/api/dashboard").json()["revenue_this_month"] == 7000

    impact = api.get(f"/api/deals/{deal}/delete-impact").json()
    assert impact["won"] is True
    assert impact["value"] == 7000

    api.delete(f"/api/deals/{deal}")
    assert api.get("/api/dashboard").json()["revenue_this_month"] == 0


def test_deleting_an_activity_removes_it_from_timelines_and_the_dashboard(api, make):
    contact = make.contact()
    deal = make.deal(main_contact_id=contact)
    activity = make.activity(deal_id=deal, follow_up_date=date(2026, 11, 5), occurred_at=NOW)

    assert api.get(f"/api/contacts/{contact}/timeline").json()["total"] == 1
    assert api.get("/api/dashboard").json()["follow_ups"]["upcoming"] == 1

    assert api.delete(f"/api/activities/{activity}").status_code == 204

    assert api.get(f"/api/contacts/{contact}/timeline").json()["total"] == 0
    assert api.get(f"/api/deals/{deal}/timeline").json()["total"] == 0
    dashboard = api.get("/api/dashboard").json()
    assert dashboard["follow_ups"]["upcoming"] == 0
    assert dashboard["recent"] == []


def test_a_won_deal_stays_counted_after_its_organization_and_contact_go(api, make):
    organization = make.organization()
    contact = make.contact(organization_id=organization)
    make.deal(
        stage="won",
        value=9000,
        close_date=TODAY,
        organization_id=organization,
        main_contact_id=contact,
    )

    api.delete(f"/api/organizations/{organization}")
    api.delete(f"/api/contacts/{contact}")

    dashboard = api.get("/api/dashboard").json()
    assert dashboard["revenue_this_month"] == 9000
    assert dashboard["deals_won_this_month"] == 1


# Bills hold an organization, and quotes and invoices each hold a deal. These stand in for an
# area's records all the same, so the tests here need no area: a deal's activities, and an
# organization's contacts and deals.
STAND_IN_HOLDS = [
    Hold(activities.c.deal_id, "activity"),
    Hold(contacts.c.organization_id, "contact"),
    Hold(deals.c.organization_id, "deal"),
]


@pytest.fixture
def held(local_app):
    local_app.dependency_overrides[holds.app_holds] = lambda: STAND_IN_HOLDS


def where(hold: Hold) -> tuple[str, str, str]:
    return hold.link.table.name, hold.link.name, hold.noun


def test_a_bills_supplier_a_quotes_deal_and_an_invoices_deal_are_the_only_holds_the_areas_give():
    """In the order main.AREAS has the areas, which is the order a refusal names them in."""
    every = [
        ("bills", "organization_id", "bill"),
        ("quotes", "deal_id", "quote"),
        ("invoices", "deal_id", "invoice"),
    ]
    assert [where(hold) for area in main.AREAS for hold in area.holds] == every
    assert [where(hold) for hold in main.app.state.holds] == every
    assert [hold.held for hold in main.app.state.holds] == [organizations, deals, deals]
    assert main.app.state.holds[-1].link is invoices.c.deal_id


def test_an_organization_with_bills_cant_be_deleted_until_they_are_deleted_or_moved(api, make):
    """Through the app as it's put together, with no stand-in holds (BL17)."""
    supplier = make.organization("Lumen Stack")
    other = make.organization("Signal Yard")
    deleted, moved, last = [make.bill(supplier, f"LS-{number}") for number in range(3)]

    impact = api.get(f"/api/organizations/{supplier}/delete-impact").json()
    assert impact == {"contacts": 0, "deals": 0, "held_by": [{"noun": "bill", "count": 3}]}
    refused = api.delete(f"/api/organizations/{supplier}")
    assert (refused.status_code, refused.json()) == (
        409,
        {"detail": "This organization has 3 bills, so it can't be deleted."},
    )
    assert count(bills) == 3

    assert api.delete(f"/api/bills/{deleted}").status_code == 204
    assert api.patch(f"/api/bills/{moved}", json={"organization_id": other}).status_code == 200
    refused = api.delete(f"/api/organizations/{supplier}")
    assert (refused.status_code, refused.json()["detail"]) == (
        409,
        "This organization has 1 bill, so it can't be deleted.",
    )

    assert api.delete(f"/api/bills/{last}").status_code == 204
    assert api.get(f"/api/organizations/{supplier}/delete-impact").json()["held_by"] == []
    assert api.delete(f"/api/organizations/{supplier}").status_code == 204
    # The bill that moved now holds its new supplier.
    assert api.delete(f"/api/organizations/{other}").status_code == 409
    assert api.get(f"/api/bills/{moved}").json()["organization_name"] == "Signal Yard"


def test_a_bill_holds_only_its_own_supplier_and_never_a_deal(api, make):
    supplier = make.organization("Lumen Stack")
    customer = make.organization("Harbor & Pine")
    deal = make.deal(organization_id=customer)
    make.bill(supplier)

    assert api.get(f"/api/deals/{deal}/delete-impact").json()["held_by"] == []
    assert api.delete(f"/api/deals/{deal}").status_code == 204
    assert api.delete(f"/api/organizations/{customer}").status_code == 204
    assert api.get(f"/api/organizations/{supplier}").status_code == 200


def a_quote(api, deal: int) -> dict:
    added = api.post("/api/quotes", json={"deal_id": deal})
    assert added.status_code == 201, added.text
    return added.json()


def test_a_deal_with_quotes_cant_be_deleted_and_says_how_many(api, make):
    """QT23, through the app's own holds rather than stand-ins."""
    deal = make.deal()
    a_quote(api, deal)
    assert api.get(f"/api/deals/{deal}/delete-impact").json()["held_by"] == [{"noun": "quote", "count": 1}]
    assert api.delete(f"/api/deals/{deal}").json() == {"detail": "This deal has 1 quote, so it can't be deleted."}

    a_quote(api, deal)
    refused = api.delete(f"/api/deals/{deal}")
    assert (refused.status_code, refused.json()) == (
        409,
        {"detail": "This deal has 2 quotes, so it can't be deleted."},
    )
    assert api.get(f"/api/deals/{deal}").status_code == 200
    assert count(quotes) == 2


def test_a_deal_with_no_quotes_still_deletes(api, make):
    other = make.deal("Has the quotes")
    a_quote(api, other)
    free = make.deal("Has none")
    assert api.get(f"/api/deals/{free}/delete-impact").json()["held_by"] == []
    assert api.delete(f"/api/deals/{free}").status_code == 204


def test_an_organization_with_quotes_on_its_deals_still_deletes(api, make, deal_row):
    """Quotes hold their deal, not its organization (QT23)."""
    organization = make.organization()
    deal = make.deal(organization_id=organization)
    quote = a_quote(api, deal)

    assert api.get(f"/api/organizations/{organization}/delete-impact").json()["held_by"] == []
    assert api.delete(f"/api/organizations/{organization}").status_code == 204

    assert deal_row(deal).organization_id is None
    kept = api.get(f"/api/quotes/{quote['id']}").json()
    assert (kept["number"], kept["prepared_for"]["organization"]) == (quote["number"], None)


def test_a_hold_holds_the_table_its_link_points_at():
    assert [hold.held for hold in STAND_IN_HOLDS] == [deals, organizations, organizations]


def test_a_held_deal_says_what_holds_it_and_cant_be_deleted(api, make, held):
    deal = make.deal()
    make.activity(deal_id=deal)
    make.activity(deal_id=deal)

    assert api.get(f"/api/deals/{deal}/delete-impact").json()["held_by"] == [{"noun": "activity", "count": 2}]

    refused = api.delete(f"/api/deals/{deal}")
    assert (refused.status_code, refused.json()) == (
        409,
        {"detail": "This deal has 2 activities, so it can't be deleted."},
    )
    assert api.get(f"/api/deals/{deal}").status_code == 200
    assert count(activities) == 2


def test_a_held_organization_names_each_kind_that_holds_it(api, make, held):
    organization = make.organization()
    make.contact(organization_id=organization)
    make.deal("One", organization_id=organization)
    make.deal("Two", organization_id=organization)

    impact = api.get(f"/api/organizations/{organization}/delete-impact").json()
    assert impact["held_by"] == [{"noun": "contact", "count": 1}, {"noun": "deal", "count": 2}]

    refused = api.delete(f"/api/organizations/{organization}")
    assert refused.status_code == 409
    assert refused.json()["detail"] == "This organization has 1 contact and 2 deals, so it can't be deleted."
    assert api.get(f"/api/organizations/{organization}").status_code == 200


def test_only_what_points_at_a_record_holds_it(api, make, held):
    held_deal = make.deal("Held")
    free_deal = make.deal("Free")
    make.activity(deal_id=held_deal)
    organization = make.organization()

    assert api.get(f"/api/deals/{free_deal}/delete-impact").json()["held_by"] == []
    assert api.delete(f"/api/deals/{free_deal}").status_code == 204
    # A deal's hold is on deals only, so an organization with none of its own goes.
    assert api.delete(f"/api/organizations/{organization}").status_code == 204
    assert api.get(f"/api/deals/{held_deal}").status_code == 200


def test_a_missing_record_is_still_a_404_with_holds_given(api, held):
    assert api.delete("/api/deals/999").status_code == 404
    assert api.get("/api/organizations/999/delete-impact").status_code == 404


@pytest.mark.parametrize(
    ("items", "said"),
    [
        (["2 quotes"], "2 quotes"),
        (["2 quotes", "1 invoice"], "2 quotes and 1 invoice"),
        (["2 quotes", "1 invoice", "3 bills"], "2 quotes, 1 invoice and 3 bills"),
    ],
)
def test_what_holds_a_record_is_listed_as_a_sentence_says_it(items, said):
    assert holds.listed(items) == said


@pytest.mark.parametrize(
    ("count", "noun", "said"),
    [
        (1, "invoice", "1 invoice"),
        (3, "invoice", "3 invoices"),
        (1, "activity", "1 activity"),
        (2, "activity", "2 activities"),
    ],
)
def test_each_count_has_its_noun_in_the_plural_where_it_needs_one(count, noun, said):
    assert holds.plural(count, noun) == said
