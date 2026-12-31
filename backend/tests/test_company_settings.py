"""The company settings through GET and PATCH /api/settings (B1 to B14)."""

import json
import re
from datetime import datetime
from pathlib import Path

import pytest
from accountable import db
from accountable.company import schemas
from accountable.company.tables import company_settings
from accountable.users import TEAMMATES
from conftest import SUPABASE_PERSON, TODAY
from sqlalchemy import insert, select
from sqlalchemy.exc import IntegrityError

SETTINGS = "/api/settings"
# Read as UTF-8, as the frontend reads it, whatever this computer's own encoding is: the cases hold full-width digits.
CASES = json.loads((Path(__file__).resolve().parents[2] / "shared" / "settings-cases.json").read_text(encoding="utf-8"))
ALEX, DANA = TEAMMATES[0], TEAMMATES[1]
SAVED_AT = "2026-10-31T15:00:00Z"  # conftest's NOW, as replies write it

RATE_MESSAGES = {"range": "Enter a rate from 0 to 100%", "decimals": "Use at most three decimal places"}
TERMS_MESSAGE = "Enter a whole number of days from 0 to 365"
CLASH_MESSAGE = "Clashes with the quote prefix. Neither can start with the other, ignoring capitals"
PREFIX_MESSAGES = {
    "quote_prefix": {"blank": "Enter a prefix, such as QT-", "characters": "Use up to 10 letters, digits and hyphens"},
    "invoice_prefix": {
        "blank": "Enter a prefix, such as INV-",
        "characters": "Use up to 10 letters, digits and hyphens",
    },
}
COLOR_MESSAGES = {
    "color": "Enter a color such as #3B4CCA",
    "light": "Choose a darker color. This one would be hard to read on white",
}
DESIGN_MESSAGE = "Choose a design"
BALANCE_MESSAGES = {
    "unreadable": "Enter an amount in dollars and cents, such as 49.50",
    "limit": "Keep the opening balance between -$1 billion and $1 billion",
}
PAIR_MESSAGES = {
    ("opening_balance_cents", "blank"): "Enter the opening balance",
    ("opening_balance_on", "blank"): "Enter the date of the opening balance",
    ("opening_balance_on", "future"): "The balance date can't be in the future",
}

EVERY_FIELD = {
    "company_name": "Plainsong Systems",
    "address": "48 Orchard Row, Suite 210\nBrooklyn, NY 11201",
    "email": "accounts@plainsong.example",
    "phone": "(718) 555-0142",
    "tax_label": "VAT",
    "tax_rate": "7.25",
    "payment_terms_days": 14,
    "quote_prefix": "EST-",
    "invoice_prefix": "BILL-",
    "design": "minimal",
    "accent_color": "#3B4CCA",
    "opening_balance_cents": 4500000,
    "opening_balance_on": "2025-11-01",
}

# What JSON can send as the rate that isn't text, and what each gets.
NUMBERS_ACCEPTED = [(8.875, 8875), (8.5, 8500), (0, 0), (100, 100000), (100.0, 100000), (0.001, 1), (7.25, 7250)]
NUMBERS_REFUSED = [
    (150, "range"),
    (100.001, "range"),
    (-1, "range"),
    (-0.001, "range"),
    (1e300, "range"),
    (10**30, "range"),
    (True, "range"),
    (False, "range"),
    (None, "range"),
    ([8], "range"),
    ({"value": 8}, "range"),
    (8.8751, "decimals"),
    (1e-05, "decimals"),
]
JSON_NUMBER = re.compile(r"-?(0|[1-9][0-9]*)(\.[0-9]+)?")
RATES_JSON_CAN_SEND_AS_NUMBERS = [
    (typed.strip(), thousandths)
    for typed, thousandths, _shown in CASES["tax_rates"]["accepted"]
    if JSON_NUMBER.fullmatch(typed.strip())
]


def error_fields(reply) -> dict[str, str]:
    assert reply.status_code == 422, reply.text
    assert reply.json()["detail"] == "Check the form."
    return reply.json()["fields"]


def saved(reply) -> dict:
    assert reply.status_code == 200, reply.text
    return reply.json()


def stored() -> dict:
    with db.reading() as conn:
        return dict(conn.execute(select(company_settings)).one()._mapping)


