"""What quotes and invoices do today with their sums and their numbers, written down before the
two are refactored. Each test asks the API alone, so it holds whatever the code behind it becomes.

Where the two differ, both answers are here on purpose. A refactor that makes them share code
has to keep the difference, or change it knowingly. Their PDFs are in test_pdfs_characterized.py.
"""

from typing import Any

import pytest
from characterization import INVOICES, QUOTES, Desk, ok, refusal

MOST = 100_000_000_000_000
"""$1 trillion in cents, the most a subtotal can be."""


@pytest.fixture
def desk(api, make) -> Desk:
    return Desk(api, make)


def sums(document: dict) -> tuple[int, int, int]:
    return document["subtotal_cents"], document["tax_cents"], document["total_cents"]


def amounts(document: dict) -> list[int]:
    return [line["amount_cents"] for line in document["lines"]]


# The sums: rate, lines as quantity and unit price, then each line's amount, and the subtotal, tax and total.
SUMS: dict[str, tuple[str, list[tuple[int, int]], list[int], tuple[int, int, int]]] = {
    "three lines, with half a cent of tax rounding up": (
        "8.875",
        [(40, 48000), (1, 360000), (24, 4950)],
        [1920000, 360000, 118800],
        (2398800, 212894, 2611694),
    ),
    "tax rounding down": ("8.875", [(3, 4950)], [14850], (14850, 1318, 16168)),
    "half a cent of tax, which rounds up and not to the even cent": ("5", [(1, 50)], [50], (50, 3, 53)),
    "tax once on the subtotal, where line by line it would be 2": ("5", [(1, 10), (1, 10)], [10, 10], (20, 1, 21)),
    "no tax": ("0", [(2, 1999)], [3998], (3998, 0, 3998)),
    "a rate of 100%": ("100", [(3, 4950)], [14850], (14850, 14850, 29700)),
    "the smallest rate": ("0.001", [(1, 50000)], [50000], (50000, 1, 50001)),
    "a line at no charge beside one that isn't": ("8.875", [(5, 0), (1, 100)], [0, 100], (100, 9, 109)),
    "the largest quantity": ("8.875", [(1_000_000, 100)], [100000000], (100000000, 8875000, 108875000)),
    "the largest subtotal": ("100", [(1, MOST)], [MOST], (MOST, MOST, 2 * MOST)),
}


@pytest.fixture(params=SUMS.values(), ids=list(SUMS))
def case(request) -> Any:
    return request.param


def test_a_quotes_amounts_as_a_draft_once_sent_and_in_the_list(desk, case):
    rate, lines, each, added_up = case
    desk.settings(tax_rate=rate)

    draft = desk.quote(*lines)
    assert (amounts(draft), sums(draft), draft["tax_rate"]) == (each, added_up, rate)
    assert sums(desk.listed(QUOTES, draft)) == added_up

    sent = desk.send(draft)
    assert (amounts(sent), sums(sent), sent["tax_rate"]) == (each, added_up, rate)
    assert sums(desk.listed(QUOTES, sent)) == added_up


def test_an_invoices_amounts_as_typed_as_a_draft_once_issued_and_in_the_list(desk, case):
    rate, lines, each, added_up = case
    desk.settings(tax_rate=rate)
    total = added_up[2]

    typed = {"bill_to": "Harbor & Pine", "lines": desk.priced(lines)}
    assert sums(ok(desk.api.post(f"{INVOICES}/preview", json=typed))) == added_up

    draft = desk.invoice(*lines)
    assert (amounts(draft), sums(draft), draft["tax_rate"]) == (each, added_up, rate)
    assert (draft["paid_cents"], draft["balance_cents"]) == (0, None)
    assert desk.listed(INVOICES, draft)["total_cents"] == total

    issued = desk.issue(draft)
    assert (amounts(issued), sums(issued), issued["tax_rate"]) == (each, added_up, rate)
    assert (issued["paid_cents"], issued["balance_cents"]) == (0, total)
    assert desk.listed(INVOICES, issued)["total_cents"] == total


