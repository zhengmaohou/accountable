"""The sample suppliers and their bills, dated from a given day (M3).

Five suppliers join the CRM's organizations, and one of its customers, an accounting
firm, bills us too. Four suppliers bill every month, travel comes when someone travels,
and a few bills are several times their supplier's usual one. Two give longer to pay, so
the cash flow has money going out in each of the months ahead. A bill is unpaid while its
due date hasn't passed, three more are overdue, and every other bill is paid.
"""

from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from sqlalchemy import Connection, insert, select

from accountable import who
from accountable.bills.tables import bills, number_key
from accountable.crm.tables import organizations
from accountable.sample import add_months, moment
from accountable.users import add_missing_teammates, teammate

# name, website, industry, notes. None matches the text the search tests type.
SUPPLIERS = [
    ("Lumen Stack", "lumenstack", "Software", "Reporting and analytics platform, billed by the seat each month."),
    ("Tern & Co Design", "ternandco", "Design", "Design studio on a monthly retainer."),
    ("Orchard Row Properties", "orchardrow", "Real estate", "Landlord of the office at 48 Orchard Row."),
    ("Wayfarer Travel Desk", "wayfarertravel", "Travel", "Books flights and hotels for site visits."),
    ("Signal Yard", "signalyard", "Marketing", "Marketing agency for campaigns and trade shows."),
]
# The sample customer that bills us too, so one organization is a customer and a supplier.
ALSO_A_CUSTOMER = "Stonebridge Accounting"
SUPPLIERS_ADDED_DAYS_AGO = 400

# Each supplier's own style of bill number, and its newest one. Each bill before it is so many lower.
NUMBERS = {
    "Lumen Stack": ("LS-{:05d}", 20418, 173),
    "Tern & Co Design": ("TC/{:04d}", 147, 3),
    "Orchard Row Properties": ("RENT-{:04d}", 412, 1),
    "Wayfarer Travel Desk": ("WTD{:06d}", 884213, 7919),
    "Signal Yard": ("SY{:04d}", 1042, 11),
    ALSO_A_CUSTOMER: ("INV-{:05d}", 871, 64),
}

# The tax each supplier charges, in thousandths of a percent. The rest charge none: rent has no tax.
TAX_RATES = {"Lumen Stack": 8875, "Signal Yard": 6000}


@dataclass(frozen=True)
class SampleBill:
    supplier: str
    bill_date: date
    days_to_pay: int
    amount_cents: int
    category: str
    notes: str | None = None
    left_overdue: bool = False

    @property
    def due_date(self) -> date:
        return self.bill_date + timedelta(days=self.days_to_pay)


def _seats(months_ago: int) -> int:
    """The team grew from 25 seats to 28 half a year ago."""
    return 125000 if months_ago >= 6 else 140000


def _retainer(months_ago: int) -> int:
    """A base of $3,200, and a few more hours in some months."""
    return 320000 + months_ago * 7 % 4 * 24000


def _rent(_months_ago: int) -> int:
    return 385000


def _campaigns(months_ago: int) -> int:
    return 240000 + months_ago * 5 % 3 * 35000


# supplier, day of the month, days to pay, category, the amount so many months ago, notes.
# Three bill on the 1st, so even on the 1st this month has bills in three categories.
MONTHLY = [
    ("Lumen Stack", 1, 30, "software", _seats, "Platform seats for the month."),
    ("Tern & Co Design", 1, 45, "contractors", _retainer, "Design retainer."),
    ("Orchard Row Properties", 1, 10, "office", _rent, "Rent for Suite 210."),
    ("Signal Yard", 15, 30, "marketing", _campaigns, "Campaign management."),
]
MONTHS = 12

# The accounting firm's fee, on the 20th of last month and every third month before it.
QUARTERS = 4
QUARTERLY_FEE = 185000

