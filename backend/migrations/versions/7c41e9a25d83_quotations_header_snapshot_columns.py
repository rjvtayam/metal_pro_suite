"""quotations: document header snapshot columns for Excel import/export

Adds the printed header block of the house quotation workbook as nullable
snapshot columns (Ref No, Attention, CC, lead time, payment, validity,
figure caption). All nullable — existing rows are unaffected.

Revision ID: 7c41e9a25d83
Revises: 22ebf89e437b
Create Date: 2026-12-07 10:04:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '7c41e9a25d83'
down_revision: Union[str, None] = '22ebf89e437b'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('quotations', sa.Column('client_ref_no', sa.String(60), nullable=True))
    op.add_column('quotations', sa.Column('client_attention', sa.String(120), nullable=True))
    op.add_column('quotations', sa.Column('client_cc', sa.String(120), nullable=True))
    op.add_column('quotations', sa.Column('lead_time_text', sa.String(200), nullable=True))
    op.add_column('quotations', sa.Column('payment_terms', sa.String(200), nullable=True))
    op.add_column('quotations', sa.Column('validity_terms', sa.String(300), nullable=True))
    op.add_column('quotations', sa.Column('figure_caption', sa.Text(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('quotations', 'figure_caption')
    op.drop_column('quotations', 'validity_terms')
    op.drop_column('quotations', 'payment_terms')
    op.drop_column('quotations', 'lead_time_text')
    op.drop_column('quotations', 'client_cc')
    op.drop_column('quotations', 'client_attention')
    op.drop_column('quotations', 'client_ref_no')
