"""An invoice made from an accepted quote, through the API (Q38, V32 to V37)."""

from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest

FROM_QUOTE = "/api/invoices/from-quote"

Reply = dict[str, Any]


def quote_line(billing, product: str, quantity: int, cents: int, **more: Any) -> Reply:
    return {"product_id": billing.products[product], "quantity": quantity, "unit_price_cents": cents, **more}


def act(api, quote: Reply, action: str) -> Reply:
    reply = api.post(f"/api/quotes/{quote['id']}/{action}", json={})
    assert reply.status_code == 200, reply.text
    return reply.json()


def draft_quote(billing, deal: int, *lines: Reply) -> Reply:
    """A draft quote on the deal with these lines, or one Pro license if none are given."""
    lines = lines or (quote_line(billing, "Pro license", 1, 4950),)
    reply = billing.api.post("/api/quotes", json={"deal_id": deal, "lines": list(lines)})
    assert reply.status_code == 201, reply.text
    return reply.json()


def accepted_quote(billing, deal: int, *lines: Reply) -> Reply:
    """Sent and accepted, which moves its deal to Won."""
    quote = draft_quote(billing, deal, *lines)
    act(billing.api, quote, "send")
    return act(billing.api, quote, "accept")["quote"]


def make_invoice(api, quote_id: int):
    return api.post(FROM_QUOTE, json={"quote_id": quote_id})


def invoice_from(api, quote: Reply) -> Reply:
    reply = make_invoice(api, quote["id"])
    assert reply.status_code == 201, reply.text
    return reply.json()


def path(invoice: Reply, *rest: str) -> str:
    return "/".join([f"/api/invoices/{invoice['id']}", *rest])


def refusal(reply) -> tuple[int, str]:
    return reply.status_code, reply.json()["detail"]


def copied(lines: list[Reply]) -> list[tuple]:
    """What an invoice takes from each of its quote's lines."""
    fields = ("product_id", "name", "description", "quantity", "unit_price_cents", "amount_cents")
    return [tuple(line[field] for field in fields) for line in lines]


def test_the_draft_has_the_quotes_lines_whatever_has_happened_to_their_products(billing, open_deal):
    quote = accepted_quote(
        billing,
        open_deal,
        quote_line(billing, "Training day", 2, 120000, description="Agreed rate"),
        quote_line(billing, "Pro license", 10, 4500),
        quote_line(billing, "Annual support plan", 1, 360000),
    )
    products = billing.products
    billing.api.patch(f"/api/products/{products['Training day']}", json={"unit_price_cents": 999999})
    billing.api.patch(f"/api/products/{products['Pro license']}", json={"name": "Pro seat"})
    billing.api.patch(f"/api/products/{products['Annual support plan']}", json={"active": False})

    invoice = invoice_from(billing.api, quote)

    assert (invoice["status"], invoice["number"]) == ("draft", None)
    assert invoice["deal"]["id"] == open_deal
    assert copied(invoice["lines"]) == copied(quote["lines"])
    assert invoice["subtotal_cents"] == quote["subtotal_cents"]


def test_bill_to_is_the_quotes_prepared_for_as_fixed_when_it_was_sent(billing, open_deal, make):
    quote = accepted_quote(billing, open_deal)
    other = make.organization("Lantern Hotels")
    someone = make.contact("Elena Petrova", organization_id=other)
    billing.api.patch(f"/api/deals/{open_deal}", json={"organization_id": other, "main_contact_id": someone})

    invoice = invoice_from(billing.api, quote)

    assert invoice["bill_to"] == "Harbor & Pine\nAttn: Sam Carter\nsam@harbor.example"
    # Issued to the deal's organization at that moment (V11), whoever the Bill to names.
    assert invoice["organization"] == {"id": other, "name": "Lantern Hotels"}


def test_bill_to_leaves_out_what_the_quote_has_blank(billing, make):
    contact = make.contact("Noah Kim")
    deal = make.deal("Rebrand", stage="proposal", organization_id=billing.organization, main_contact_id=contact)
    quote = accepted_quote(billing, deal)
    assert invoice_from(billing.api, quote)["bill_to"] == "Harbor & Pine\nAttn: Noah Kim"


def voided(billing, invoice: Reply) -> None:
    billing.api.post(path(invoice, "issue"), json={})
    assert billing.api.post(path(invoice, "void"), json={}).status_code == 200


@pytest.mark.parametrize(
    "then",
    [
        pytest.param(lambda billing, invoice: None, id="a draft"),
        pytest.param(lambda billing, invoice: billing.api.post(path(invoice, "issue"), json={}), id="issued"),
        pytest.param(voided, id="void"),
    ],
)
def test_a_quote_makes_one_invoice_whatever_becomes_of_it(billing, open_deal, then):
    quote = accepted_quote(billing, open_deal)
    then(billing, invoice_from(billing.api, quote))

    assert refusal(make_invoice(billing.api, quote["id"])) == (409, "QT-0001 already has an invoice.")
    assert len(billing.api.get("/api/invoices").json()) == 1


def test_two_presses_at_once_give_one_invoice(billing, open_deal):
    quote = accepted_quote(billing, open_deal)

    with ThreadPoolExecutor(max_workers=2) as pool:
        replies = list(pool.map(lambda _press: make_invoice(billing.api, quote["id"]), range(2)))

    assert sorted(reply.status_code for reply in replies) == [201, 409]
    assert len(billing.api.get("/api/invoices").json()) == 1


