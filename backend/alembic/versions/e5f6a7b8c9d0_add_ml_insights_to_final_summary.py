"""add ml_insights_json to final_summaries

Revision ID: e5f6a7b8c9d0
Revises: d4e5f6a7b8c9
Create Date: 2026-12-06 14:40:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e5f6a7b8c9d0'
down_revision: Union[str, Sequence[str], None] = 'd4e5f6a7b8c9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if 'final_summaries' in set(insp.get_table_names()):
        cols = {c['name'] for c in insp.get_columns('final_summaries')}
        if 'ml_insights_json' not in cols:
            op.add_column('final_summaries', sa.Column('ml_insights_json', sa.Text(), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if 'final_summaries' in set(insp.get_table_names()):
        cols = {c['name'] for c in insp.get_columns('final_summaries')}
        if 'ml_insights_json' in cols:
            op.drop_column('final_summaries', 'ml_insights_json')
