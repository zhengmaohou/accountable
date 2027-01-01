"""Accounting: Aged balances, the balance sheet, and the reads the other reports are made from.

GET /accounting/aged-balances (J16 to J30) is what's owed on a day, by organization, split into
five parts by how long it's past due. The open invoices and bills come from the app, in the terms
of the top-level aged.py, so this names neither area.

The other reads are from the books: balances on a date, each account's totals month by month, and
the entries behind a figure (J9 to J12) and the balance sheet's stops (Z17). Everything is worked
out from the journal each time it's asked for. The one balance that isn't the plain sum of its
lines is the Cash rule (J10), which is _counted_in() and nowhere else.

Nothing here writes or stores anything, and every figure is in whole cents.
"""

from collections import defaultdict
from collections.abc import Sequence
from datetime import date

from fastapi import APIRouter
from sqlalchemy import Connection, Row, Select, func, select

from accountable import api, books, db
from accountable.accounting import schemas
from accountable.aged import PARTS, AppAged, OpenItem, Side, days_past_due, late_group
from accountable.books import journal_entries, journal_lines
from accountable.company.documents import current_settings
from accountable.months import Month, last_months
from accountable.users import person, users

router = APIRouter(prefix="/accounting")

# Without months asked for, the last 12. No more than 10 years are sent at once.
DEFAULT_MONTHS = 12
MOST_MONTHS = 120

_reversals = journal_entries.alias("reversals")


def _counted_in(account: str, entry_date: date, as_of: date, opening_on: date | None) -> str:
    """The account a line counts toward in a balance as of a date (J10).

    Cash that moved before the opening balance's date is already in that balance, so from that
    date on, Cash leaves those lines out and Owner's equity takes them in, and the books balance.
    """
    if account == books.CASH and opening_on is not None and entry_date < opening_on <= as_of:
        return books.OWNERS_EQUITY
    return account


def _daily_totals(conn: Connection, through: date) -> Sequence[Row]:
    """Each account's debits and credits on each day, up to and including one."""
    return conn.execute(
        select(
            journal_lines.c.account,
            journal_entries.c.entry_date,
            func.sum(journal_lines.c.debit_cents).label("debit"),
            func.sum(journal_lines.c.credit_cents).label("credit"),
        )
        .join(journal_entries, journal_entries.c.id == journal_lines.c.entry_id)
        .where(journal_entries.c.entry_date <= through)
        .group_by(journal_lines.c.account, journal_entries.c.entry_date)
    ).all()


def _balances_on(totals: Sequence[Row], on: date, opening_on: date | None) -> dict[str, int]:
    """Every account's balance, above zero on its own side (J9)."""
    net: dict[str, int] = defaultdict(int)
    for row in totals:
        if row.entry_date <= on:
            # Postgres sums 64-bit integers as Decimal.
            net[_counted_in(row.account, row.entry_date, on, opening_on)] += int(row.debit) - int(row.credit)
    return {
        account.key: net[account.key] if account.debit_is_positive else -net[account.key] for account in books.CHART
    }


def _opening_on(conn: Connection) -> date | None:
    return current_settings(conn).opening_balance_on


@router.get("/balances")
def balances(today: api.Today, on: date | None = None) -> schemas.Balances:
    on = on or today
    with db.reading() as conn:
        opening_on = _opening_on(conn)
        totals = _daily_totals(conn, on)
    found = _balances_on(totals, on, opening_on)
    return schemas.Balances(
        on=on,
        accounts=[
            schemas.Balance(account=account.key, name=account.name, kind=account.kind, balance_cents=found[account.key])
            for account in books.CHART
        ],
    )


def _stops(today: date) -> list[date]:
    """The end of each of the 11 months before this one, then today (Z7)."""
    return [month.last_day for month in last_months(today)[:-1]] + [today]