@pytest.fixture
def named(api):
    """The settings once someone has saved a company name, which every later save needs."""
    saved(api.patch(SETTINGS, json={"company_name": "Plainsong Systems"}))
    return api


# Starting values and reading


def test_a_database_nobody_has_saved_has_the_defaults_and_no_one_recorded(api):
    settings = saved(api.get(SETTINGS))
    assert settings.pop("updated_at").endswith("Z")
    assert settings == {
        "company_name": None,
        "address": None,
        "email": None,
        "phone": None,
        "tax_label": "Sales tax",
        "tax_rate": "0",
        "payment_terms_days": 30,
        "quote_prefix": "QT-",
        "invoice_prefix": "INV-",
        "design": "classic",
        "accent_color": "#073B4C",
        "logo": None,
        "opening_balance_cents": None,
        "opening_balance_on": None,
        "updated_by": None,
    }


def test_a_save_keeps_every_field_and_says_who_saved_it_and_when(api):
    settings = saved(api.patch(SETTINGS, json=EVERY_FIELD))
    who = {"updated_at": SAVED_AT, "updated_by": {"id": ALEX.id, "name": ALEX.name}}
    assert settings == {**EVERY_FIELD, "logo": None, **who}
    assert saved(api.get(SETTINGS)) == settings


def test_every_teammate_sees_the_same_settings(api, sign_in_as):
    by_alex = saved(api.patch(SETTINGS, json=EVERY_FIELD))
    assert saved(sign_in_as(DANA.id).get(SETTINGS)) == by_alex


def test_the_shared_app_saves_them_for_whoever_signed_in(shared_api):
    settings = saved(shared_api.patch(SETTINGS, json=EVERY_FIELD))
    assert settings["updated_by"] == {"id": SUPABASE_PERSON["id"], "name": SUPABASE_PERSON["name"]}
    assert saved(shared_api.get(SETTINGS)) == settings


# The company name (B4, B5, B14)


def test_while_no_name_is_saved_a_save_without_one_is_refused(api):
    assert error_fields(api.patch(SETTINGS, json={"tax_rate": "5"})) == {"company_name": "Enter the company name"}
    assert stored()["tax_rate"] == 0


def test_once_a_name_is_saved_a_save_of_the_rate_alone_works(named):
    assert saved(named.patch(SETTINGS, json={"tax_rate": "5"}))["tax_rate"] == "5"
    assert stored()["company_name"] == "Plainsong Systems"


@pytest.mark.parametrize("name", ["", "   ", None, 7])
def test_the_name_cant_be_cleared(named, name):
    assert error_fields(named.patch(SETTINGS, json={"company_name": name})) == {
        "company_name": "Enter the company name"
    }
    assert stored()["company_name"] == "Plainsong Systems"


# The tax rate (B4, B7)


@pytest.mark.parametrize("typed, thousandths, shown", CASES["tax_rates"]["accepted"])
def test_each_accepted_rate_is_kept_exactly(named, typed, thousandths, shown):
    assert saved(named.patch(SETTINGS, json={"tax_rate": typed}))["tax_rate"] == shown
    assert stored()["tax_rate"] == thousandths
    assert saved(named.get(SETTINGS))["tax_rate"] == shown


@pytest.mark.parametrize("typed, thousandths", RATES_JSON_CAN_SEND_AS_NUMBERS)
def test_each_accepted_rate_sent_as_a_number_is_kept_the_same(named, typed, thousandths):
    saved(named.patch(SETTINGS, json={"tax_rate": json.loads(typed)}))
    assert stored()["tax_rate"] == thousandths


@pytest.mark.parametrize("typed, message", CASES["tax_rates"]["refused"])
def test_each_refused_rate_gets_its_message(named, typed, message):
    assert error_fields(named.patch(SETTINGS, json={"tax_rate": typed})) == {"tax_rate": RATE_MESSAGES[message]}
    assert stored()["tax_rate"] == 0


@pytest.mark.parametrize("number, message", NUMBERS_REFUSED, ids=str)
def test_each_refused_rate_sent_as_something_other_than_text_gets_its_message(named, number, message):
    assert error_fields(named.patch(SETTINGS, json={"tax_rate": number})) == {"tax_rate": RATE_MESSAGES[message]}


