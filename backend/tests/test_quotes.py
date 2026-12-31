"""Quotes through the API: adding, lines and amounts, statuses, accepting, what sending
fixes, and who changed what (QT1 to QT33)."""

import threading
from datetime import date, timedelta

import pytest
from accountable import db, users
from accountable.api import MAX_CENTS, MAX_NOTES
from accountable.company.tables import company_settings
from accountable.crm import rules
from accountable.crm.tables import contacts, deals, organizations
from accountable.products.tables import name_key, products
from accountable.quotes import router
from accountable.quotes.tables import quote_lines, quotes
from conftest import NOW, TODAY, insert_row
from sqlalchemy import func, select, update

QUOTES = "/api/quotes"
ALEX, DANA, THEO, _ROBIN = users.TEAMMATES
LATER = NOW + timedelta(hours=2)
NOW_TEXT = "2026-10-31T15:00:00Z"
LATER_TEXT = "2026-10-31T17:00:00Z"
IN_30_DAYS = "2026-11-30"

COMPANY = {
    "name": "Plainsong Systems",
    "address": "48 Orchard Row, Suite 210\nBrooklyn, NY 11201",
    "email": "accounts@plainsong.example",
    "phone": "(718) 555-0142",
}

QUANTITY_MESSAGE = "Enter a whole number from 1 to 1,000,000"
PRICE_MESSAGE = "Enter a price in dollars and cents, such as 49.50"
ARCHIVED = "This product is archived. Choose another."
TOO_MANY_LINES = "Keep the quote to 100 lines or fewer"
SUBTOTAL_TOO_BIG = "Keep the subtotal to $1 trillion or less"
BEFORE_THE_QUOTES_DATE = "Choose a date on or after the quote's date"
CLOSED_TO_NEW_QUOTES = "This deal is closed, so it can't take a new quote."


def named(teammate) -> dict:
    return {"id": teammate.id, "name": teammate.name or teammate.email}


SAMPLE_SETTINGS = {
    "company_name": COMPANY["name"],
    "address": COMPANY["address"],
    "email": COMPANY["email"],
    "phone": COMPANY["phone"],
    "tax_label": "Sales tax",
    "tax_rate": 8875,
}


def change_settings(**values) -> None:
    with db.writing() as conn:
        conn.execute(update(company_settings).values(**values))


@pytest.fixture
def company(database) -> None:
    """The sample company's details and tax, as the Company settings page would save them."""
    change_settings(**SAMPLE_SETTINGS)


@pytest.fixture
def deal(database) -> int:
    """An open deal with an organization and a main contact, at a company whose details are saved.

    Put down in one go, because each save to the database costs these tests a few milliseconds.
    """
    with db.writing() as conn:
        conn.execute(update(company_settings).values(**SAMPLE_SETTINGS))
        organization = insert_row(conn, organizations, name="Harbor & Pine")
        contact = insert_row(conn, contacts, name="Sam Carter", organization_id=organization, status="lead")
        values = {
            "name": "Renewal and upgrade",
            "stage": "proposal",
            "value": 10000,
            "close_date": date(2026, 12, 1),
            "organization_id": organization,
            "main_contact_id": contact,
        }
        return rules.add_deal(conn, values, today=TODAY, now=NOW, user_id=None)


def add_products(*listed: tuple[str, int, str | None]) -> list[int]:
    """Active products, by nobody, as name, unit price in cents and description."""
    with db.writing() as conn:
        return [
            insert_row(
                conn, products, name=name, name_key=name_key(name), unit_price_cents=cents, description=description
            )
            for name, cents, description in listed
        ]


LICENSE = ("Standard license, per user per year", 48000, "One named user, with every module and updates.")
SUPPORT = ("Annual support plan", 360000, "Email and phone support on weekdays, 9 to 5.")
SEAT = ("Extra user seat, per month", 4950, "For seasonal staff, billed monthly on top of a license.")


@pytest.fixture
def license(database) -> int:
    [product] = add_products(LICENSE)
    return product


def line(product: int, quantity: int = 1, unit_price_cents: int = 4950, **values) -> dict:
    """A new line, as the form sends one."""
    return {
        "product_id": product,
        "description": None,
        "quantity": quantity,
        "unit_price_cents": unit_price_cents,
        **values,
    }


def add(api, deal: int, lines=(), **values) -> dict:
    reply = api.post(QUOTES, json={"deal_id": deal, "lines": list(lines), **values})
    assert reply.status_code == 201, reply.text
    return reply.json()


def read(api, quote: dict | int) -> dict:
    reply = api.get(f"{QUOTES}/{quote if isinstance(quote, int) else quote['id']}")
    assert reply.status_code == 200, reply.text
    return reply.json()


def error_fields(reply) -> dict[str, str]:
    assert reply.status_code == 422, reply.text
    return reply.json()["fields"]


def refused(reply) -> str:
    assert reply.status_code == 409, reply.text
    return reply.json()["detail"]


def how_many(table=quotes) -> int:
    with db.reading() as conn:
        return conn.execute(select(func.count()).select_from(table)).scalar_one()


def organization_of(deal_id: int) -> int:
    with db.reading() as conn:
        return conn.execute(select(deals.c.organization_id).where(deals.c.id == deal_id)).scalar_one()


def amounts(quote: dict) -> tuple[int, int, int]:
    return quote["subtotal_cents"], quote["tax_cents"], quote["total_cents"]


@pytest.fixture
def later_as(api, sign_in_as):
    """Makes the next requests as this teammate, two hours after the api's own, which are Alex's."""

    def switch(teammate):
        api.app.dependency_overrides[db.utc_now] = lambda: LATER
        return sign_in_as(teammate.id)

    return switch


# A new draft, before it's saved (QT4, QT5)


def test_a_new_draft_starts_from_the_deal_and_the_settings(api, deal):
    reply = api.get(f"{QUOTES}/new?deal_id={deal}")
    assert reply.status_code == 200, reply.text
    assert reply.json() == {
        "id": None,
        "number": None,
        "status": "draft",
        "deal": {"id": deal, "name": "Renewal and upgrade", "open": True, "accepted_quote": None},
        "quote_date": TODAY.isoformat(),
        "valid_until": IN_30_DAYS,
        "sent_on": None,
        "decided_on": None,
        "company": COMPANY,
        "prepared_for": {"organization": "Harbor & Pine", "contact": "Sam Carter"},
        "tax_label": "Sales tax",
        "tax_rate": "8.875",
        "lines": [],
        "subtotal_cents": 0,
        "tax_cents": 0,
        "total_cents": 0,
        "created_at": None,
        "created_by": None,
        "updated_at": None,
        "updated_by": None,
    }


