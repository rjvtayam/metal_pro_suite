"""projects: cover_media_id display picture

Adds a nullable FK to media for the project's display picture — uploaded
from the Create Project form and rendered on the Overview tab. Nullable so
existing projects are unaffected; no backfill.

Revision ID: 4d8e1c6b9f27
Revises: 7c41e9a25d83
Create Date: 2026-12-09 10:40:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = '4d8e1c6b9f27'
down_revision: Union[str, None] = '7c41e9a25d83'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        'projects',
        sa.Column('cover_media_id', postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        'fk_projects_cover_media_id',
        'projects',
        'media',
        ['cover_media_id'],
        ['id'],
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint('fk_projects_cover_media_id', 'projects', type_='foreignkey')
    op.drop_column('projects', 'cover_media_id')
