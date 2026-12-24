"""Row-level security on every table, as a second barrier on Supabase.

Supabase's public roles have no access to these tables. If someone gave them some
by mistake, this would still show them no rows, because there are no policies to
let them in. The app owns the tables, so it isn't held back.

SQLite has no such thing, so there's nothing to do there.

Revision ID: 0004
Revises: 0003
"""

from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

TABLES = ["organizations", "contacts", "deals", "activities", "stage_changes", "people", "alembic_version"]


def switch_security(action: str) -> None:
    if op.get_context().dialect.name != "postgresql":
        return
    for table in TABLES:
        # Neither Alembic nor SQLAlchemy has an operation for this, so it's written out.
        op.execute(f"ALTER TABLE {table} {action} ROW LEVEL SECURITY")


def upgrade() -> None:
    switch_security("ENABLE")


def downgrade() -> None:
    switch_security("DISABLE")