@pytest.mark.parametrize("stage", ["won", "lost"])
def test_a_new_draft_for_a_closed_deal_says_the_deal_is_closed(api, make, stage):
    closed = make.deal(stage=stage)
    assert api.get(f"{QUOTES}/new?deal_id={closed}").json()["deal"]["open"] is False


def test_a_new_draft_for_a_deal_that_doesnt_exist_is_missing(api):
    assert api.get(f"{QUOTES}/new?deal_id=999").status_code == 404
    assert "deal_id" in error_fields(api.get(f"{QUOTES}/new"))


def test_opening_a_new_draft_saves_nothing_and_takes_no_number(api, deal):
    for _ in range(3):
        api.get(f"{QUOTES}/new?deal_id={deal}")
    assert how_many() == 0
    assert add(api, deal)["number"] == "QT-0001"


# Adding (QT5, QT6)


def test_the_first_save_takes_the_next_number_and_todays_date(api, deal):
    first = add(api, deal)
    assert (first["number"], first["status"]) == ("QT-0001", "draft")
    assert (first["quote_date"], first["valid_until"]) == (TODAY.isoformat(), IN_30_DAYS)
    assert (first["sent_on"], first["decided_on"]) == (None, None)
    assert first["deal"] == {"id": deal, "name": "Renewal and upgrade", "open": True, "accepted_quote": None}
    assert (first["created_by"], first["created_at"]) == (named(ALEX), NOW_TEXT)
    assert (first["updated_by"], first["updated_at"]) == (named(ALEX), NOW_TEXT)
    assert add(api, deal)["number"] == "QT-0002"


def test_reading_a_quote_gives_what_adding_it_gave(api, deal, license):
    added = add(api, deal, [line(license, quantity=3)])
    assert read(api, added) == added
    assert api.get(f"{QUOTES}/999").status_code == 404


def test_an_add_that_is_refused_gives_its_number_back(api, deal, make):
    archived = make.product("Label printer", active=False)
    assert "lines.0.product_id" in error_fields(api.post(QUOTES, json={"deal_id": deal, "lines": [line(archived)]}))
    assert how_many() == 0
    assert add(api, deal)["number"] == "QT-0001"


def test_an_add_that_crashes_gives_its_number_back(local_app, api, deal, license, monkeypatch):
    def fail(*_args, **_values):
        raise RuntimeError("partway through")

    with monkeypatch.context() as patch:
        patch.setattr(router, "_write_lines", fail)
        with pytest.raises(RuntimeError):
            api.post(QUOTES, json={"deal_id": deal, "lines": [line(license)]})
    assert how_many() == 0
    assert add(api, deal)["number"] == "QT-0001"


@pytest.mark.parametrize("stage", ["won", "lost"])
def test_a_quote_cant_be_added_on_a_closed_deal(api, make, stage):
    closed = make.deal(stage=stage)
    assert refused(api.post(QUOTES, json={"deal_id": closed, "lines": []})) == CLOSED_TO_NEW_QUOTES
    assert how_many() == 0


def test_a_quote_needs_a_deal_that_exists(api, database):
    assert error_fields(api.post(QUOTES, json={"deal_id": 999, "lines": []})) == {"deal_id": "Choose a deal"}
    assert error_fields(api.post(QUOTES, json={"lines": []})) == {"deal_id": "Choose a deal"}


def test_the_valid_until_date_can_be_chosen_from_the_quotes_date_on(api, deal):
    assert add(api, deal, valid_until="2026-12-24")["valid_until"] == "2026-12-24"
    assert add(api, deal, valid_until=TODAY.isoformat())["valid_until"] == TODAY.isoformat()
    yesterday = (TODAY - timedelta(days=1)).isoformat()
    reply = api.post(QUOTES, json={"deal_id": deal, "valid_until": yesterday})
    assert error_fields(reply) == {"valid_until": BEFORE_THE_QUOTES_DATE}
    assert error_fields(api.post(QUOTES, json={"deal_id": deal, "valid_until": "soon"})) == {
        "valid_until": "Choose a valid-until date"
    }


# Lines (QT7 to QT10)


def test_a_new_line_takes_its_name_from_the_product_whatever_the_request_says(api, deal, license):
    sent = line(license, quantity=40, unit_price_cents=45000, description="Agreed in March.", name="Planted")
    [added] = add(api, deal, [sent])["lines"]
    assert added == {
        "id": added["id"],
        "product_id": license,
        "name": "Standard license, per user per year",
        "description": "Agreed in March.",
        "quantity": 40,
        "unit_price_cents": 45000,
        "amount_cents": 1800000,
    }


def test_lines_keep_the_order_they_were_sent_in_and_a_product_can_be_on_two(api, deal, license, make):
    support = make.product("Annual support plan", unit_price_cents=360000)
    added = add(api, deal, [line(support), line(license), line(support, quantity=2)])
    assert [(each["name"], each["quantity"]) for each in added["lines"]] == [
        ("Annual support plan", 1),
        ("Standard license, per user per year", 1),
        ("Annual support plan", 2),
    ]


def test_only_a_product_on_the_price_list_can_be_added(api, deal, license, make):
    archived = make.product("Label printer", active=False)
    sent = [line(license), line(archived), line(999), {"quantity": 1, "unit_price_cents": 1}]
    assert error_fields(api.post(QUOTES, json={"deal_id": deal, "lines": sent})) == {
        "lines.1.product_id": ARCHIVED,
        "lines.2.product_id": "Choose a product",
        "lines.3.product_id": "Choose a product",
    }


@pytest.mark.parametrize("quantity", [1, 1_000_000])
def test_a_quantity_from_1_to_a_million_is_taken(api, deal, license, quantity):
    assert add(api, deal, [line(license, quantity=quantity)])["lines"][0]["quantity"] == quantity


