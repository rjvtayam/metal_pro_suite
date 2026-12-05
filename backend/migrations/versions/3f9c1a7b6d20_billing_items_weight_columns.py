"""billing_items: per-group weight (%) columns to match sample 3

The progress/final billing matrix (progress-final-billing-metalpro.html) shows a
"Weight (%)" column inside each of the THIS PERIOD, PREVIOUS and TODATE groups —
not only under CONTRACT. This adds the three missing snapshots.

Revision ID: 3f9c1a7b6d20
Revises: 2a7f5c91992f
Create Date: 2026-11-24 10:05:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '3f9c1a7b6d20'
down_revision: Union[str, None] = '2a7f5c91992f'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # server_default backfills existing rows; the ORM default drives new ones.
    op.add_column(
        'billing_items',
        sa.Column(
            'period_weight_percent',
            sa.Numeric(precision=6, scale=2),
            nullable=False,
            server_default=sa.text('0'),
        ),
    )
    op.add_column(
        'billing_items',
        sa.Column(
            'prev_weight_percent',
            sa.Numeric(precision=6, scale=2),
            nullable=False,
            server_default=sa.text('0'),
        ),
    )
    op.add_column(
        'billing_items',
        sa.Column(
            'todate_weight_percent',
            sa.Numeric(precision=6, scale=2),
            nullable=False,
            server_default=sa.text('0'),
        ),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('billing_items', 'todate_weight_percent')
    op.drop_column('billing_items', 'prev_weight_percent')
    op.drop_column('billing_items', 'period_weight_percent')
