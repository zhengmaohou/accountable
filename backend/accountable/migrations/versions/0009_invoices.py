"""Invoices and payments (IN1), and how the company's invoices look (B18).

Three tables, added empty, so a database that already exists starts with no invoices (M1).
The settings' one row gains a design, an accent color and a logo, at the defaults in B13:
Classic, Midnight and no logo, with its other settings left as they were.

On Postgres, each new table gets row-level security with no policies, like every other.

Revision ID: 0009
Revises: 0008
"""

import sqlalchemy as sa
from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None

TABLES = ["invoices", "invoice_lines", "invoice_payments"]
LOOK = ["design", "accent_color", "logo", "logo_type", "logo_fingerprint"]


def who(table: str) -> list[sa.Column | sa.ForeignKeyConstraint]:
    return [
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.Column("created_by", sa.Text(), nullable=True),
        sa.Column("updated_by", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], name=op.f(f"fk_{table}_created_by_users")),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"], name=op.f(f"fk_{table}_updated_by_users")),
    ]


def index(table: str, column: str, unique: bool = False) -> None:
    op.create_index(op.f(f"ix_{table}_{column}"), table, [column], unique=unique)


def upgrade() -> None:
    op.create_table(
        "invoices",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("deal_id", sa.Integer(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("bill_to", sa.Text(), nullable=False),
        sa.Column("number", sa.Text(), nullable=True),
        sa.Column("issued_on", sa.Date(), nullable=True),
        sa.Column("due_on", sa.Date(), nullable=True),
        sa.Column("company_name", sa.Text(), nullable=True),
        sa.Column("company_address", sa.Text(), nullable=True),
        sa.Column("company_email", sa.Text(), nullable=True),
        sa.Column("company_phone", sa.Text(), nullable=True),
        sa.Column("tax_label", sa.Text(), nullable=True),
        sa.Column("tax_rate", sa.Integer(), nullable=True),
        sa.Column("subtotal_cents", sa.BigInteger(), nullable=True),
        sa.Column("tax_cents", sa.BigInteger(), nullable=True),
        sa.Column("total_cents", sa.BigInteger(), nullable=True),
        *who("invoices"),
        sa.ForeignKeyConstraint(["deal_id"], ["deals.id"], name=op.f("fk_invoices_deal_id_deals")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_invoices")),
        sqlite_autoincrement=True,
    )
    for column in ("deal_id", "created_by", "updated_by"):
        index("invoices", column)
    index("invoices", "number", unique=True)

    op.create_table(
        "invoice_lines",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("invoice_id", sa.Integer(), nullable=False),
        sa.Column("product_id", sa.Integer(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("unit_price_cents", sa.BigInteger(), nullable=False),
        sa.ForeignKeyConstraint(
            ["invoice_id"], ["invoices.id"], name=op.f("fk_invoice_lines_invoice_id_invoices"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["product_id"], ["products.id"], name=op.f("fk_invoice_lines_product_id_products")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_invoice_lines")),
        sqlite_autoincrement=True,
    )
    for column in ("invoice_id", "product_id"):
        index("invoice_lines", column)

    op.create_table(
        "invoice_payments",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("invoice_id", sa.Integer(), nullable=False),
        sa.Column("paid_on", sa.Date(), nullable=False),
        sa.Column("amount_cents", sa.BigInteger(), nullable=False),
        sa.Column("method", sa.Text(), nullable=False),
        sa.Column("reference", sa.Text(), nullable=True),
        *who("invoice_payments"),
        sa.ForeignKeyConstraint(["invoice_id"], ["invoices.id"], name=op.f("fk_invoice_payments_invoice_id_invoices")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_invoice_payments")),
        sqlite_autoincrement=True,
    )
    for column in ("invoice_id", "paid_on", "created_by", "updated_by"):
        index("invoice_payments", column)

    # Added one by one, which SQLite can do without rebuilding the table, so the one row keeps its other settings.
    op.add_column("company_settings", sa.Column("design", sa.Text(), server_default="classic", nullable=False))
    op.add_column("company_settings", sa.Column("accent_color", sa.Text(), server_default="#073B4C", nullable=False))
    op.add_column("company_settings", sa.Column("logo", sa.LargeBinary(), nullable=True))
    op.add_column("company_settings", sa.Column("logo_type", sa.Text(), nullable=True))
    op.add_column("company_settings", sa.Column("logo_fingerprint", sa.Text(), nullable=True))

    if op.get_context().dialect.name == "postgresql":
        for table in TABLES:
            op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    with op.batch_alter_table("company_settings", table_kwargs={"sqlite_autoincrement": True}) as batch_op:
        for column in reversed(LOOK):
            batch_op.drop_column(column)
    for table in reversed(TABLES):
        op.drop_table(table)