@pytest.mark.parametrize("quantity", [0, -1, 1_000_001, 1.5, "2", None, True])
def test_any_other_quantity_is_refused_beside_its_line(api, deal, license, quantity):
    sent = [line(license), line(license, quantity=quantity)]
    assert error_fields(api.post(QUOTES, json={"deal_id": deal, "lines": sent})) == {
        "lines.1.quantity": QUANTITY_MESSAGE
    }


@pytest.mark.parametrize("cents", [0, MAX_CENTS])
def test_a_unit_price_from_nothing_to_a_trillion_dollars_is_taken(api, deal, license, cents):
    assert add(api, deal, [line(license, unit_price_cents=cents)])["subtotal_cents"] == cents


@pytest.mark.parametrize("cents", [-1, MAX_CENTS + 1, 49.5, "4950", None])
def test_any_other_unit_price_is_refused_beside_its_line(api, deal, license, cents):
    sent = [line(license, unit_price_cents=cents)]
    assert error_fields(api.post(QUOTES, json={"deal_id": deal, "lines": sent})) == {
        "lines.0.unit_price_cents": PRICE_MESSAGE
    }


def test_a_description_can_be_long_and_keeps_its_lines_but_not_past_the_limit(api, deal, license):
    longest = "Line one\n" + "x" * (MAX_NOTES - 9)
    assert add(api, deal, [line(license, description=longest)])["lines"][0]["description"] == longest
    assert add(api, deal, [line(license, description="   ")])["lines"][0]["description"] is None
    reply = api.post(QUOTES, json={"deal_id": deal, "lines": [line(license, description=longest + "x")]})
    assert error_fields(reply) == {"lines.0.description": "Keep the description to 10,000 characters or fewer"}


def test_a_quote_takes_100_lines_and_no_more(api, deal, license):
    assert len(add(api, deal, [line(license)] * 100)["lines"]) == 100
    reply = api.post(QUOTES, json={"deal_id": deal, "lines": [line(license)] * 101})
    assert error_fields(reply) == {"lines": TOO_MANY_LINES}


def test_a_subtotal_goes_to_a_trillion_dollars_and_no_further(api, deal, license):
    most = [line(license, unit_price_cents=MAX_CENTS - 1), line(license, unit_price_cents=1)]
    assert add(api, deal, most)["subtotal_cents"] == MAX_CENTS
    reply = api.post(QUOTES, json={"deal_id": deal, "lines": [*most, line(license, unit_price_cents=1)]})
    assert error_fields(reply) == {"lines": SUBTOTAL_TOO_BIG}
    assert how_many(quote_lines) == 2


def test_lines_that_arent_lines_are_refused(api, deal):
    for sent in ("three", [3], [None], {"product_id": 1}):
        assert "lines" in error_fields(api.post(QUOTES, json={"deal_id": deal, "lines": sent})), sent


# Amounts and tax (QT11 to QT13, B16)


@pytest.fixture
def three_lines(license) -> list[dict]:
    """The spec's own quote: $23,988.00 before tax, and 8.875% of it is $2,128.935, a half cent."""
    support, seat = add_products(SUPPORT, SEAT)
    return [
        line(license, quantity=40, unit_price_cents=48000),
        line(support, quantity=1, unit_price_cents=360000),
        line(seat, quantity=24, unit_price_cents=4950),
    ]


def test_three_lines_add_up_to_the_cent_with_a_half_cent_of_tax_rounding_up(api, deal, three_lines):
    added = add(api, deal, three_lines)
    assert [each["amount_cents"] for each in added["lines"]] == [1920000, 360000, 118800]
    assert amounts(added) == (2398800, 212894, 2611694)
    assert (added["tax_label"], added["tax_rate"]) == ("Sales tax", "8.875")


def test_every_amount_comes_from_the_lines_whatever_the_request_says(api, deal, three_lines):
    planted = [{**each, "amount_cents": 1} for each in three_lines]
    added = add(api, deal, planted, subtotal_cents=1, tax_cents=1, total_cents=1, tax_rate="0", number="QT-9999")
    assert amounts(added) == (2398800, 212894, 2611694)
    assert added["number"] == "QT-0001"
    with db.reading() as conn:
        assert conn.execute(select(quotes.c.subtotal_cents)).scalar_one() == 2398800


def test_a_quote_with_no_lines_adds_up_to_nothing(api, deal):
    assert amounts(add(api, deal)) == (0, 0, 0)


def test_a_date_is_a_plain_date(api, deal):
    assert date.fromisoformat(add(api, deal)["quote_date"]) == TODAY


# The lists: every quote, a deal's, and an organization's (QT29, QT32, QT33)


def test_the_list_has_each_quote_with_its_deal_its_organization_and_its_amounts(api, deal, three_lines, make):
    bare = make.deal("No organization yet", stage="new")
    first, second = add(api, deal, three_lines), add(api, bare, valid_until="2026-12-24")
    organization = organization_of(deal)
    assert api.get(QUOTES).json() == [
        {
            "id": second["id"],
            "number": "QT-0002",
            "status": "draft",
            "deal": {"id": bare, "name": "No organization yet"},
            "organization": None,
            "quote_date": TODAY.isoformat(),
            "valid_until": "2026-12-24",
            "subtotal_cents": 0,
            "tax_cents": 0,
            "total_cents": 0,
        },
        {
            "id": first["id"],
            "number": "QT-0001",
            "status": "draft",
            "deal": {"id": deal, "name": "Renewal and upgrade"},
            "organization": {"id": organization, "name": "Harbor & Pine"},
            "quote_date": TODAY.isoformat(),
            "valid_until": IN_30_DAYS,
            "subtotal_cents": 2398800,
            "tax_cents": 212894,
            "total_cents": 2611694,
        },
    ]


def test_the_list_narrows_to_a_deals_quotes_or_an_organizations_newest_first(api, deal, make):
    elsewhere = make.organization("Kestrel Works")
    other_deal = make.deal("Second site", organization_id=elsewhere)
    organization = organization_of(deal)
    sibling = make.deal("Training", organization_id=organization)
    for each in (deal, other_deal, sibling, deal):
        add(api, each)

    def numbers(query: str) -> list[str]:
        return [row["number"] for row in api.get(f"{QUOTES}?{query}").json()]

    assert numbers(f"deal_id={deal}") == ["QT-0004", "QT-0001"]
    assert numbers(f"organization_id={organization}") == ["QT-0004", "QT-0003", "QT-0001"]
    assert numbers(f"organization_id={elsewhere}") == ["QT-0002"]
    assert numbers("deal_id=999") == []
    assert "deal_id" in error_fields(api.get(f"{QUOTES}?deal_id=abc"))
    assert "organization_id" in error_fields(api.get(f"{QUOTES}?organization_id=0"))


