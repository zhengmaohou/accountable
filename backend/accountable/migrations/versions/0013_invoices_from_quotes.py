"""Invoices made from quotes (V32 to V38): the quote each was made from, with its number and tax
rate, all blank in every database that already exists, as no invoice is linked by guesswork (V38).

A unique index lets a quote have one invoice (V33). Adding the foreign key makes SQLite rebuild
the table, with every row and its ids kept as they were. No table is added, so row-level
security is as it was.

Revision ID: 0013
Revises: 0012
"""

import sqlalchemy as sa
from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None

FOREIGN_KEY = "fk_invoices_quote_id_quotes"
INDEX = "ix_invoices_quote_id"


def upgrade() -> None:
    # The rebuild has to be told again to keep the table's ids, as 0003's are.
    with op.batch_alter_table("invoices", table_kwargs={"sqlite_autoincrement": True}) as batch_op:
        batch_op.add_column(sa.Column("quote_id", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("quote_number", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("quote_tax_rate", sa.Integer(), nullable=True))
        batch_op.create_foreign_key(op.f(FOREIGN_KEY), "quotes", ["quote_id"], ["id"])
        batch_op.create_index(INDEX, ["quote_id"], unique=True)


def downgrade() -> None:
    with op.batch_alter_table("invoices", table_kwargs={"sqlite_autoincrement": True}) as batch_op:
        batch_op.drop_index(INDEX)
        batch_op.drop_constraint(op.f(FOREIGN_KEY), type_="foreignkey")
        batch_op.drop_column("quote_tax_rate")
        batch_op.drop_column("quote_number")
        batch_op.drop_column("quote_id")