@pytest.mark.parametrize("word", ["NaN", "Infinity", "-Infinity"])
def test_the_words_python_reads_as_numbers_are_refused(named, word):
    """Python's JSON reader takes these as numbers, though JSON has no such thing."""
    body = f'{{"tax_rate": {word}}}'
    reply = named.patch(SETTINGS, content=body, headers={"content-type": "application/json"})
    assert error_fields(reply) == {"tax_rate": RATE_MESSAGES["range"]}


def send_raw(client, body: str):
    """Sends the body's JSON text as it is. A Python float would lose these numbers' digits before the request went."""
    return client.patch(SETTINGS, content=body, headers={"content-type": "application/json"})


@pytest.mark.parametrize(
    "number, message",
    [
        ("8.8750000000000001", "decimals"),
        ("8.875" + "0" * 30 + "1", "decimals"),
        ("1e-999999999", "decimals"),
        ("100.000000000000001", "range"),
        ("1e999999999", "range"),
        ("-0.0", "range"),
    ],
)
def test_a_number_is_checked_from_every_digit_sent(named, number, message):
    assert error_fields(send_raw(named, f'{{"tax_rate": {number}}}')) == {"tax_rate": RATE_MESSAGES[message]}
    assert stored()["tax_rate"] == 0


@pytest.mark.parametrize(
    "number, thousandths",
    [("8.8750", 8875), ("8.875e0", 8875), ("1E2", 100000), ("100.0", 100000), ("0.0", 0), ("0e999999999", 0)],
)
def test_a_number_written_any_way_json_allows_is_read_exactly(named, number, thousandths):
    saved(named.patch(SETTINGS, json={"tax_rate": "5"}))
    saved(send_raw(named, f'{{"tax_rate": {number}}}'))
    assert stored()["tax_rate"] == thousandths


@pytest.mark.parametrize("number, thousandths", NUMBERS_ACCEPTED, ids=str)
def test_each_rate_sent_as_a_number_is_read_from_its_digits(named, number, thousandths):
    saved(named.patch(SETTINGS, json={"tax_rate": number}))
    assert stored()["tax_rate"] == thousandths


def test_a_rate_with_more_than_three_places_is_refused_not_rounded(named):
    saved(named.patch(SETTINGS, json={"tax_rate": "8.875"}))
    assert error_fields(named.patch(SETTINGS, json={"tax_rate": "8.8749"})) == {"tax_rate": RATE_MESSAGES["decimals"]}
    assert stored()["tax_rate"] == 8875


@pytest.mark.parametrize("thousandths, text", [(8875, "8.875"), (8500, "8.5"), (0, "0"), (100000, "100"), (1, "0.001")])
def test_a_rate_is_written_out_with_no_trailing_zeros(thousandths, text):
    assert schemas.rate_text(thousandths) == text


# Payment terms


@pytest.mark.parametrize("days", [0, 365])
def test_payment_terms_at_either_limit_are_saved(named, days):
    assert saved(named.patch(SETTINGS, json={"payment_terms_days": days}))["payment_terms_days"] == days


@pytest.mark.parametrize("days", [-1, 366, 400, 30.5, 30.0, "30", True, None])
def test_payment_terms_past_the_limits_or_not_whole_days_are_refused(named, days):
    assert error_fields(named.patch(SETTINGS, json={"payment_terms_days": days})) == {
        "payment_terms_days": TERMS_MESSAGE
    }
    assert stored()["payment_terms_days"] == 30


# Prefixes (B4, B6)


@pytest.mark.parametrize("field", ["quote_prefix", "invoice_prefix"])
@pytest.mark.parametrize("typed, kept", CASES["prefixes"]["accepted"])
def test_each_accepted_prefix_is_kept_as_typed(named, field, typed, kept):
    other = {"quote_prefix": "invoice_prefix", "invoice_prefix": "quote_prefix"}[field]
    sent = {field: typed, other: "9"}  # A prefix that clashes with none of the cases.
    assert saved(named.patch(SETTINGS, json=sent))[field] == kept
    assert stored()[field] == kept