# Saving a draft (QT8, QT9, QT15)


def save(api, quote: dict, **changes) -> dict:
    reply = api.patch(f"{QUOTES}/{quote['id']}", json=changes)
    assert reply.status_code == 200, reply.text
    return reply.json()


SENT_FOR_A_SAVED_LINE = ("id", "product_id", "description", "quantity", "unit_price_cents")


def kept(saved_line: dict, **changes) -> dict:
    """A line already on the quote, as the form sends it back: by its id, with its product beside it."""
    return {name: saved_line[name] for name in SENT_FOR_A_SAVED_LINE} | changes


def by_id_alone(saved_line: dict) -> dict:
    """A saved line with no product beside its id, as a client other than the form might send it."""
    return {name: value for name, value in kept(saved_line).items() if name != "product_id"}


def test_a_drafts_valid_until_date_can_change_but_not_to_before_its_date(api, deal):
    quote = add(api, deal)
    assert save(api, quote, valid_until="2027-01-15")["valid_until"] == "2027-01-15"
    assert save(api, quote, valid_until=TODAY.isoformat())["valid_until"] == TODAY.isoformat()
    reply = api.patch(f"{QUOTES}/{quote['id']}", json={"valid_until": "2026-10-30"})
    assert error_fields(reply) == {"valid_until": BEFORE_THE_QUOTES_DATE}
    assert read(api, quote)["valid_until"] == TODAY.isoformat()


def test_a_save_takes_the_lines_whole_and_in_order(api, deal, three_lines, make):
    quote = add(api, deal, three_lines)
    licenses, support, seats = quote["lines"]
    kiosk = make.product("Front desk kiosk", unit_price_cents=114999)

    saved = save(
        api,
        quote,
        lines=[
            kept(seats, quantity=12),
            line(kiosk, quantity=2, unit_price_cents=110000, description="With a stand."),
            kept(licenses, description="Agreed in March.", unit_price_cents=45000),
        ],
    )

    assert [(each["id"] in (seats["id"], licenses["id"]), each["name"]) for each in saved["lines"]] == [
        (True, "Extra user seat, per month"),
        (False, "Front desk kiosk"),
        (True, "Standard license, per user per year"),
    ]
    assert [(each["quantity"], each["unit_price_cents"], each["amount_cents"]) for each in saved["lines"]] == [
        (12, 4950, 59400),
        (2, 110000, 220000),
        (40, 45000, 1800000),
    ]
    assert [each["description"] for each in saved["lines"]] == [None, "With a stand.", "Agreed in March."]
    assert saved["subtotal_cents"] == 59400 + 220000 + 1800000
    assert support["id"] not in [each["id"] for each in saved["lines"]]
    assert read(api, quote) == saved
    assert how_many(quote_lines) == 3


def test_a_save_without_lines_leaves_them_and_with_none_removes_them(api, deal, three_lines):
    quote = add(api, deal, three_lines)
    assert len(save(api, quote, valid_until="2026-12-24")["lines"]) == 3
    emptied = save(api, quote, lines=[])
    assert (emptied["lines"], amounts(emptied)) == ([], (0, 0, 0))


def test_a_line_keeps_its_name_however_the_product_changes(api, deal, license):
    """QT9: renaming, repricing or archiving the product never changes a quote, and the line can still be saved."""
    quote = add(api, deal, [line(license, quantity=2, unit_price_cents=48000)])
    renamed = api.patch(
        f"/api/products/{license}", json={"name": "Seat license", "unit_price_cents": 99900, "active": False}
    )
    assert renamed.status_code == 200, renamed.text

    [shown] = read(api, quote)["lines"]
    assert (shown["name"], shown["unit_price_cents"]) == ("Standard license, per user per year", 48000)
    [saved] = save(api, quote, lines=[kept(shown, quantity=3, name="Planted", product_id=999)])["lines"]
    assert (saved["name"], saved["product_id"], saved["quantity"]) == (
        "Standard license, per user per year",
        license,
        3,
    )
    again = api.patch(f"{QUOTES}/{quote['id']}", json={"lines": [kept(saved), line(license)]})
    assert error_fields(again) == {"lines.1.product_id": ARCHIVED}


def test_a_line_from_another_quote_or_sent_twice_is_refused(api, deal, license):
    quote, other = add(api, deal, [line(license)]), add(api, deal, [line(license)])
    [own], [theirs] = quote["lines"], other["lines"]
    reply = api.patch(f"{QUOTES}/{quote['id']}", json={"lines": [kept(own), kept(theirs), kept(own)]})
    assert error_fields(reply) == {
        "lines.1.id": "This line isn't on this quote",
        "lines.2.id": "This line isn't on this quote",
    }
    assert read(api, other) == other


def test_a_save_puts_back_a_line_a_teammate_removed_meanwhile(api, deal, three_lines):
    """QT15: the last save wins. A form filled before the line went still has it, and its save puts it back."""
    quote = add(api, deal, three_lines)
    licenses, support, seats = quote["lines"]
    save(api, quote, lines=[kept(licenses), kept(seats)])

    saved = save(api, quote, lines=[kept(licenses), kept(support, quantity=2), kept(seats)])

    assert [(each["name"], each["quantity"], each["unit_price_cents"]) for each in saved["lines"]] == [
        ("Standard license, per user per year", 40, 48000),
        ("Annual support plan", 2, 360000),
        ("Extra user seat, per month", 24, 4950),
    ]
    assert [each["id"] for each in saved["lines"]][::2] == [licenses["id"], seats["id"]]
    assert saved["subtotal_cents"] == 1920000 + 720000 + 118800
    assert read(api, quote) == saved
    assert how_many(quote_lines) == 3


