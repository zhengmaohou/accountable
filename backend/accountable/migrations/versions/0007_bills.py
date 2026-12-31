"""Bills from suppliers: the bills table, with a unique index on each supplier's bill numbers (BL3).

A bill's supplier is an organization, through a foreign key with no delete rule, so the
database too refuses to delete an organization that has bills (D4).

It adds no rows. Sample bills, and the supplier organizations they're from, only go into a
new database, or come from npm run seed (M1), so an existing database starts with an empty
Bills section.

On Postgres, the table gets row-level security with no policies, like every other.

Revision ID: 0007
Revises: 0006
"""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "bills",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("organization_id", sa.Integer(), nullable=False),
        sa.Column("number", sa.Text(), nullable=False),
        sa.Column("number_key", sa.Text(), nullable=False),
        sa.Column("bill_date", sa.Date(), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=False),
        sa.Column("amount_cents", sa.BigInteger(), nullable=False),
        sa.Column("tax_cents", sa.BigInteger(), nullable=False),
        sa.Column("category", sa.Text(), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("paid_on", sa.Date(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.Column("created_by", sa.Text(), nullable=True),
        sa.Column("updated_by", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(
            ["organization_id"], ["organizations.id"], name=op.f("fk_bills_organization_id_organizations")
        ),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], name=op.f("fk_bills_created_by_users")),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"], name=op.f("fk_bills_updated_by_users")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_bills")),
        sqlite_autoincrement=True,
    )
    op.create_index(op.f("ix_bills_created_by"), "bills", ["created_by"], unique=False)
    op.create_index(op.f("ix_bills_updated_by"), "bills", ["updated_by"], unique=False)
    op.create_index("ix_bills_organization_id_number_key", "bills", ["organization_id", "number_key"], unique=True)

    if op.get_context().dialect.name == "postgresql":
        op.execute("ALTER TABLE bills ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("bills")
