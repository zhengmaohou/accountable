"""The opening balance the cash flow starts from, and its date (B22).

Two blank columns on the settings' one row, with its other settings left as they were. A
database that already exists has no opening balance until someone enters one (B13).

Revision ID: 0010
Revises: 0009
"""

import sqlalchemy as sa
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Added one by one, which SQLite can do without rebuilding the table.
    op.add_column("company_settings", sa.Column("opening_balance_cents", sa.BigInteger(), nullable=True))
    op.add_column("company_settings", sa.Column("opening_balance_on", sa.Date(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("company_settings", table_kwargs={"sqlite_autoincrement": True}) as batch_op:
        batch_op.drop_column("opening_balance_on")
        batch_op.drop_column("opening_balance_cents")