def test_a_line_put_back_is_a_new_line_so_it_needs_an_active_product_and_takes_its_name(api, deal, license):
    quote = add(api, deal, [line(license), line(license, quantity=2)])
    first, second = quote["lines"]
    save(api, quote, lines=[kept(first)])

    renamed = api.patch(f"/api/products/{license}", json={"name": "Seat license"})
    assert renamed.status_code == 200, renamed.text
    [_, back] = save(api, quote, lines=[kept(first), kept(second)])["lines"]
    assert (back["name"], back["quantity"]) == ("Seat license", 2)

    save(api, quote, lines=[kept(first)])
    archived = api.patch(f"/api/products/{license}", json={"active": False})
    assert archived.status_code == 200, archived.text
    reply = api.patch(f"{QUOTES}/{quote['id']}", json={"lines": [kept(first), kept(back)]})
    assert error_fields(reply) == {"lines.1.product_id": ARCHIVED}
    assert [each["id"] for each in read(api, quote)["lines"]] == [first["id"]]


def test_a_line_that_is_gone_is_refused_without_its_product_or_sent_twice_or_on_a_new_quote(api, deal, license):
    quote = add(api, deal, [line(license), line(license, quantity=2)])
    first, gone = quote["lines"]
    save(api, quote, lines=[kept(first)])
    not_here = "This line isn't on this quote"

    bare = api.patch(f"{QUOTES}/{quote['id']}", json={"lines": [kept(first), by_id_alone(gone)]})
    assert error_fields(bare) == {"lines.1.id": not_here}
    twice = api.patch(f"{QUOTES}/{quote['id']}", json={"lines": [kept(first), kept(gone), kept(gone)]})
    assert error_fields(twice) == {"lines.2.id": not_here}
    # A new quote has no lines yet for a form to have been filled with.
    new = api.post(QUOTES, json={"deal_id": deal, "lines": [kept(gone)]})
    assert error_fields(new) == {"lines.0.id": not_here}
    assert [each["id"] for each in read(api, quote)["lines"]] == [first["id"]]


def test_a_save_past_a_limit_changes_nothing(api, deal, license):
    quote = add(api, deal, [line(license, unit_price_cents=MAX_CENTS)])
    [only] = quote["lines"]
    too_much = api.patch(f"{QUOTES}/{quote['id']}", json={"lines": [kept(only), line(license, unit_price_cents=1)]})
    assert error_fields(too_much) == {"lines": SUBTOTAL_TOO_BIG}
    too_many = api.patch(f"{QUOTES}/{quote['id']}", json={"lines": [line(license)] * 101})
    assert error_fields(too_many) == {"lines": TOO_MANY_LINES}
    bad = api.patch(f"{QUOTES}/{quote['id']}", json={"lines": [kept(only, quantity=0)], "valid_until": "2027-01-01"})
    assert error_fields(bad) == {"lines.0.quantity": QUANTITY_MESSAGE}
    assert read(api, quote) == quote


def test_a_save_to_a_quote_that_doesnt_exist_is_missing(api, database):
    assert api.patch(f"{QUOTES}/999", json={"lines": []}).status_code == 404


def test_a_draft_on_a_deal_that_has_closed_can_still_be_saved(api, deal, license):
    """QT6: a deal that closes some other way keeps its quotes as they are."""
    quote = add(api, deal)
    assert api.post(f"/api/deals/{deal}/move", json={"stage": "lost"}).status_code == 200
    assert len(save(api, quote, lines=[line(license)])["lines"]) == 1


# Who added and last changed a quote (QT25, U10)


def test_a_save_that_changes_something_records_who_and_when(api, deal, license, later_as):
    quote = add(api, deal, [line(license)])
    saved = save(later_as(DANA), quote, lines=[kept(quote["lines"][0], quantity=2)])
    assert (saved["created_by"], saved["created_at"]) == (named(ALEX), NOW_TEXT)
    assert (saved["updated_by"], saved["updated_at"]) == (named(DANA), LATER_TEXT)


def test_a_save_that_changes_nothing_isnt_a_change(api, deal, license, later_as):
    quote = add(api, deal, [line(license, description="Per user")], valid_until="2026-12-24")
    same = save(later_as(DANA), quote, valid_until="2026-12-24", lines=[kept(quote["lines"][0])])
    assert same == quote
    assert (same["updated_by"], same["updated_at"]) == (named(ALEX), NOW_TEXT)


def test_changing_only_the_date_or_only_the_order_is_a_change(api, deal, license, later_as):
    quote = add(api, deal, [line(license, quantity=1), line(license, quantity=2)])
    first, second = quote["lines"]
    reordered = save(later_as(DANA), quote, lines=[kept(second), kept(first)])
    assert [each["id"] for each in reordered["lines"]] == [second["id"], first["id"]]
    assert reordered["updated_by"] == named(DANA)
    assert save(later_as(THEO), quote, valid_until="2027-02-01")["updated_by"] == named(THEO)


# Statuses: sending (QT2, QT16, QT17)

TOMORROW = TODAY + timedelta(days=1)
CANT_BE_CHANGED = "QT-0001 has been {status}, so it can't be changed. Copy it to make a new draft."


JSON = {"content-type": "application/json"}


def act(api, quote: dict | int, action: str):
    """A press of one of the quote's buttons: a POST with nothing in it, which still has to say it's JSON."""
    return api.post(f"{QUOTES}/{quote if isinstance(quote, int) else quote['id']}/{action}", headers=JSON)


def done(api, quote: dict, action: str) -> dict:
    reply = act(api, quote, action)
    assert reply.status_code in (200, 201), reply.text
    return reply.json()


def on_another_day(api, day: date) -> None:
    api.app.dependency_overrides[db.local_today] = lambda: day


@pytest.fixture
def draft(api, deal, three_lines) -> dict:
    """QT-0001, the spec's three-line quote on an open deal, ready to send."""
    return add(api, deal, three_lines)


@pytest.fixture
def sent(api, draft) -> dict:
    return done(api, draft, "send")


def test_marking_a_draft_as_sent_records_the_day_and_who(api, draft, later_as):
    sent = done(later_as(DANA), draft, "send")
    assert (sent["status"], sent["sent_on"], sent["decided_on"]) == ("sent", TODAY.isoformat(), None)
    assert (sent["created_by"], sent["updated_by"], sent["updated_at"]) == (named(ALEX), named(DANA), LATER_TEXT)
    assert read(api, draft) == sent
    assert amounts(sent) == amounts(draft)


