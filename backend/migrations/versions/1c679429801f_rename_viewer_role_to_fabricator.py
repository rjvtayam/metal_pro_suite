"""rename viewer role to fabricator

Revision ID: 1c679429801f
Revises: 7c0bfaec09a1
Create Date: 2026-12-14 11:57:53.687038

"""
from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = '1c679429801f'
down_revision: Union[str, None] = '7c0bfaec09a1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Migrate stored viewer role rows to fabricator."""
    op.execute("UPDATE users SET role = 'fabricator' WHERE role = 'viewer'")


def downgrade() -> None:
    """Revert fabricator role rows back to viewer."""
    op.execute("UPDATE users SET role = 'viewer' WHERE role = 'fabricator'")