@pytest.mark.parametrize("field", ["quote_prefix", "invoice_prefix"])
@pytest.mark.parametrize("typed, message", CASES["prefixes"]["refused"])
def test_each_refused_prefix_gets_its_message(named, field, typed, message):
    assert error_fields(named.patch(SETTINGS, json={field: typed})) == {field: PREFIX_MESSAGES[field][message]}


@pytest.mark.parametrize("field", ["quote_prefix", "invoice_prefix"])
def test_a_prefix_sent_as_null_is_blank(named, field):
    assert error_fields(named.patch(SETTINGS, json={field: None})) == {field: PREFIX_MESSAGES[field]["blank"]}


@pytest.mark.parametrize("quote, invoice, clash", CASES["clashes"])
def test_prefixes_that_could_share_a_number_are_refused_either_way_round(named, quote, invoice, clash):
    for sent in (
        {"quote_prefix": quote, "invoice_prefix": invoice},
        {"quote_prefix": invoice, "invoice_prefix": quote},
    ):
        reply = named.patch(SETTINGS, json=sent)
        if clash:
            assert error_fields(reply) == {"invoice_prefix": CLASH_MESSAGE}, sent
        else:
            assert saved(reply)["quote_prefix"] == sent["quote_prefix"], sent


def test_a_prefix_sent_alone_is_checked_against_the_saved_one(named):
    assert error_fields(named.patch(SETTINGS, json={"quote_prefix": "inv-"})) == {"invoice_prefix": CLASH_MESSAGE}
    assert error_fields(named.patch(SETTINGS, json={"invoice_prefix": "Q"})) == {"invoice_prefix": CLASH_MESSAGE}
    assert (stored()["quote_prefix"], stored()["invoice_prefix"]) == ("QT-", "INV-")


def test_a_missing_name_and_a_clash_are_both_reported(api):
    assert error_fields(api.patch(SETTINGS, json={"invoice_prefix": "qt-"})) == {
        "company_name": "Enter the company name",
        "invoice_prefix": CLASH_MESSAGE,
    }


# The optional fields (B4)


def test_spaces_at_the_ends_are_dropped_and_the_address_keeps_its_lines(named):
    settings = saved(
        named.patch(
            SETTINGS,
            json={
                "company_name": "  Plainsong Systems ",
                "address": "\n 48 Orchard Row\nSuite 210\n\nBrooklyn \n",
                "phone": " (718) 555-0142 ",
                "tax_label": " VAT ",
            },
        )
    )
    assert settings["company_name"] == "Plainsong Systems"
    assert settings["address"] == "48 Orchard Row\nSuite 210\n\nBrooklyn"
    assert (settings["phone"], settings["tax_label"]) == ("(718) 555-0142", "VAT")


@pytest.mark.parametrize("blank", ["", "   ", None])
def test_an_optional_field_left_blank_is_saved_blank(named, blank):
    saved(
        named.patch(
            SETTINGS, json={"address": "48 Orchard Row", "email": "a@b.example", "phone": "1", "tax_label": "VAT"}
        )
    )
    sent = {"address": blank, "email": blank, "phone": blank, "tax_label": blank}
    assert {name: saved(named.patch(SETTINGS, json=sent))[name] for name in sent} == dict.fromkeys(sent)
    assert {name: stored()[name] for name in sent} == dict.fromkeys(sent)


@pytest.mark.parametrize("email", ["accounts", "accounts@plainsong", "two words@plainsong.example"])
def test_an_email_that_doesnt_look_like_one_is_refused(named, email):
    assert error_fields(named.patch(SETTINGS, json={"email": email})) == {"email": "Enter a valid email address"}


def test_every_bad_field_gets_its_own_message(named):
    assert error_fields(
        named.patch(
            SETTINGS, json={"email": "accounts", "tax_rate": "150", "payment_terms_days": 400, "quote_prefix": "QT_"}
        )
    ) == {
        "email": "Enter a valid email address",
        "tax_rate": RATE_MESSAGES["range"],
        "payment_terms_days": TERMS_MESSAGE,
        "quote_prefix": PREFIX_MESSAGES["quote_prefix"]["characters"],
    }


# Who last changed them (B8, B9, U7, U10)