def test_a_quote_valid_until_today_can_still_be_sent(api, deal, license):
    quote = add(api, deal, [line(license)], valid_until=TODAY.isoformat())
    assert done(api, quote, "send")["status"] == "sent"


def test_a_quote_whose_valid_until_date_has_passed_cant_be_sent(api, deal, license):
    quote = add(api, deal, [line(license)], valid_until=TODAY.isoformat())
    on_another_day(api, TOMORROW)
    assert error_fields(act(api, quote, "send")) == {"valid_until": "Choose a valid-until date from today on."}
    assert read(api, quote)["status"] == "draft"


def test_a_quote_on_a_closed_deal_cant_be_sent(api, deal, draft):
    api.post(f"/api/deals/{deal}/move", json={"stage": "lost"})
    assert refused(act(api, draft, "send")) == "This deal is closed, so its quotes can't be sent."
    assert read(api, draft)["status"] == "draft"


def test_a_quote_cant_be_sent_while_its_deal_has_no_organization(api, deal, draft):
    assert api.delete(f"/api/organizations/{organization_of(deal)}").status_code == 204
    assert refused(act(api, draft, "send")) == "Give the deal an organization before sending its quote."
    assert read(api, draft)["status"] == "draft"


def test_a_quote_with_no_lines_cant_be_sent(api, deal):
    quote = add(api, deal)
    assert refused(act(api, quote, "send")) == "Add a line before sending the quote."
    assert read(api, quote)["status"] == "draft"


@pytest.mark.parametrize("name", [None, ""])
def test_a_quote_cant_be_sent_while_no_company_name_is_saved(api, draft, name):
    change_settings(company_name=name)
    assert refused(act(api, draft, "send")) == "Add the company's name in Company settings first."
    assert read(api, draft)["status"] == "draft"


@pytest.mark.parametrize("change", [{"valid_until": "2027-01-01"}, {"lines": []}, {}])
def test_a_sent_quote_refuses_every_change(api, sent, change):
    reply = api.patch(f"{QUOTES}/{sent['id']}", json=change)
    assert refused(reply) == CANT_BE_CHANGED.format(status="sent")
    assert read(api, sent) == sent


def test_a_bad_line_on_a_sent_quote_still_gets_the_refusal_not_the_lines_error(api, sent):
    """The status is checked first, so a teammate's save to a quote sent meanwhile says why (QT17)."""
    reply = api.patch(f"{QUOTES}/{sent['id']}", json={"lines": [{"quantity": 0}]})
    assert refused(reply) == CANT_BE_CHANGED.format(status="sent")


def test_every_action_on_a_quote_that_doesnt_exist_is_missing(api, database):
    for action in ("send", "accept", "decline", "copy"):
        assert act(api, 999, action).status_code == 404, action


# Statuses: accepting and declining (QT2, QT18 to QT20, S1, S2)

STILL_A_DRAFT = "QT-0001 is still a draft. Mark it as sent first."
ALREADY = "QT-0001 has already been {status}."
DEAL_CLOSED = "This deal is closed, so its quotes can't be accepted."
HAS_ACCEPTED = "This deal already has an accepted quote, QT-0001."


def deal_as_saved(deal_id: int):
    with db.reading() as conn:
        return conn.execute(select(deals).where(deals.c.id == deal_id)).one()


def contact_of(deal_id: int):
    with db.reading() as conn:
        return conn.execute(
            select(contacts).join(deals, deals.c.main_contact_id == contacts.c.id).where(deals.c.id == deal_id)
        ).one()


def test_accepting_marks_the_quote_and_wins_the_deal_at_its_value(api, deal, sent, make, later_as):
    already_won = make.deal("Won last month", stage="won")

    reply = done(later_as(DANA), sent, "accept")

    accepted = reply["quote"]
    assert (accepted["status"], accepted["decided_on"], accepted["sent_on"]) == (
        "accepted",
        TODAY.isoformat(),
        TODAY.isoformat(),
    )
    assert accepted["deal"] == {"id": deal, "name": "Renewal and upgrade", "open": False, "accepted_quote": "QT-0001"}
    assert (accepted["updated_by"], accepted["updated_at"]) == (named(DANA), LATER_TEXT)
    assert reply["changes"] == {
        "deal_name": "Renewal and upgrade",
        "deal_value": 23988,
        "close_date": TODAY.isoformat(),
        "new_customer": "Sam Carter",
    }
    # S1, as dragging the card to Won does it.
    won = deal_as_saved(deal)
    assert (won.stage, won.probability, won.close_date, won.value) == ("won", 100, TODAY, 23988)
    assert won.position < deal_as_saved(already_won).position
    assert (won.updated_by, won.updated_at) == (DANA.id, LATER)
    customer = contact_of(deal)
    assert (customer.status, customer.updated_by, customer.updated_at) == ("customer", DANA.id, LATER)


def test_the_deals_timeline_shows_who_accepted_as_who_moved_it(api, deal, sent, later_as):
    done(later_as(DANA), sent, "accept")
    [entry] = api.get(f"/api/deals/{deal}/timeline").json()["entries"]
    assert (entry["kind"], entry["created_by"], entry["at"]) == ("stage_change", named(DANA), LATER_TEXT)
    assert "Won" in entry["description"]


@pytest.mark.parametrize(
    ("subtotal_cents", "dollars"), [(2399650, 23997), (2399649, 23996), (2399600, 23996), (49, 0), (50, 1)]
)
def test_the_deals_value_is_the_subtotal_to_the_nearest_dollar_with_halves_rounding_up(
    api, deal, license, subtotal_cents, dollars
):
    quote = done(api, add(api, deal, [line(license, unit_price_cents=subtotal_cents)]), "send")
    assert done(api, quote, "accept")["changes"]["deal_value"] == dollars
    assert deal_as_saved(deal).value == dollars


def test_a_deal_with_no_main_contact_is_still_won(api, make, company, license):
    bare = make.deal("No contact", stage="negotiation", organization_id=make.organization())
    quote = done(api, add(api, bare, [line(license)]), "send")
    assert done(api, quote, "accept")["changes"]["new_customer"] is None
    assert deal_as_saved(bare).stage == "won"


