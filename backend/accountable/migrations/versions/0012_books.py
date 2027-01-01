"""The books (J1 to J8): the journal's entries and their lines, and the entries for the records
already there, as each stands now (J8).

Each issued invoice gets its entry, and a void one its reversal too. Each payment, bill, paid
bill's payment and the opening balance gets one, put down to whoever the record names. An amount
of zero posts no line or entry. The entries are written as INSERT ... SELECT, so no row is read
back, which also works in Alembic's offline mode, and a few statements do it however many records
there are. Nothing is imported from the app's posting, so this does the same however that changes.

On Postgres, both tables get row-level security with no policies, like every other.

Revision ID: 0012
Revises: 0011
"""

from datetime import UTC, datetime

import sqlalchemy as sa
from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None

NEW_TABLES = ["journal_entries", "journal_lines"]

# Written out rather than imported, so this migration builds the same tables whatever the app later says.
KINDS = ("invoice", "payment", "bill", "bill_payment", "opening_balance")
EVENTS = ("issued", "voided", "recorded", "added", "paid", "changed", "unpaid", "deleted", "set", "removed")
CATEGORIES = ("software", "contractors", "travel", "office", "marketing", "other")
ACCOUNTS = (
    "cash",
    "receivable",
    "payable",
    "tax_payable",
    "owners_equity",
    "revenue",
    *(f"expense_{category}" for category in CATEGORIES),
)


def _table(name: str, *columns: str) -> sa.TableClause:
    return sa.table(name, *(sa.column(column) for column in columns))


# Only the columns read or written here.
entries = _table(
    "journal_entries",
    "id",
    "entry_date",
    "kind",
    "record_id",
    "invoice_id",
    "event",
    "label",
    "reverses_id",
    "created_by",
    "created_at",
)
lines = _table("journal_lines", "entry_id", "account", "debit_cents", "credit_cents", "created_at")
invoices = _table(
    "invoices",
    "id",
    "status",
    "number",
    "organization_id",
    "issue_date",
    "subtotal_cents",
    "tax_cents",
    "total_cents",
    "issued_by",
    "voided_by",
)
payments = _table("payments", "id", "invoice_id", "paid_on", "amount_cents", "created_by")
bills = _table(
    "bills",
    "id",
    "organization_id",
    "bill_number",
    "bill_date",
    "amount_cents",
    "tax_cents",
    "category",
    "paid_on",
    "created_by",
    "updated_by",
)
settings = _table("company_settings", "id", "opening_balance_cents", "opening_balance_on", "updated_by")
organizations = _table("organizations", "id", "name")