def _stop(totals: Sequence[Row], on: date, opening_on: date | None) -> schemas.Stop:
    """One day's figures and totals. Each total adds up its own column, so a difference can't be hidden (Z3)."""
    found = _balances_on(totals, on, opening_on)
    owned = {key: found[key] for key in (books.CASH, books.RECEIVABLE)}
    expenses = sum(found[account.key] for account in books.CHART if account.kind == "expense")
    owed = {key: found[key] for key in (books.PAYABLE, books.TAX_PAYABLE, books.OWNERS_EQUITY)}
    # All revenue less all expenses, since the books are never closed.
    owed["profit"] = found[books.REVENUE] - expenses
    owned_cents, owed_cents = sum(owned.values()), sum(owed.values())
    return schemas.Stop(
        on=on,
        **{f"{key}_cents": cents for key, cents in (owned | owed).items()},
        owned_cents=owned_cents,
        owed_cents=owed_cents,
        difference_cents=owned_cents - owed_cents,
    )


@router.get("/balance-sheet")
def balance_sheet(today: api.Today) -> schemas.BalanceSheet:
    """Every stop in one reply, from the same two reads as a balance."""
    with db.reading() as conn:
        opening_on = _opening_on(conn)
        totals = _daily_totals(conn, today)
    return schemas.BalanceSheet(stops=[_stop(totals, day, opening_on) for day in _stops(today)])


def _number(month: date) -> int:
    """Months since the start of year 1, counting that one."""
    return (month.year - 1) * 12 + month.month


def _months_asked(first: str | None, last: str | None, today: date) -> list[Month]:
    end = date.fromisoformat(f"{last}-01") if last else today.replace(day=1)
    if first is None:
        return last_months(end, min(DEFAULT_MONTHS, _number(end)))
    count = _number(end) - _number(date.fromisoformat(f"{first}-01")) + 1
    if count < 1:
        raise api.FieldError({"to": schemas.MONTHS_BACKWARDS})
    if count > MOST_MONTHS:
        raise api.FieldError({"to": schemas.TOO_MANY_MONTHS})
    return last_months(end, count)


def _month_totals(totals: Sequence[Row], month: Month, opening_on: date | None) -> schemas.Month:
    """The month's debits and credits as the entries stand, and each balance at its end (J11)."""
    moved: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    for row in totals:
        if month.first_day <= row.entry_date <= month.last_day:
            moved[row.account][0] += int(row.debit)
            moved[row.account][1] += int(row.credit)
    ending = _balances_on(totals, month.last_day, opening_on)
    return schemas.Month(
        month=month.key,
        accounts=[
            schemas.AccountMonth(
                account=account.key,
                debit_cents=moved[account.key][0],
                credit_cents=moved[account.key][1],
                balance_cents=ending[account.key],
            )
            for account in books.CHART
        ],
    )


@router.get("/months")
def months(today: api.Today, first: schemas.FirstMonth = None, to: schemas.MonthQuery = None) -> schemas.Months:
    asked = _months_asked(first, to, today)
    with db.reading() as conn:
        opening_on = _opening_on(conn)
        totals = _daily_totals(conn, asked[-1].last_day)
    return schemas.Months(months=[_month_totals(totals, month, opening_on) for month in asked])


def _matching(wanted: Sequence[str] | None, first: date | None, to: date | None) -> Select:
    """The ids of the entries dated in the range, with a line on any of the accounts if some are given."""
    query = select(journal_entries.c.id)
    if first is not None:
        query = query.where(journal_entries.c.entry_date >= first)
    if to is not None:
        query = query.where(journal_entries.c.entry_date <= to)
    if wanted:
        # Owner's equity can take in Cash's lines, so a balance's entries are narrowed afterwards.
        accounts = [*wanted, books.CASH] if books.OWNERS_EQUITY in wanted else wanted
        query = query.where(
            journal_entries.c.id.in_(select(journal_lines.c.entry_id).where(journal_lines.c.account.in_(accounts)))
        )
    return query


def _counts_toward(
    wanted: Sequence[str], account: str, entry_date: date, to: date | None, opening_on: date | None
) -> bool:
    """Whether an entry's line counts toward a wanted account (J10), as every line does with none given."""
    return not wanted or _counted_in(account, entry_date, to or entry_date, opening_on) in wanted