def test_accepting_leaves_the_deals_other_quotes_as_they_were(api, deal, sent, license):
    other_draft = add(api, deal, [line(license)])
    other_sent = done(api, add(api, deal, [line(license)]), "send")
    done(api, sent, "accept")
    assert read(api, other_draft)["status"] == "draft"
    assert read(api, other_sent)["status"] == "sent"
    assert read(api, other_sent)["deal"]["accepted_quote"] == "QT-0001"


@pytest.mark.parametrize("stage", ["won", "lost"])
def test_a_closed_deal_cant_accept_a_quote_until_its_open_again(api, deal, sent, stage):
    api.post(f"/api/deals/{deal}/move", json={"stage": stage})
    assert refused(act(api, sent, "accept")) == DEAL_CLOSED
    assert read(api, sent)["status"] == "sent"
    api.post(f"/api/deals/{deal}/move", json={"stage": "negotiation"})
    assert done(api, sent, "accept")["quote"]["status"] == "accepted"


def test_a_deal_with_an_accepted_quote_cant_accept_another_open_or_closed(api, deal, sent, license):
    second = done(api, add(api, deal, [line(license)]), "send")
    done(api, sent, "accept")
    assert refused(act(api, second, "accept")) == HAS_ACCEPTED
    api.post(f"/api/deals/{deal}/move", json={"stage": "negotiation"})
    assert refused(act(api, second, "accept")) == HAS_ACCEPTED
    assert read(api, second)["status"] == "sent"


def test_a_refused_accept_changes_nothing(api, deal, sent, license):
    second = done(api, add(api, deal, [line(license)]), "send")
    done(api, sent, "accept")
    api.post(f"/api/deals/{deal}/move", json={"stage": "qualified"})
    before = deal_as_saved(deal), contact_of(deal), read(api, second)

    assert act(api, second, "accept").status_code == 409

    assert (deal_as_saved(deal), contact_of(deal), read(api, second)) == before
    assert api.get(f"/api/deals/{deal}/timeline").json()["total"] == 2


def test_an_accept_that_fails_partway_leaves_nothing_done(api, deal, sent, monkeypatch):
    before = deal_as_saved(deal)

    def fail(*_args, **_values):
        raise RuntimeError("partway through")

    with monkeypatch.context() as patch:
        patch.setattr("accountable.crm.rules.make_customer", fail)
        with pytest.raises(RuntimeError):
            act(api, sent, "accept")

    assert read(api, sent) == sent
    assert deal_as_saved(deal) == before
    assert api.get(f"/api/deals/{deal}/timeline").json()["total"] == 0
    assert done(api, sent, "accept")["quote"]["status"] == "accepted"


def test_two_accepts_at_once_leave_one_accepted_quote(api, deal, sent, license):
    second = done(api, add(api, deal, [line(license)]), "send")
    replies: list[int] = []
    both = [
        threading.Thread(target=lambda quote=quote: replies.append(act(api, quote, "accept").status_code))
        for quote in (sent, second)
    ]
    for thread in both:
        thread.start()
    for thread in both:
        thread.join()
    assert sorted(replies) == [200, 409]
    assert sorted(read(api, quote)["status"] for quote in (sent, second)) == ["accepted", "sent"]
    assert api.get(f"/api/deals/{deal}/timeline").json()["total"] == 1


def test_an_expired_quote_can_still_be_accepted_or_declined(api, deal, license):
    """QT3: Expired is how a sent quote shows, and is never saved."""
    first = done(api, add(api, deal, [line(license)], valid_until=TODAY.isoformat()), "send")
    second = done(api, add(api, deal, [line(license)], valid_until=TODAY.isoformat()), "send")
    on_another_day(api, TODAY + timedelta(days=40))
    assert read(api, first)["status"] == "sent"
    assert done(api, second, "decline")["status"] == "declined"
    assert done(api, first, "accept")["quote"]["decided_on"] == (TODAY + timedelta(days=40)).isoformat()


def test_declining_marks_the_quote_and_changes_nothing_on_the_deal(api, deal, sent, later_as):
    before = deal_as_saved(deal), contact_of(deal)
    declined = done(later_as(DANA), sent, "decline")
    assert (declined["status"], declined["decided_on"]) == ("declined", TODAY.isoformat())
    assert (declined["updated_by"], declined["updated_at"]) == (named(DANA), LATER_TEXT)
    assert (deal_as_saved(deal), contact_of(deal)) == before


def test_a_won_deals_other_sent_quote_can_still_be_declined(api, deal, sent, license):
    other = done(api, add(api, deal, [line(license)]), "send")
    done(api, sent, "accept")
    assert done(api, other, "decline")["status"] == "declined"


def test_a_draft_cant_be_accepted_or_declined(api, draft):
    for action in ("accept", "decline"):
        assert refused(act(api, draft, action)) == STILL_A_DRAFT, action
    assert read(api, draft) == draft


@pytest.mark.parametrize(("decision", "status"), [("accept", "accepted"), ("decline", "declined")])
def test_nothing_moves_a_quote_on_from_accepted_or_declined(api, deal, sent, decision, status):
    """QT2: statuses only move forward, and each move the table doesn't allow says why."""
    done(api, sent, decision)
    decided = read(api, sent)
    assert decided["status"] == status

    assert refused(act(api, sent, "send")) == "QT-0001 has already been sent."
    for action in ("accept", "decline"):
        assert refused(act(api, sent, action)) == ALREADY.format(status=status), action
    for change in ({"valid_until": "2027-01-01"}, {"lines": []}):
        reply = api.patch(f"{QUOTES}/{sent['id']}", json=change)
        assert refused(reply) == CANT_BE_CHANGED.format(status=status)
    assert read(api, sent) == decided


def test_a_sent_quote_cant_be_sent_again(api, sent):
    assert refused(act(api, sent, "send")) == "QT-0001 has already been sent."
    assert read(api, sent) == sent


# What sending fixes (QT13, QT14, QT26)


def everything_changes(api, deal: int) -> None:
    """The settings, the deal's organization and contact, and both their names."""
    change_settings(
        company_name="Plainsong Group",
        address="1 New Street",
        email="hello@plainsong.example",
        phone=None,
        tax_label=None,
        tax_rate=10000,
    )
    with db.writing() as conn:
        conn.execute(update(organizations).values(name="Harbor, Pine & Co"))
        conn.execute(update(contacts).values(name="Samantha Carter"))