def test_a_save_that_changes_nothing_leaves_who_and_when_alone(api, sign_in_as, local_app):
    saved(api.patch(SETTINGS, json=EVERY_FIELD))
    local_app.dependency_overrides[db.utc_now] = lambda: datetime(2026, 11, 2, 9, 30)

    unchanged = saved(sign_in_as(DANA.id).patch(SETTINGS, json={**EVERY_FIELD, "tax_rate": "7.250"}))

    assert unchanged["updated_by"]["name"] == ALEX.name
    assert unchanged["updated_at"] == SAVED_AT


def test_a_save_that_changes_one_field_records_who_made_it(named, sign_in_as):
    settings = saved(sign_in_as(DANA.id).patch(SETTINGS, json={"phone": "(718) 555-0199"}))
    assert settings["updated_by"] == {"id": DANA.id, "name": DANA.name}


def test_who_saved_comes_from_the_token_never_the_body(api):
    sent = {**EVERY_FIELD, "updated_by": DANA.id, "updated_at": "2020-01-01T00:00:00Z", "id": 2}
    settings = saved(api.patch(SETTINGS, json=sent))
    assert settings["updated_by"]["id"] == ALEX.id
    assert settings["updated_at"] == SAVED_AT
    assert stored()["id"] == 1


# The one row


@pytest.mark.parametrize("values", [{"id": 2}, {}], ids=["with an id", "without"])
def test_a_second_row_cant_be_added(database, values):
    with pytest.raises(IntegrityError), db.writing() as conn:
        conn.execute(insert(company_settings).values(company_name="Another", **values))
    with db.reading() as conn:
        assert len(conn.execute(select(company_settings)).all()) == 1


# How invoices look: the design and the accent color (B18, B19)


@pytest.mark.parametrize("design", ["classic", "modern", "minimal"])
def test_each_design_is_saved(named, design):
    assert saved(named.patch(SETTINGS, json={"design": design}))["design"] == design
    assert stored()["design"] == design


@pytest.mark.parametrize("design", ["", "Classic", "fancy", " modern", None, 3, ["modern"]])
def test_a_design_that_isnt_one_of_the_three_is_refused(named, design):
    assert error_fields(named.patch(SETTINGS, json={"design": design})) == {"design": DESIGN_MESSAGE}
    assert stored()["design"] == "classic"


@pytest.mark.parametrize("typed, kept", CASES["accent_colors"]["accepted"])
def test_each_accepted_accent_color_is_saved_in_capitals(named, typed, kept):
    assert saved(named.patch(SETTINGS, json={"accent_color": typed}))["accent_color"] == kept
    assert stored()["accent_color"] == kept


@pytest.mark.parametrize("typed, kind", CASES["accent_colors"]["refused"])
def test_each_refused_accent_color_gets_its_message(named, typed, kind):
    assert error_fields(named.patch(SETTINGS, json={"accent_color": typed})) == {"accent_color": COLOR_MESSAGES[kind]}
    assert stored()["accent_color"] == "#073B4C"


@pytest.mark.parametrize("sent", [None, 7, True, ["#073B4C"]], ids=str)
def test_an_accent_color_that_isnt_text_is_refused(named, sent):
    assert error_fields(named.patch(SETTINGS, json={"accent_color": sent})) == {"accent_color": COLOR_MESSAGES["color"]}


@pytest.mark.parametrize("color, contrast", CASES["accent_colors"]["contrasts"])
def test_the_contrast_against_white_is_worked_out_as_wcag_does(color, contrast):
    assert f"{schemas.contrast_on_white(color):.2f}" == contrast


# The opening balance and its date (B4, B22)


@pytest.fixture
def balanced(named):
    """The settings with an opening balance already saved, so either half can be sent alone."""
    saved(named.patch(SETTINGS, json={"opening_balance_cents": 4500000, "opening_balance_on": "2025-11-01"}))
    return named


def opening_balance(settings: dict) -> tuple:
    return settings["opening_balance_cents"], settings["opening_balance_on"]


@pytest.mark.parametrize("_typed, cents", CASES["opening_balances"]["accepted"])
def test_each_accepted_opening_balance_is_kept_to_the_cent(balanced, _typed, cents):
    assert opening_balance(saved(balanced.patch(SETTINGS, json={"opening_balance_cents": cents}))) == (
        cents,
        "2025-11-01",
    )
    assert stored()["opening_balance_cents"] == cents