def upgrade() -> None:
    _create_entries()
    _create_lines()
    _post_existing_records(datetime.now(UTC).replace(tzinfo=None))
    if op.get_context().dialect.name == "postgresql":
        for table in NEW_TABLES:
            op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def _create_entries() -> None:
    op.create_table(
        "journal_entries",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("entry_date", sa.Date(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("record_id", sa.Integer(), nullable=False),
        sa.Column("invoice_id", sa.Integer(), nullable=True),
        sa.Column("event", sa.Text(), nullable=False),
        sa.Column("label", sa.Text(), nullable=False),
        sa.Column("reverses_id", sa.Integer(), nullable=True),
        sa.Column("created_by", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint(sa.column("kind").in_(KINDS), name=op.f("ck_journal_entries_kind")),
        sa.CheckConstraint(sa.column("event").in_(EVENTS), name=op.f("ck_journal_entries_event")),
        sa.ForeignKeyConstraint(
            ["reverses_id"], ["journal_entries.id"], name=op.f("fk_journal_entries_reverses_id_journal_entries")
        ),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], name=op.f("fk_journal_entries_created_by_users")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_journal_entries")),
        sqlite_autoincrement=True,
    )
    for column in ("entry_date", "created_by"):
        op.create_index(op.f(f"ix_journal_entries_{column}"), "journal_entries", [column], unique=False)
    op.create_index("ix_journal_entries_kind_record_id", "journal_entries", ["kind", "record_id"], unique=False)
    op.create_index("ix_journal_entries_reverses_id", "journal_entries", ["reverses_id"], unique=True)


def _create_lines() -> None:
    debit, credit = sa.column("debit_cents"), sa.column("credit_cents")
    op.create_table(
        "journal_lines",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("entry_id", sa.Integer(), nullable=False),
        sa.Column("account", sa.Text(), nullable=False),
        sa.Column("debit_cents", sa.BigInteger(), nullable=False),
        sa.Column("credit_cents", sa.BigInteger(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint(sa.column("account").in_(ACCOUNTS), name=op.f("ck_journal_lines_account")),
        sa.CheckConstraint(
            sa.or_(sa.and_(debit > 0, credit == 0), sa.and_(debit == 0, credit > 0)),
            name=op.f("ck_journal_lines_one_side"),
        ),
        sa.ForeignKeyConstraint(
            ["entry_id"], ["journal_entries.id"], name=op.f("fk_journal_lines_entry_id_journal_entries")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_journal_lines")),
        sqlite_autoincrement=True,
    )
    for column in ("entry_id", "account"):
        op.create_index(op.f(f"ix_journal_lines_{column}"), "journal_lines", [column], unique=False)


def _text(value: str) -> sa.ColumnElement[str]:
    return sa.literal(value, sa.String())


def _post_existing_records(now: datetime) -> None:
    posted_at = sa.literal(now, sa.DateTime())
    _post_invoices(posted_at)
    _post_payments(posted_at)
    _post_bills(posted_at)
    _post_opening_balance(posted_at)


def _add_entries(query: sa.Select) -> None:
    """The query's columns are an entry's, in the order below."""
    columns = [
        "entry_date",
        "kind",
        "record_id",
        "invoice_id",
        "event",
        "label",
        "reverses_id",
        "created_by",
        "created_at",
    ]
    op.execute(sa.insert(entries).from_select(columns, query))


def _add_lines(kind: str, record: sa.TableClause, account, debit, credit, posted_at) -> None:
    """One line on each entry of this kind, for the record it came from, unless it would be zero."""
    query = (
        sa.select(entries.c.id, account, debit, credit, posted_at)
        .select_from(entries.join(record, entries.c.record_id == record.c.id))
        .where(entries.c.kind == kind, entries.c.reverses_id.is_(None), sa.or_(debit > 0, credit > 0))
        .order_by(entries.c.id)
    )
    op.execute(
        sa.insert(lines).from_select(["entry_id", "account", "debit_cents", "credit_cents", "created_at"], query)
    )


def _issued_to() -> sa.ColumnElement[str]:
    """Such as "INV-0042, Harbor & Pine", or the number alone, as no part may be blank."""
    return sa.func.coalesce(invoices.c.number + _text(", ") + organizations.c.name, invoices.c.number)


def _post_invoices(posted_at) -> None:
    issued = invoices.c.status.in_(["issued", "void"])
    _add_entries(
        sa.select(
            invoices.c.issue_date,
            _text("invoice"),
            invoices.c.id,
            invoices.c.id,
            _text("issued"),
            _issued_to(),
            sa.null(),
            invoices.c.issued_by,
            posted_at,
        )
        .select_from(invoices.outerjoin(organizations, invoices.c.organization_id == organizations.c.id))
        .where(issued, invoices.c.total_cents > 0)
        .order_by(invoices.c.issue_date, invoices.c.id)
    )
    nothing = sa.literal(0)
    for account, debit, credit in [
        ("receivable", invoices.c.total_cents, nothing),
        ("revenue", nothing, invoices.c.subtotal_cents),
        ("tax_payable", nothing, invoices.c.tax_cents),
    ]:
        _add_lines("invoice", invoices, _text(account), debit, credit, posted_at)
    _reverse_void_invoices(posted_at)


def _reverse_void_invoices(posted_at) -> None:
    _add_entries(
        sa.select(
            entries.c.entry_date,
            entries.c.kind,
            entries.c.record_id,
            entries.c.invoice_id,
            _text("voided"),
            entries.c.label,
            entries.c.id,
            invoices.c.voided_by,
            posted_at,
        )
        .select_from(entries.join(invoices, entries.c.record_id == invoices.c.id))
        .where(entries.c.kind == "invoice", invoices.c.status == "void")
        .order_by(entries.c.id)
    )
    # Each reversal's lines are the original's, with debit and credit swapped.
    swapped = (
        sa.select(entries.c.id, lines.c.account, lines.c.credit_cents, lines.c.debit_cents, posted_at)
        .select_from(entries.join(lines, lines.c.entry_id == entries.c.reverses_id))
        .order_by(entries.c.id)
    )
    columns = ["entry_id", "account", "debit_cents", "credit_cents", "created_at"]
    op.execute(sa.insert(lines).from_select(columns, swapped))


def _post_payments(posted_at) -> None:
    _add_entries(
        sa.select(
            payments.c.paid_on,
            _text("payment"),
            payments.c.id,
            payments.c.invoice_id,
            _text("recorded"),
            _text("Payment on ") + _issued_to(),
            sa.null(),
            payments.c.created_by,
            posted_at,
        )
        .select_from(
            payments.join(invoices, payments.c.invoice_id == invoices.c.id).outerjoin(
                organizations, invoices.c.organization_id == organizations.c.id
            )
        )
        .where(payments.c.amount_cents > 0)
        .order_by(payments.c.paid_on, payments.c.id)
    )
    nothing = sa.literal(0)
    _add_lines("payment", payments, _text("cash"), payments.c.amount_cents, nothing, posted_at)
    _add_lines("payment", payments, _text("receivable"), nothing, payments.c.amount_cents, posted_at)


def _post_bills(posted_at) -> None:
    total = bills.c.amount_cents + bills.c.tax_cents
    label = _text("Bill ") + bills.c.bill_number + _text(", ") + organizations.c.name
    # A paid bill was last changed by whoever marked it paid, or has since edited it.
    for kind, event, on, who, where in [
        ("bill", "added", bills.c.bill_date, bills.c.created_by, total > 0),
        ("bill_payment", "paid", bills.c.paid_on, bills.c.updated_by, sa.and_(total > 0, bills.c.paid_on.is_not(None))),
    ]:
        _add_entries(
            sa.select(on, _text(kind), bills.c.id, sa.null(), _text(event), label, sa.null(), who, posted_at)
            .select_from(bills.join(organizations, bills.c.organization_id == organizations.c.id))
            .where(where)
            .order_by(on, bills.c.id)
        )
    nothing = sa.literal(0)
    expense = _text("expense_") + bills.c.category
    _add_lines("bill", bills, expense, total, nothing, posted_at)
    _add_lines("bill", bills, _text("payable"), nothing, total, posted_at)
    _add_lines("bill_payment", bills, _text("payable"), total, nothing, posted_at)
    _add_lines("bill_payment", bills, _text("cash"), nothing, total, posted_at)


def _post_opening_balance(posted_at) -> None:
    cents = settings.c.opening_balance_cents
    _add_entries(
        sa.select(
            settings.c.opening_balance_on,
            _text("opening_balance"),
            settings.c.id,
            sa.null(),
            _text("set"),
            _text("Opening balance"),
            sa.null(),
            settings.c.updated_by,
            posted_at,
        ).where(settings.c.opening_balance_on.is_not(None), cents != 0)
    )
    # An overdrawn account's is the other way round.
    positive = sa.case((cents > 0, cents), else_=0)
    negative = sa.case((cents < 0, -cents), else_=0)
    _add_lines("opening_balance", settings, _text("cash"), positive, negative, posted_at)
    _add_lines("opening_balance", settings, _text("owners_equity"), negative, positive, posted_at)


def downgrade() -> None:
    # Row-level security goes with the tables.
    op.drop_table("journal_lines")
    op.drop_table("journal_entries")