def test_a_draft_follows_the_settings_the_deal_the_organization_and_the_contact(api, deal, draft, make):
    everything_changes(api, deal)

    shown = read(api, draft)

    assert shown["company"] == {
        "name": "Plainsong Group",
        "address": "1 New Street",
        "email": "hello@plainsong.example",
        "phone": None,
    }
    assert (shown["tax_label"], shown["tax_rate"]) == (None, "10")
    assert amounts(shown) == (2398800, 239880, 2638680)
    assert shown["prepared_for"] == {"organization": "Harbor, Pine & Co", "contact": "Samantha Carter"}
    [row] = api.get(QUOTES).json()
    assert (row["tax_cents"], row["total_cents"]) == (239880, 2638680)

    elsewhere = make.organization("Kestrel Works")
    someone = make.contact("Jo Park", organization_id=elsewhere)
    moved = api.patch(f"/api/deals/{deal}", json={"organization_id": elsewhere, "main_contact_id": someone})
    assert moved.status_code == 200, moved.text
    assert read(api, draft)["prepared_for"] == {"organization": "Kestrel Works", "contact": "Jo Park"}


def test_a_sent_quote_keeps_the_companys_details_the_tax_and_prepared_for(api, deal, sent, make):
    everything_changes(api, deal)
    elsewhere = make.organization("Kestrel Works")
    api.patch(f"/api/deals/{deal}", json={"organization_id": elsewhere})

    assert read(api, sent) == sent
    assert sent["company"] == COMPANY
    assert (sent["tax_label"], sent["tax_rate"]) == ("Sales tax", "8.875")
    assert sent["prepared_for"] == {"organization": "Harbor & Pine", "contact": "Sam Carter"}
    [row] = api.get(QUOTES).json()
    assert (row["subtotal_cents"], row["tax_cents"], row["total_cents"]) == amounts(sent)
    assert row["organization"] == {"id": elsewhere, "name": "Kestrel Works"}


def test_an_accepted_or_declined_quote_keeps_them_too(api, deal, sent, license):
    other = done(api, add(api, deal, [line(license)]), "send")
    accepted, declined = done(api, sent, "accept")["quote"], done(api, other, "decline")
    everything_changes(api, deal)
    assert read(api, sent) == accepted
    assert read(api, other) == declined


def test_a_deal_with_no_main_contact_is_prepared_for_the_organization_alone(api, make, company, license):
    bare = make.deal("No contact", stage="proposal", organization_id=make.organization("Harbor & Pine"))
    quote = add(api, bare, [line(license)])
    assert quote["prepared_for"] == {"organization": "Harbor & Pine", "contact": None}
    assert done(api, quote, "send")["prepared_for"] == {"organization": "Harbor & Pine", "contact": None}


def test_deleting_the_organization_leaves_a_draft_with_nobody_and_a_sent_quote_as_it_was(api, deal, sent, license):
    """QT23: quotes don't hold the deal's organization."""
    draft = add(api, deal, [line(license)])
    assert api.delete(f"/api/organizations/{organization_of(deal)}").status_code == 204
    assert read(api, draft)["prepared_for"] == {"organization": None, "contact": "Sam Carter"}
    assert read(api, sent)["prepared_for"] == {"organization": "Harbor & Pine", "contact": "Sam Carter"}


# Copying (QT21)


def test_a_copy_is_a_new_draft_with_the_same_lines(api, deal, sent, later_as):
    on_another_day(api, TODAY + timedelta(days=10))
    reply = act(later_as(DANA), sent, "copy")
    assert reply.status_code == 201, reply.text
    copy = reply.json()

    assert (copy["number"], copy["status"], copy["id"] != sent["id"]) == ("QT-0002", "draft", True)
    assert (copy["quote_date"], copy["valid_until"]) == ("2026-11-10", "2026-12-10")
    assert (copy["sent_on"], copy["decided_on"]) == (None, None)
    assert (copy["created_by"], copy["updated_by"], copy["created_at"]) == (named(DANA), named(DANA), LATER_TEXT)
    without_ids = [{name: value for name, value in each.items() if name != "id"} for each in copy["lines"]]
    assert without_ids == [{name: value for name, value in each.items() if name != "id"} for each in sent["lines"]]
    assert not {each["id"] for each in copy["lines"]} & {each["id"] for each in sent["lines"]}
    assert amounts(copy) == amounts(sent)
    assert read(api, sent) == sent


def test_a_copy_keeps_a_line_whose_product_was_archived_and_follows_the_settings(api, deal, sent, license):
    api.patch(f"/api/products/{license}", json={"active": False})
    change_settings(tax_rate=10000, company_name="Plainsong Group")
    copy = done(api, sent, "copy")
    assert [each["name"] for each in copy["lines"]] == [each["name"] for each in sent["lines"]]
    assert (copy["tax_rate"], copy["company"]["name"]) == ("10", "Plainsong Group")
    assert amounts(copy) == (2398800, 239880, 2638680)


@pytest.mark.parametrize("status", ["draft", "sent", "accepted", "declined"])
def test_any_quote_can_be_copied_while_its_deal_is_open(api, deal, draft, status):
    for action in {"draft": (), "sent": ("send",), "accepted": ("send", "accept"), "declined": ("send", "decline")}[
        status
    ]:
        done(api, draft, action)
    if status == "accepted":
        assert refused(act(api, draft, "copy")) == CLOSED_TO_NEW_QUOTES
        api.post(f"/api/deals/{deal}/move", json={"stage": "negotiation"})
    assert done(api, draft, "copy")["number"] == "QT-0002"


def test_a_copy_that_is_refused_takes_no_number(api, deal, draft):
    api.post(f"/api/deals/{deal}/move", json={"stage": "lost"})
    assert refused(act(api, draft, "copy")) == CLOSED_TO_NEW_QUOTES
    api.post(f"/api/deals/{deal}/move", json={"stage": "proposal"})
    assert done(api, draft, "copy")["number"] == "QT-0002"
    assert how_many() == 2


# No deleting (QT22)


def test_there_is_no_way_to_delete_a_quote(api, draft):
    assert api.delete(f"{QUOTES}/{draft['id']}").status_code == 405
    assert read(api, draft) == draft