def test_deleting_the_draft_lets_the_quote_make_another(billing, open_deal):
    quote = accepted_quote(billing, open_deal)
    assert billing.api.delete(path(invoice_from(billing.api, quote))).status_code == 204

    assert invoice_from(billing.api, quote)["quote"]["number"] == "QT-0001"


@pytest.mark.parametrize("actions", [[], ["send"], ["send", "decline"]], ids=["draft", "sent", "declined"])
def test_only_an_accepted_quote_makes_an_invoice(billing, open_deal, actions):
    quote = draft_quote(billing, open_deal)
    for action in actions:
        act(billing.api, quote, action)
    billing.api.patch(f"/api/deals/{open_deal}", json={"stage": "won"})

    words = "QT-0001 hasn't been accepted, so it can't be invoiced."
    assert refusal(make_invoice(billing.api, quote["id"])) == (409, words)
    assert billing.api.get("/api/invoices").json() == []


@pytest.mark.parametrize("body", [{}, {"quote_id": 999}, {"quote_id": "one"}])
def test_a_quote_that_isnt_there_is_asked_for(billing, body):
    reply = billing.api.post(FROM_QUOTE, json=body)
    assert (reply.status_code, reply.json()["fields"]) == (422, {"quote_id": "Choose a quote"})


def test_a_deal_moved_out_of_won_cant_be_invoiced(billing, open_deal):
    quote = accepted_quote(billing, open_deal)
    billing.api.patch(f"/api/deals/{open_deal}", json={"stage": "negotiation"})

    words = "This deal isn't won, so QT-0001 can't be invoiced."
    assert refusal(make_invoice(billing.api, quote["id"])) == (409, words)
    assert billing.api.get("/api/invoices").json() == []


def test_an_invoice_already_made_is_still_there_once_its_deal_leaves_won(billing, open_deal):
    quote = accepted_quote(billing, open_deal)
    invoice = invoice_from(billing.api, quote)
    billing.api.patch(f"/api/deals/{open_deal}", json={"stage": "negotiation"})

    [row] = billing.api.get(f"/api/invoices?quote_id={quote['id']}").json()
    assert row["id"] == invoice["id"]
    assert refusal(make_invoice(billing.api, quote["id"])) == (409, "QT-0001 already has an invoice.")


def refused_fields(billing, invoice: Reply) -> list[dict[str, str]]:
    """What Save draft, and then Issue invoice, say is wrong with the draft as it is."""
    replies = [billing.api.patch(path(invoice), json={}), billing.api.post(path(invoice, "issue"), json={})]
    assert [reply.status_code for reply in replies] == [422, 422]
    return [reply.json()["fields"] for reply in replies]


@pytest.mark.parametrize(
    ("organization", "message"),
    [
        ("Acme 😀", 'Invoices can\'t show "😀". Take it out to save'),
        ("x" * 501, "Keep the Bill to to 6 lines and 500 characters"),
    ],
    ids=["an emoji", "too long"],
)
def test_a_bill_to_an_invoice_cant_take_is_copied_and_refused_until_fixed(billing, make, organization, message):
    deal = make.deal("Rebrand", stage="proposal", organization_id=make.organization(organization))
    invoice = invoice_from(billing.api, accepted_quote(billing, deal))

    assert invoice["bill_to"] == organization
    assert refused_fields(billing, invoice) == [{"bill_to": message}] * 2
    assert billing.api.patch(path(invoice), json={"bill_to": "Acme"}).status_code == 200


def test_a_description_an_invoice_cant_take_is_copied_and_refused_until_fixed(billing, open_deal):
    line = quote_line(billing, "Pro license", 1, 4950, description="Setup 😀")
    invoice = invoice_from(billing.api, accepted_quote(billing, open_deal, line))
    [copy] = invoice["lines"]

    assert copy["description"] == "Setup 😀"
    for fields in refused_fields(billing, invoice):
        assert list(fields) == ["lines.0.description"]
    mended = {"id": copy["id"], "description": "Setup"}
    assert billing.api.patch(path(invoice), json={"lines": [mended]}).status_code == 200


def test_the_quote_is_left_as_it_was(billing, open_deal, sign_in_as):
    quote = accepted_quote(billing, open_deal)
    before = billing.api.get(f"/api/quotes/{quote['id']}").json()

    invoice = invoice_from(sign_in_as("teammate-dana-whitfield"), quote)

    assert invoice["created_by"]["name"] == "Dana Whitfield"
    assert billing.api.get(f"/api/quotes/{quote['id']}").json() == before


def test_the_tax_follows_the_settings_and_the_link_keeps_the_quotes_rate(billing, open_deal):
    quote = accepted_quote(billing, open_deal)
    billing.api.patch("/api/settings", json={"tax_rate": "9"})
    link = {"id": quote["id"], "number": "QT-0001", "tax_rate": "8.875"}

    draft = invoice_from(billing.api, quote)
    saved = billing.api.patch(path(draft), json={"bill_to": "Accounts"}).json()
    issued = billing.api.post(path(draft, "issue"), json={}).json()

    assert [invoice["tax_rate"] for invoice in (draft, saved, issued)] == ["9"] * 3
    assert [invoice["quote"] for invoice in (draft, saved, issued)] == [link] * 3


def test_the_list_gives_a_quotes_one_invoice_or_none(billing, open_deal):
    quote = accepted_quote(billing, open_deal)
    by_hand = billing.draft(open_deal)
    assert billing.api.get(f"/api/invoices?quote_id={quote['id']}").json() == []

    invoice = invoice_from(billing.api, quote)

    assert [row["id"] for row in billing.api.get(f"/api/invoices?quote_id={quote['id']}").json()] == [invoice["id"]]
    assert by_hand["quote"] is None
