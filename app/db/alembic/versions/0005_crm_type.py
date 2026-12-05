"""crm type of a tenant

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-06 10:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Existing tenants keep the generic REST CRM they use now.
    op.add_column(
        "tenants",
        sa.Column("crm_type", sa.String(length=40), server_default="generic_http", nullable=False),
    )
    op.add_column(
        "tenants",
        sa.Column(
            "crm_options",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default="{}",
            nullable=False,
        ),
    )
    op.add_column("tenants", sa.Column("crm_api_key_enc", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("tenants", "crm_api_key_enc")
    op.drop_column("tenants", "crm_options")
    op.drop_column("tenants", "crm_type")