# supplier, days ago, days to pay, amount in cents, category, notes, left overdue.
ONE_OFFS = [
    # Four large bills, each several times its supplier's usual one.
    ("Signal Yard", 200, 30, 1190000, "marketing", "Spring campaign: media and production.", False),
    ("Lumen Stack", 150, 30, 1480000, "software", "Analytics add-on for the year, paid up front.", False),
    ("Tern & Co Design", 95, 30, 1650000, "contractors", "Website rebuild, final stage.", False),
    (
        "Orchard Row Properties",
        18,
        30,
        1320000,
        "office",
        "Service charge and buildings insurance for the year.",
        False,
    ),
    # Three left overdue, by 27, 12 and 4 days.
    ("Tern & Co Design", 57, 30, 145000, "contractors", "Illustrations for the product guide.", True),
    ("Signal Yard", 42, 30, 86000, "marketing", "Trade show banners and print.", True),
    ("Wayfarer Travel Desk", 18, 14, 128460, "travel", "Flights for the Lantern Hotels site visit.", True),
    # Travel, whenever someone travelled.
    ("Wayfarer Travel Desk", 330, 14, 31240, "travel", "Train to the Kestrel Freight depot.", False),
    ("Wayfarer Travel Desk", 301, 14, 84615, "travel", "Flights and one night for the Oakhaven Care review.", False),
    ("Wayfarer Travel Desk", 262, 14, 46890, "travel", None, False),
    ("Wayfarer Travel Desk", 228, 14, 112350, "travel", "Two nights for the trade show.", False),
    ("Wayfarer Travel Desk", 190, 14, 27475, "travel", None, False),
    ("Wayfarer Travel Desk", 151, 14, 93120, "travel", "Flights for the Juniper Health kickoff.", False),
    ("Wayfarer Travel Desk", 118, 14, 58260, "travel", None, False),
    ("Wayfarer Travel Desk", 84, 14, 139985, "travel", "Team offsite: train and hotel.", False),
    ("Wayfarer Travel Desk", 49, 14, 41730, "travel", None, False),
    ("Wayfarer Travel Desk", 6, 14, 64875, "travel", "Hotel for the Brightwater Solar workshop.", False),
    ("Wayfarer Travel Desk", 2, 21, 96540, "travel", "Flights for next month's customer visits.", False),
]

# supplier, days ago, months until it's due, day of that month, amount in cents, category, notes.
# Due on a day of a month rather than so long after the bill, so one falls in each of the last two months ahead.
DUE_FURTHER_OUT = [
    ("Signal Yard", 11, 2, 12, 520000, "marketing", "Next campaign: deposit for the media booking."),
    ("Lumen Stack", 5, 3, 8, 640000, "software", "Data warehouse add-on for the year."),
]


def _monthly_bills(today: date) -> list[SampleBill]:
    """The newest 12 from each monthly supplier. One that bills later in the month than today hasn't billed this
    month yet."""
    found = []
    for supplier, day, days_to_pay, category, amount, notes in MONTHLY:
        newest = 0 if today.day >= day else 1
        for months_ago in range(newest, newest + MONTHS):
            billed_on = add_months(today, -months_ago, day)
            found.append(SampleBill(supplier, billed_on, days_to_pay, amount(months_ago), category, notes))
    return found


def _quarterly_bills(today: date) -> list[SampleBill]:
    return [
        SampleBill(
            ALSO_A_CUSTOMER,
            add_months(today, -(1 + 3 * quarter), 20),
            30,
            QUARTERLY_FEE,
            "other",
            "Bookkeeping and tax filing for the quarter.",
        )
        for quarter in range(QUARTERS)
    ]


def _one_off_bills(today: date) -> list[SampleBill]:
    return [
        SampleBill(supplier, today - timedelta(days=days_ago), days_to_pay, cents, category, notes, overdue)
        for supplier, days_ago, days_to_pay, cents, category, notes, overdue in ONE_OFFS
    ]


