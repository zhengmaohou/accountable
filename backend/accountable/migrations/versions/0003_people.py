"""Who has signed in, and who added and last changed each record.

The columns are added in place. Rebuilding the tables would lose the count of ids
already used, so SQLite would give a deleted record's id to the next one.

Revision ID: 0003
Revises: 0002
"""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

TABLES = ["organizations", "contacts", "deals", "activities"]
COLUMNS = ["created_by", "updated_by"]


def upgrade() -> None:
    op.create_table(
        "people",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("email", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_people")),
    )
    for table in TABLES:
        for column in COLUMNS:
            person = sa.Column(column, sa.Text(), sa.ForeignKey("people.id"), nullable=True)
            op.add_column(table, person, inline_references=True)


def downgrade() -> None:
    for table in TABLES:
        with op.batch_alter_table(table, table_kwargs={"sqlite_autoincrement": True}) as batch_op:
            for column in COLUMNS:
                batch_op.drop_column(column)
    op.drop_table("people")