def test_sums_in_a_request_are_ignored_by_both(desk):
    wrong = [{**line, "amount_cents": 1} for line in desk.priced([(3, 4950)])]
    for address, body in (
        (QUOTES, {"deal_id": desk.open_deal}),
        (INVOICES, {"deal_id": desk.won_deal, "bill_to": "Harbor & Pine"}),
    ):
        sent = {**body, "lines": wrong, "subtotal_cents": 2, "tax_cents": 3, "total_cents": 4}
        saved = ok(desk.api.post(address, json=sent), 201)
        assert (amounts(saved), sums(saved)) == ([14850], (14850, 1318, 16168)), address


def test_a_change_to_the_lines_adds_both_up_again(desk):
    quote, invoice = desk.quote((3, 4950)), desk.invoice((3, 4950))
    for address, draft in ((QUOTES, quote), (INVOICES, invoice)):
        changed = ok(desk.api.patch(f"{address}/{draft['id']}", json={"lines": desk.priced([(2, 1000), (1, 50)])}))
        assert (amounts(changed), sums(changed)) == ([2000, 50], (2050, 182, 2232)), address
        assert desk.listed(address, draft)["total_cents"] == 2232, address


@pytest.mark.parametrize("address", [QUOTES, INVOICES])
def test_a_new_tax_rate_reaches_a_draft_and_never_a_sent_quote_or_an_issued_invoice(desk, address):
    add, finish = (desk.quote, desk.send) if address == QUOTES else (desk.invoice, desk.issue)
    draft, kept = add((3, 4950)), finish(add((3, 4950)))

    desk.settings(tax_rate="20", tax_label="VAT")

    draft, kept = desk.read(address, draft), desk.read(address, kept)
    assert (draft["tax_label"], draft["tax_rate"], sums(draft)) == ("VAT", "20", (14850, 2970, 17820))
    assert (kept["tax_label"], kept["tax_rate"], sums(kept)) == ("Sales tax", "8.875", (14850, 1318, 16168))
    assert desk.listed(address, draft)["total_cents"] == 17820
    assert desk.listed(address, kept)["total_cents"] == 16168


def test_both_stop_at_a_subtotal_of_a_trillion_dollars(desk):
    too_much = desk.priced([(1, MOST), (1, 1)])
    refused = (422, {"lines": "Keep the subtotal to $1 trillion or less"})
    assert refusal(desk.try_quote(too_much)) == refused
    assert refusal(desk.try_invoice(too_much)) == refused


def test_a_quote_can_come_to_nothing_and_an_invoice_cant(desk):
    free = desk.quote((5, 0))
    assert (amounts(free), sums(free), sums(desk.send(free))) == ([0], (0, 0, 0), (0, 0, 0))
    assert sums(desk.quote()) == (0, 0, 0)

    assert refusal(desk.try_invoice(desk.priced([(5, 0)]))) == (422, {"lines": "An invoice needs a total above $0.00"})
    assert refusal(desk.try_invoice([])) == (422, {"lines": "Add at least one line"})


def test_accepting_a_quote_gives_its_deal_the_subtotal_in_whole_dollars_with_no_tax(desk):
    sent = desk.send(desk.quote((1, 12350)))
    assert desk.act(f"{QUOTES}/{sent['id']}/accept")["changes"]["deal_value"] == 124


def test_payments_leave_an_invoices_sums_alone_and_bring_its_balance_to_nothing(desk):
    issued = desk.issue(desk.invoice((3, 4950)))
    part = desk.pay(issued, 6000)
    assert (sums(part), part["paid_cents"], part["balance_cents"]) == ((14850, 1318, 16168), 6000, 10168)
    paid = desk.pay(issued, 10168)
    assert (sums(paid), paid["paid_cents"], paid["balance_cents"]) == ((14850, 1318, 16168), 16168, 0)