def _behind(
    conn: Connection, wanted: Sequence[str], matching: Select, to: date | None, opening_on: date | None
) -> list[int]:
    """The ids of the matching entries with a line counted in a wanted account, newest first and
    then as posted, so a page of them can be read on its own (Z16)."""
    query = select(journal_entries.c.id, journal_entries.c.entry_date, journal_lines.c.account).join(
        journal_lines, journal_lines.c.entry_id == journal_entries.c.id
    )
    found = {
        (row.entry_date, row.id)
        for row in conn.execute(query.where(journal_entries.c.id.in_(matching)))
        if _counts_toward(wanted, row.account, row.entry_date, to, opening_on)
    }
    return [entry_id for _, entry_id in sorted(found, key=lambda each: (-each[0].toordinal(), each[1]))]


def _read_entries(conn: Connection, matching: Select | Sequence[int]) -> tuple[Sequence[Row], dict[int, list[Row]]]:
    """The entries and their lines in two reads, however many there are."""
    entries = conn.execute(
        select(
            journal_entries,
            _reversals.c.id.label("reversed_by_id"),
            users.c.name.label("creator_name"),
            users.c.email.label("creator_email"),
        )
        .outerjoin(_reversals, _reversals.c.reverses_id == journal_entries.c.id)
        .outerjoin(users, users.c.id == journal_entries.c.created_by)
        .where(journal_entries.c.id.in_(matching))
        .order_by(journal_entries.c.entry_date, journal_entries.c.id)
    ).all()
    lines: dict[int, list[Row]] = defaultdict(list)
    for line in conn.execute(
        select(journal_lines).where(journal_lines.c.entry_id.in_(matching)).order_by(journal_lines.c.id)
    ):
        lines[line.entry_id].append(line)
    return entries, lines


def _record(entry: Row) -> schemas.Record:
    if entry.kind in (books.INVOICE, books.PAYMENT):
        return schemas.Record(type="invoice", id=entry.invoice_id)
    if entry.kind in (books.BILL, books.BILL_PAYMENT):
        return schemas.Record(type="bill", id=entry.record_id)
    return schemas.Record(type="settings", id=None)


def _reply(entry: Row, lines: Sequence[Row], as_of: date | None, opening_on: date | None) -> schemas.Entry:
    return schemas.Entry(
        id=entry.id,
        entry_date=entry.entry_date,
        kind=entry.kind,
        event=entry.event,
        label=entry.label,
        lines=[
            schemas.EntryLine(
                account=line.account,
                debit_cents=line.debit_cents,
                credit_cents=line.credit_cents,
                counted_in=_counted_in(line.account, entry.entry_date, as_of or entry.entry_date, opening_on),
            )
            for line in lines
        ],
        reverses_id=entry.reverses_id,
        reversed_by_id=entry.reversed_by_id,
        record=_record(entry),
        created_by=person(entry.created_by, entry.creator_name, entry.creator_email),
        created_at=entry.created_at,
    )


@router.get("/entries")
def entries(
    account: schemas.AccountsQuery = None,
    first: schemas.FirstDay = None,
    to: date | None = None,
    limit: schemas.Limit = None,
    offset: schemas.Offset = 0,
) -> schemas.Entries:
    """With accounts and a last day but no first, the entries behind those balances (J10, J12).
    Otherwise those dated in the range, with a line on one of the accounts if any are given.
    With a limit, that many of them, newest first, and how many there are in all (Z16)."""
    # A month's figures are the entries as they stand, so only a balance follows the Cash rule.
    behind_a_balance = bool(account) and first is None and to is not None
    with db.reading() as conn:
        opening_on = _opening_on(conn) if behind_a_balance else None
        matching = _matching(account, first, to)
        if limit is None:
            found, lines = _read_entries(conn, matching)
            found = [
                entry
                for entry in found
                if any(
                    _counts_toward(account or [], line.account, entry.entry_date, to, opening_on)
                    for line in lines[entry.id]
                )
            ]
            total = len(found)
        else:
            ids = _behind(conn, account or [], matching, to, opening_on)
            page = ids[offset : offset + limit]
            found, lines = _read_entries(conn, page)
            found = sorted(found, key=lambda entry: page.index(entry.id))
            total = len(ids)
    return schemas.Entries(total=total, entries=[_reply(entry, lines[entry.id], to, opening_on) for entry in found])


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
    """Whoever has the oldest money first, then the larger total, then the name, ignoring case (J26)."""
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
