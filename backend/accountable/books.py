"""The books (J1 to J7): the fixed chart of accounts, the journal's two tables, and the only two
ways to write to them, posting an entry and reversing one.

Each area that moves money says what its records post in a books.py of its own. An entry is
never changed or deleted. Both writes take the caller's connection, so an entry is part of the
transaction of the change that causes it (J6).
"""

from collections.abc import Sequence
from dataclasses import dataclass, replace
from datetime import date, datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Column,
    Connection,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Table,
    Text,
    and_,
    column,
    exists,
    insert,
    or_,
    select,
)

from accountable.db import TABLE_OPTIONS, metadata, utc_now
from accountable.users import users


@dataclass(frozen=True)
class Account:
    key: str
    name: str
    kind: str
    """Asset, liability, equity, revenue or expense, which decides the side a balance is above zero on."""

    @property
    def debit_is_positive(self) -> bool:
        return self.kind in ("asset", "expense")


CASH = "cash"
RECEIVABLE = "receivable"
PAYABLE = "payable"
TAX_PAYABLE = "tax_payable"
OWNERS_EQUITY = "owners_equity"
REVENUE = "revenue"


def expense_account(category: str) -> str:
    """The expense account of a bill category."""
    return f"expense_{category}"


# The categories are written out, as the books import no area. A test keeps them to the bills'.
_EXPENSES = ("software", "contractors", "travel", "office", "marketing", "other")

# In the order every list of accounts shows them (J2).
CHART = (
    Account(CASH, "Cash", "asset"),
    Account(RECEIVABLE, "Receivable", "asset"),
    Account(PAYABLE, "Payable", "liability"),
    Account(TAX_PAYABLE, "Tax payable", "liability"),
    Account(OWNERS_EQUITY, "Owner's equity", "equity"),
    Account(REVENUE, "Revenue", "revenue"),
    *(Account(expense_account(name), f"{name.capitalize()} expense", "expense") for name in _EXPENSES),
)
ACCOUNT_KEYS = tuple(account.key for account in CHART)

# What an entry records.
INVOICE, PAYMENT, BILL, BILL_PAYMENT, OPENING_BALANCE = (
    "invoice",
    "payment",
    "bill",
    "bill_payment",
    "opening_balance",
)
KINDS = (INVOICE, PAYMENT, BILL, BILL_PAYMENT, OPENING_BALANCE)
# What happened to it (J7).
EVENTS = ("issued", "voided", "recorded", "added", "paid", "changed", "unpaid", "deleted", "set", "removed")

journal_entries = Table(
    "journal_entries",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("entry_date", Date, nullable=False, index=True),
    Column("kind", Text, nullable=False),
    # Not a foreign key, because payments and bills can be deleted, and ids are never used twice.
    Column("record_id", Integer, nullable=False),
    # On an invoice's and a payment's entries, so a deleted payment's entry still leads to its invoice.
    Column("invoice_id", Integer),
    Column("event", Text, nullable=False),
    # Names the record as it was when posted, so a deleted record's entries can still be read (J7).
    Column("label", Text, nullable=False),
    # Unique, so no entry is reversed twice (J5).
    Column("reverses_id", ForeignKey("journal_entries.id"), index=True, unique=True),
    Column("created_by", ForeignKey(users.c.id), index=True),
    Column("created_at", DateTime, nullable=False, default=utc_now),
    CheckConstraint(column("kind").in_(KINDS), name="kind"),
    CheckConstraint(column("event").in_(EVENTS), name="event"),
    Index("ix_journal_entries_kind_record_id", "kind", "record_id"),
    **TABLE_OPTIONS,
)

journal_lines = Table(
    "journal_lines",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("entry_id", ForeignKey(journal_entries.c.id), nullable=False, index=True),
    Column("account", Text, nullable=False, index=True),
    Column("debit_cents", BigInteger, nullable=False),
    Column("credit_cents", BigInteger, nullable=False),
    Column("created_at", DateTime, nullable=False, default=utc_now),
    CheckConstraint(column("account").in_(ACCOUNT_KEYS), name="account"),
    # Each line is a debit or a credit of more than zero (J4).
    CheckConstraint(
        or_(
            and_(column("debit_cents") > 0, column("credit_cents") == 0),
            and_(column("debit_cents") == 0, column("credit_cents") > 0),
        ),
        name="one_side",
    ),
    **TABLE_OPTIONS,
)