def test_a_void_invoice_keeps_its_sums_and_has_no_balance(desk):
    void = desk.act(f"{INVOICES}/{desk.issue(desk.invoice((3, 4950)))['id']}/void")
    assert (void["number"], sums(void), void["balance_cents"]) == ("INV-0001", (14850, 1318, 16168), None)


# The numbers


def test_a_quote_has_its_number_from_its_first_save_and_keeps_it(desk):
    draft = desk.quote((1, 100))
    assert draft["number"] == "QT-0001"
    assert desk.send(draft)["number"] == "QT-0001"
    assert desk.act(f"{QUOTES}/{draft['id']}/accept")["quote"]["number"] == "QT-0001"
    assert desk.listed(QUOTES, draft)["number"] == "QT-0001"


def test_an_invoice_has_no_number_until_its_issued_and_then_keeps_it(desk):
    draft = desk.invoice((1, 100))
    assert (draft["number"], desk.listed(INVOICES, draft)["number"]) == (None, None)
    assert desk.issue(draft)["number"] == "INV-0001"
    assert desk.pay(draft, 109)["number"] == "INV-0001"
    assert desk.listed(INVOICES, draft)["number"] == "INV-0001"


def test_invoices_are_numbered_in_the_order_theyre_issued_not_added(desk):
    first, second = desk.invoice((1, 100)), desk.invoice((1, 100))
    assert [desk.issue(second)["number"], desk.issue(first)["number"]] == ["INV-0001", "INV-0002"]


def test_quotes_and_invoices_each_have_a_count_of_their_own(desk):
    numbers = []
    for _ in range(2):
        numbers += [desk.quote((1, 100))["number"], desk.issue(desk.invoice((1, 100)))["number"]]
    assert numbers == ["QT-0001", "INV-0001", "QT-0002", "INV-0002"]


def test_a_copy_of_a_quote_takes_the_next_number_and_has_the_same_sums(desk):
    original = desk.send(desk.quote((3, 4950)))
    copy = desk.act(f"{QUOTES}/{original['id']}/copy", 201)
    assert (copy["number"], copy["status"], sums(copy)) == ("QT-0002", "draft", (14850, 1318, 16168))


def test_a_new_prefix_is_for_the_next_number_and_leaves_the_ones_taken(desk):
    quote, waiting, invoice = desk.quote((1, 100)), desk.invoice((1, 100)), desk.issue(desk.invoice((1, 100)))

    desk.settings(quote_prefix="Q-", invoice_prefix="BILL-")

    assert desk.quote((1, 100))["number"] == "Q-0002"
    assert desk.issue(waiting)["number"] == "BILL-0002"
    assert desk.read(QUOTES, quote)["number"] == "QT-0001"
    assert desk.read(INVOICES, invoice)["number"] == "INV-0001"


def test_a_refused_quote_leaves_no_gap(desk):
    assert desk.try_quote(desk.priced([(0, 100)])).status_code == 422
    assert desk.quote((1, 100))["number"] == "QT-0001"


def test_a_deleted_draft_and_a_refused_issue_leave_no_gap(desk):
    assert desk.api.delete(f"{INVOICES}/{desk.invoice((1, 100))['id']}").status_code == 204
    issued = desk.issue(desk.invoice((1, 100)))
    assert issued["number"] == "INV-0001"
    again = desk.api.post(f"{INVOICES}/{issued['id']}/issue", headers={"content-type": "application/json"})
    assert again.status_code == 409
    assert desk.issue(desk.invoice((1, 100)))["number"] == "INV-0002"


def test_a_void_invoices_number_isnt_used_again(desk):
    desk.act(f"{INVOICES}/{desk.issue(desk.invoice((1, 100)))['id']}/void")
    assert desk.issue(desk.invoice((1, 100)))["number"] == "INV-0002"
