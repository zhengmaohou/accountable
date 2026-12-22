from fastapi import APIRouter, HTTPException
from sqlalchemy import Connection, Row, delete, select, update

from accountable import db
from accountable.crm import schemas
from accountable.crm.tables import activities, contacts, deals

router = APIRouter(prefix="/activities")


def _get(conn: Connection, activity_id: int) -> Row:
    row = conn.execute(select(activities).where(activities.c.id == activity_id)).one_or_none()
    if row is None:
        raise HTTPException(404, "Activity not found")
    return row


def _reply(conn: Connection, activity_id: int) -> schemas.Activity:
    return schemas.Activity.model_validate(_get(conn, activity_id)._mapping)


@router.post("", status_code=201)
def add_activity(body: schemas.ActivityCreate, now: schemas.Now) -> schemas.Activity:
    values = body.model_dump()
    if (values["contact_id"] is None) == (values["deal_id"] is None):
        raise schemas.FieldError({"contact_id": "Choose a contact or a deal, not both"})
    values["occurred_at"] = values["occurred_at"] or now
    with db.writing() as conn:
        for field, table in (("contact_id", contacts), ("deal_id", deals)):
            chosen = values[field]
            if chosen is not None and conn.scalar(select(table.c.id).where(table.c.id == chosen)) is None:
                raise schemas.FieldError({field: "That record no longer exists"})
        return _reply(conn, db.add_row(conn, activities, values))


@router.patch("/{activity_id}")
def edit_activity(activity_id: schemas.PathId, body: schemas.ActivityUpdate) -> schemas.Activity:
    fields = body.model_dump(exclude_unset=True)
    with db.writing() as conn:
        _get(conn, activity_id)
        if fields:
            conn.execute(update(activities).where(activities.c.id == activity_id).values(**fields))
        return _reply(conn, activity_id)


@router.delete("/{activity_id}", status_code=204)
def delete_activity(activity_id: schemas.PathId) -> None:
    with db.writing() as conn:
        _get(conn, activity_id)
        conn.execute(delete(activities).where(activities.c.id == activity_id))