@pytest.mark.parametrize("_typed, kind, sent", CASES["opening_balances"]["refused"])
def test_each_refused_opening_balance_gets_its_message(balanced, _typed, kind, sent):
    assert error_fields(balanced.patch(SETTINGS, json={"opening_balance_cents": sent})) == {
        "opening_balance_cents": BALANCE_MESSAGES[kind]
    }
    assert stored()["opening_balance_cents"] == 4500000


@pytest.mark.parametrize("sent", [4500000.0, "4500000", True, [4500000], ""], ids=repr)
def test_an_opening_balance_that_isnt_whole_cents_is_refused_not_rounded(balanced, sent):
    assert error_fields(balanced.patch(SETTINGS, json={"opening_balance_cents": sent})) == {
        "opening_balance_cents": BALANCE_MESSAGES["unreadable"]
    }


@pytest.mark.parametrize("sent", ["2025-02-29", "yesterday", "", 7, True], ids=repr)
def test_a_balance_date_that_isnt_a_date_is_refused(balanced, sent):
    assert error_fields(balanced.patch(SETTINGS, json={"opening_balance_on": sent})) == {
        "opening_balance_on": PAIR_MESSAGES["opening_balance_on", "blank"]
    }


@pytest.mark.parametrize("cents, day, problems", CASES["opening_balance_pairs"]["cases"])
def test_the_opening_balance_and_its_date_go_together(named, cents, day, problems):
    assert CASES["opening_balance_pairs"]["today"] == TODAY.isoformat()
    reply = named.patch(SETTINGS, json={"opening_balance_cents": cents, "opening_balance_on": day})
    if problems:
        assert error_fields(reply) == {field: PAIR_MESSAGES[field, kind] for field, kind in problems.items()}
        assert opening_balance(saved(named.get(SETTINGS))) == (None, None)
    else:
        assert opening_balance(saved(reply)) == (cents, day)
        assert opening_balance(saved(named.get(SETTINGS))) == (cents, day)


def test_half_of_the_opening_balance_sent_alone_is_checked_against_the_saved_half(named):
    no_balance = {"opening_balance_cents": PAIR_MESSAGES["opening_balance_cents", "blank"]}
    no_date = {"opening_balance_on": PAIR_MESSAGES["opening_balance_on", "blank"]}
    assert error_fields(named.patch(SETTINGS, json={"opening_balance_cents": 0})) == no_date
    assert error_fields(named.patch(SETTINGS, json={"opening_balance_on": "2026-01-01"})) == no_balance

    saved(named.patch(SETTINGS, json={"opening_balance_cents": 0, "opening_balance_on": "2026-01-01"}))

    balance_alone = saved(named.patch(SETTINGS, json={"opening_balance_cents": -5}))
    assert opening_balance(balance_alone) == (-5, "2026-01-01")
    date_alone = saved(named.patch(SETTINGS, json={"opening_balance_on": "2026-02-01"}))
    assert opening_balance(date_alone) == (-5, "2026-02-01")
    assert error_fields(named.patch(SETTINGS, json={"opening_balance_cents": None})) == no_balance
    assert error_fields(named.patch(SETTINGS, json={"opening_balance_on": None})) == no_date


def test_clearing_both_takes_the_opening_balance_away_and_zero_does_not(balanced):
    zero = saved(balanced.patch(SETTINGS, json={"opening_balance_cents": 0}))
    assert opening_balance(zero) == (0, "2025-11-01")
    cleared = saved(balanced.patch(SETTINGS, json={"opening_balance_cents": None, "opening_balance_on": None}))
    assert opening_balance(cleared) == (None, None)
    assert (stored()["opening_balance_cents"], stored()["opening_balance_on"]) == (None, None)


def test_the_opening_balance_records_who_changed_it_and_only_when_it_changes(balanced, sign_in_as):
    dana = sign_in_as(DANA.id)
    same = saved(dana.patch(SETTINGS, json={"opening_balance_cents": 4500000, "opening_balance_on": "2025-11-01"}))
    assert same["updated_by"]["name"] == ALEX.name
    changed = saved(dana.patch(SETTINGS, json={"opening_balance_cents": 4500001}))
    assert changed["updated_by"]["name"] == DANA.name
