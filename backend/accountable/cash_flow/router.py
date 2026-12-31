"""The cash flow's one route (CF2)."""

from fastapi import APIRouter

from accountable import api, db
from accountable.cash_flow import forecast, queries, schemas

router = APIRouter(prefix="/cash-flow")


@router.get("")
def cash_flow(today: api.Today) -> schemas.CashFlow:
    """Worked out on every read, with the backend's today, and never kept."""
    with db.reading() as conn:
        records = queries.read(conn)
    return forecast.cash_flow(records, today)
