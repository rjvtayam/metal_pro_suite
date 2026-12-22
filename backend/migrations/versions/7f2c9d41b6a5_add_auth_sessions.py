"""add auth sessions for refresh rotation and logout revocation

Tier 3A: refresh tokens become bound to a server-side row so POST /auth/logout
can revoke a session immediately and a replayed pre-rotation token finds no
row. Existing stateless refresh tokens stop working at deploy (one forced
re-login, pre-launch).

Revision ID: 7f2c9d41b6a5
Revises: 55fd0f0a5993
Create Date: 2026-12-22 09:52:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '7f2c9d41b6a5'
down_revision: Union[str, None] = '55fd0f0a5993'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'auth_sessions',
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('refresh_token_hash', sa.String(length=64), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('revoked_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            'created_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.Column(
            'updated_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.Column('id', sa.UUID(), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(
        op.f('ix_auth_sessions_user_id'), 'auth_sessions', ['user_id'], unique=False
    )
    op.create_index(
        op.f('ix_auth_sessions_refresh_token_hash'),
        'auth_sessions',
        ['refresh_token_hash'],
        unique=True,
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(
        op.f('ix_auth_sessions_refresh_token_hash'), table_name='auth_sessions'
    )
    op.drop_index(op.f('ix_auth_sessions_user_id'), table_name='auth_sessions')
    op.drop_table('auth_sessions')