def _bills_due_further_out(today: date) -> list[SampleBill]:
    found = []
    for supplier, days_ago, months_ahead, day, cents, category, notes in DUE_FURTHER_OUT:
        billed_on = today - timedelta(days=days_ago)
        days_to_pay = (add_months(today, months_ahead, day) - billed_on).days
        found.append(SampleBill(supplier, billed_on, days_to_pay, cents, category, notes))
    return found


def sample_bills(today: date) -> list[SampleBill]:
    """Every sample bill, oldest first, as they'd have been entered."""
    every = [
        *_monthly_bills(today),
        *_quarterly_bills(today),
        *_one_off_bills(today),
        *_bills_due_further_out(today),
    ]
    return sorted(every, key=lambda bill: (bill.bill_date, bill.supplier))


def _tax(bill: SampleBill) -> int:
    """As it would appear on the bill: the supplier's rate on the amount, to the nearest cent."""
    return (bill.amount_cents * TAX_RATES.get(bill.supplier, 0) + 50_000) // 100_000


def _numbers(every: list[SampleBill]) -> list[str]:
    """Each bill's number, counting back from its supplier's newest."""
    left = {supplier: sum(bill.supplier == supplier for bill in every) for supplier in NUMBERS}
    numbers = []
    for bill in every:
        style, newest, step = NUMBERS[bill.supplier]
        left[bill.supplier] -= 1
        numbers.append(style.format(newest - step * left[bill.supplier]))
    return numbers


def _paid_on(bill: SampleBill, number: int, today: date) -> date | None:
    """Unpaid while its due date hasn't passed, or if it's one left overdue. Otherwise paid up to five days early."""
    if bill.due_date >= today or bill.left_overdue:
        return None
    return bill.due_date - timedelta(days=number * 5 % 6)


def _put_down_to(bill: SampleBill, number: int, paid_on: date | None) -> dict[str, Any]:
    """Added by the teammates in turn, on the bill's date. Marking a bill paid is a change, so a
    paid one was last changed by the next teammate, on the day it was paid."""
    authorship = who.added(teammate(number), moment(bill.bill_date, number))
    if paid_on is not None:
        authorship.update(who.changed(teammate(number + 1), moment(paid_on, number + 1)))
    return authorship


def _add_suppliers(conn: Connection, today: date) -> dict[str, int]:
    added_at = moment(today - timedelta(days=SUPPLIERS_ADDED_DAYS_AGO), 2)
    return {
        name: conn.execute(
            insert(organizations)
            .values(
                name=name,
                website=f"https://www.{slug}.example",
                industry=industry,
                notes=notes,
                **who.added(teammate(number), added_at),
            )
            .returning(organizations.c.id)
        ).scalar_one()
        for number, (name, slug, industry, notes) in enumerate(SUPPLIERS)
    }


def fill(conn: Connection, today: date) -> None:
    """Goes in after the CRM's sample data, because one of its organizations bills us too."""
    add_missing_teammates(conn)
    supplier_ids = _add_suppliers(conn, today)
    supplier_ids[ALSO_A_CUSTOMER] = conn.execute(
        select(organizations.c.id).where(organizations.c.name == ALSO_A_CUSTOMER)
    ).scalar_one()

    every = sample_bills(today)
    rows = []
    for number, (bill, bill_number) in enumerate(zip(every, _numbers(every), strict=True)):
        paid_on = _paid_on(bill, number, today)
        rows.append(
            {
                "organization_id": supplier_ids[bill.supplier],
                "number": bill_number,
                "number_key": number_key(bill_number),
                "bill_date": bill.bill_date,
                "due_date": bill.due_date,
                "amount_cents": bill.amount_cents,
                "tax_cents": _tax(bill),
                "category": bill.category,
                "notes": bill.notes,
                "paid_on": paid_on,
                **_put_down_to(bill, number, paid_on),
            }
        )
    conn.execute(insert(bills), rows)
