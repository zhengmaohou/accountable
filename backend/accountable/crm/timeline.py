"""Merged timelines and the last-activity queries."""

from datetime import datetime
from typing import Any

from sqlalchemy import (
    Cast,
    Column,
    ColumnElement,
    CompoundSelect,
    Connection,
    cast,
    func,
    literal,
    null,
    or_,
    select,
    union_all,
)

from accountable.crm import schemas
from accountable.crm.rules import STAGE_NAMES
from accountable.crm.tables import activities, contacts, deals, stage_changes
from accountable.people import SHOWN_NAME, people

DEFAULT_LIMIT = 50

# Both joins are spelled out. Left to guess, SQLAlchemy can reach deals through
# the contact's deals instead of the activity's own deal.
activities_with_names = activities.outerjoin(contacts, activities.c.contact_id == contacts.c.id).outerjoin(
    deals, activities.c.deal_id == deals.c.id
)


def _blank(column: Column) -> Cast:
    """What one list puts where only the other has a value. Postgres won't join the two unless the types match."""
    return cast(null(), column.type)


def _merged(activity_scope: ColumnElement[bool], change_scope: ColumnElement[bool]) -> CompoundSelect:
    from_activities = (
        select(
            literal("activity").label("kind"),
            activities.c.id.label("id"),
            activities.c.occurred_at.label("at"),
            activities.c.type.label("type"),
            activities.c.description.label("description"),
            _blank(stage_changes.c.from_stage).label("from_stage"),
            _blank(stage_changes.c.to_stage).label("to_stage"),
            activities.c.follow_up_date.label("follow_up_date"),
            activities.c.follow_up_done.label("follow_up_done"),
            activities.c.contact_id.label("contact_id"),
            contacts.c.name.label("contact_name"),
            activities.c.deal_id.label("deal_id"),
            deals.c.name.label("deal_name"),
            SHOWN_NAME.label("added_by"),
        )
        .select_from(activities_with_names.outerjoin(people, activities.c.created_by == people.c.id))
        .where(activity_scope)
    )
    from_changes = (
        select(
            literal("stage_change").label("kind"),
            stage_changes.c.id.label("id"),
            stage_changes.c.changed_at.label("at"),
            _blank(activities.c.type).label("type"),
            _blank(activities.c.description).label("description"),
            stage_changes.c.from_stage.label("from_stage"),
            stage_changes.c.to_stage.label("to_stage"),
            _blank(activities.c.follow_up_date).label("follow_up_date"),
            literal(False).label("follow_up_done"),
            _blank(activities.c.contact_id).label("contact_id"),
            _blank(contacts.c.name).label("contact_name"),
            stage_changes.c.deal_id.label("deal_id"),
            deals.c.name.label("deal_name"),
            _blank(people.c.name).label("added_by"),
        )
        .select_from(stage_changes.join(deals))
        .where(change_scope)
    )
    return union_all(from_activities, from_changes)


def _entry(row: Any) -> schemas.TimelineEntry:
    if row.kind == "stage_change":
        description = f"Moved from {STAGE_NAMES[row.from_stage]} to {STAGE_NAMES[row.to_stage]}"
    else:
        description = row.description
    if row.deal_id is not None:
        about = schemas.About(kind="deal", id=row.deal_id, name=row.deal_name)
    else:
        about = schemas.About(kind="contact", id=row.contact_id, name=row.contact_name)
    return schemas.TimelineEntry(
        kind=row.kind,
        id=row.id,
        at=row.at,
        type=row.type,
        description=description,
        follow_up_date=row.follow_up_date,
        follow_up_done=row.follow_up_done,
        about=about,
        added_by=row.added_by,
    )