@dataclass(frozen=True)
class Line:
    account: str
    debit_cents: int = 0
    credit_cents: int = 0

    def swapped(self) -> "Line":
        return Line(self.account, debit_cents=self.credit_cents, credit_cents=self.debit_cents)


def debit(account: str, cents: int) -> Line:
    return Line(account, debit_cents=cents)


def credit(account: str, cents: int) -> Line:
    return Line(account, credit_cents=cents)


@dataclass(frozen=True)
class Entry:
    """A journal entry to post."""

    kind: str
    record_id: int
    event: str
    entry_date: date
    label: str
    lines: tuple[Line, ...]
    created_by: str | None
    created_at: datetime
    invoice_id: int | None = None
    reverses_id: int | None = None

    @property
    def amounts(self) -> tuple[Line, ...]:
        """The lines that are posted: one that would be zero is left out (J4)."""
        return tuple(line for line in self.lines if line.debit_cents or line.credit_cents)

    @property
    def holds(self) -> tuple[date, tuple[Line, ...]]:
        """What a change has to alter for the books to change (J5). The words naming the record don't count."""
        return self.entry_date, self.amounts


def _check_balance(entry: Entry) -> None:
    debits = sum(line.debit_cents for line in entry.lines)
    credits = sum(line.credit_cents for line in entry.lines)
    if debits != credits:
        raise ValueError(f"Entry doesn't balance: debits {debits}, credits {credits}, for {entry.label}")


def post(conn: Connection, entries: Sequence[Entry]) -> None:
    """Posts the entries, in order. One with no lines left, such as a bill of $0.00, is skipped."""
    for entry in entries:
        _check_balance(entry)
    posting = [entry for entry in entries if entry.amounts]
    if not posting:
        return
    entry_ids = conn.scalars(
        insert(journal_entries).returning(journal_entries.c.id, sort_by_parameter_order=True),
        [
            {
                "entry_date": entry.entry_date,
                "kind": entry.kind,
                "record_id": entry.record_id,
                "invoice_id": entry.invoice_id,
                "event": entry.event,
                "label": entry.label,
                "reverses_id": entry.reverses_id,
                "created_by": entry.created_by,
                "created_at": entry.created_at,
            }
            for entry in posting
        ],
    ).all()
    conn.execute(
        insert(journal_lines),
        [
            {
                "entry_id": entry_id,
                "account": line.account,
                "debit_cents": line.debit_cents,
                "credit_cents": line.credit_cents,
                "created_at": entry.created_at,
            }
            for entry_id, entry in zip(entry_ids, posting, strict=True)
            for line in entry.amounts
        ],
    )


def _in_force(conn: Connection, kind: str, record_id: int) -> Entry | None:
    """The record's entry that is neither a reversal nor reversed, as the reversal of it."""
    reversals = journal_entries.alias("reversals")
    found = conn.execute(
        select(journal_entries).where(
            journal_entries.c.kind == kind,
            journal_entries.c.record_id == record_id,
            journal_entries.c.reverses_id.is_(None),
            ~exists().where(reversals.c.reverses_id == journal_entries.c.id),
        )
    ).one_or_none()
    if found is None:
        return None
    lines = conn.execute(
        select(journal_lines).where(journal_lines.c.entry_id == found.id).order_by(journal_lines.c.id)
    ).all()
    return Entry(
        kind=found.kind,
        record_id=found.record_id,
        invoice_id=found.invoice_id,
        event=found.event,
        entry_date=found.entry_date,
        label=found.label,
        lines=tuple(Line(line.account, line.debit_cents, line.credit_cents).swapped() for line in lines),
        created_by=found.created_by,
        created_at=found.created_at,
        reverses_id=found.id,
    )


def reverse(conn: Connection, kind: str, record_id: int, event: str, user: str | None, now: datetime) -> None:
    """Cancels the record's entry in force with one on the same date, keeping its words (J5).
    A record with none, such as a bill of $0.00, has nothing to cancel."""
    reversal = _in_force(conn, kind, record_id)
    if reversal is not None:
        post(conn, [replace(reversal, event=event, created_by=user, created_at=now)])
