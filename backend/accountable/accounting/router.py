"""Accounting, GET /accounting/aged-balances (J1 to J15): what's owed on a day, by organization,
split into five parts by how long it's past due.

The open invoices and bills come from the app, in the terms of the top-level aged.py, so this names
neither area. Nothing is stored: every figure is worked out each time, in whole cents (J10).
"""

from collections import defaultdict
from collections.abc import Sequence
from datetime import date

from fastapi import APIRouter

from accountable import api, db
from accountable.accounting import schemas
from accountable.aged import PARTS, AppAged, OpenItem, Side, days_past_due, late_group

router = APIRouter(prefix="/accounting")


def _oldest_first(item: OpenItem) -> tuple[date, int]:
    return item.due_date, item.id


def _item(item: OpenItem, on: date) -> schemas.Item:
    return schemas.Item(
        id=item.id,
        number=item.number,
        issued_on=item.issued_on,
        due_date=item.due_date,
        days_past_due=days_past_due(item.due_date, on),
        part=late_group(item.due_date, on),
        owed_cents=item.owed_cents,
    )


def _organization(items: Sequence[OpenItem], on: date) -> schemas.Organization:
    ordered = sorted(items, key=_oldest_first)
    listed = [_item(item, on) for item in ordered]
    parts = dict.fromkeys(PARTS, 0)
    for item in listed:
        parts[item.part] += item.owed_cents
    return schemas.Organization(
        id=ordered[0].organization_id,
        name=ordered[0].organization,
        parts=parts,
        total=sum(parts.values()),
        items=listed,
    )


def _list_order(organization: schemas.Organization) -> tuple[date, int, str, int]:
    """Whoever has the oldest money first, then the larger total, then the name, ignoring case (J11)."""
    return organization.items[0].due_date, -organization.total, organization.name.casefold(), organization.id


def _balances(items: Sequence[OpenItem], on: date) -> schemas.AgedBalances:
    by_organization: dict[int, list[OpenItem]] = defaultdict(list)
    for item in items:
        by_organization[item.organization_id].append(item)
    organizations = sorted((_organization(theirs, on) for theirs in by_organization.values()), key=_list_order)
    parts = {part: sum(organization.parts[part] for organization in organizations) for part in PARTS}
    return schemas.AgedBalances(on=on, organizations=organizations, parts=parts, total=sum(parts.values()))


@router.get("/aged-balances")
def aged_balances(side: Side, aged: AppAged, today: api.Today, on: schemas.DayQuery = None) -> schemas.AgedBalances:
    day = on or today
    if day > today:
        raise api.FieldError({"on": "Choose today or an earlier day"})
    with db.reading() as conn:
        items = [item for area in aged if area.side == side for item in area.open_on(conn, day)]
    return _balances(items, day)