def _page(conn: Connection, merged: CompoundSelect, limit: int, offset: int) -> schemas.Timeline:
    everything = merged.subquery()
    total = conn.execute(select(func.count()).select_from(everything)).scalar_one()
    # The kind and id keep the order stable when entries share a time, so a page
    # never repeats or skips one.
    rows = conn.execute(
        select(everything)
        .order_by(everything.c.at.desc(), everything.c.kind, everything.c.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return schemas.Timeline(entries=[_entry(row) for row in rows], total=total)


def for_deal(conn: Connection, deal_id: int, limit: int, offset: int) -> schemas.Timeline:
    merged = _merged(activities.c.deal_id == deal_id, stage_changes.c.deal_id == deal_id)
    return _page(conn, merged, limit, offset)


def for_contact(conn: Connection, contact_id: int, limit: int, offset: int) -> schemas.Timeline:
    their_deals = select(deals.c.id).where(deals.c.main_contact_id == contact_id)
    merged = _merged(
        or_(activities.c.contact_id == contact_id, activities.c.deal_id.in_(their_deals)),
        stage_changes.c.deal_id.in_(their_deals),
    )
    return _page(conn, merged, limit, offset)


def for_organization(conn: Connection, organization_id: int, limit: int, offset: int) -> schemas.Timeline:
    its_contacts = select(contacts.c.id).where(contacts.c.organization_id == organization_id)
    its_deals = select(deals.c.id).where(
        or_(deals.c.organization_id == organization_id, deals.c.main_contact_id.in_(its_contacts))
    )
    merged = _merged(
        or_(activities.c.contact_id.in_(its_contacts), activities.c.deal_id.in_(its_deals)),
        stage_changes.c.deal_id.in_(its_deals),
    )
    return _page(conn, merged, limit, offset)


def recent(conn: Connection, now: datetime, limit: int) -> list[schemas.TimelineEntry]:
    merged = _merged(activities.c.occurred_at <= now, stage_changes.c.changed_at <= now)
    return _page(conn, merged, limit, 0).entries


def _newest(*groups: dict[int, datetime]) -> dict[int, datetime]:
    newest: dict[int, datetime] = {}
    for group in groups:
        for key, when in group.items():
            if key not in newest or when > newest[key]:
                newest[key] = when
    return newest


def last_by_deal(conn: Connection) -> dict[int, datetime]:
    activity = conn.execute(
        select(activities.c.deal_id, func.max(activities.c.occurred_at))
        .where(activities.c.deal_id.is_not(None))
        .group_by(activities.c.deal_id)
    )
    change = conn.execute(
        select(stage_changes.c.deal_id, func.max(stage_changes.c.changed_at)).group_by(stage_changes.c.deal_id)
    )
    return _newest(dict(activity.all()), dict(change.all()))


def last_by_contact(conn: Connection, deal_last: dict[int, datetime] | None = None) -> dict[int, datetime]:
    deal_last = last_by_deal(conn) if deal_last is None else deal_last
    own = dict(
        conn.execute(
            select(activities.c.contact_id, func.max(activities.c.occurred_at))
            .where(activities.c.contact_id.is_not(None))
            .group_by(activities.c.contact_id)
        ).all()
    )
    newest = dict(own)
    links = conn.execute(select(deals.c.id, deals.c.main_contact_id).where(deals.c.main_contact_id.is_not(None)))
    for deal_id, contact_id in links:
        when = deal_last.get(deal_id)
        if when is not None and (contact_id not in newest or when > newest[contact_id]):
            newest[contact_id] = when
    return newest


def last_by_organization(conn: Connection) -> dict[int, datetime]:
    deal_last = last_by_deal(conn)
    contact_last = last_by_contact(conn, deal_last)

    newest: dict[int, datetime] = {}

    def note(organization_id: int | None, when: datetime | None) -> None:
        if organization_id is None or when is None:
            return
        if organization_id not in newest or when > newest[organization_id]:
            newest[organization_id] = when

    for contact_id, organization_id in conn.execute(select(contacts.c.id, contacts.c.organization_id)):
        note(organization_id, contact_last.get(contact_id))
    for deal_id, organization_id in conn.execute(select(deals.c.id, deals.c.organization_id)):
        note(organization_id, deal_last.get(deal_id))
    return newest
