"""sync missing operating_expenses table and columns for postgresql

Revision ID: d4e5f6a7b8c9
Revises: c8d9e1a2b3f4
Create Date: 2026-12-06 13:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd4e5f6a7b8c9'
down_revision: Union[str, Sequence[str], None] = 'c8d9e1a2b3f4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _existing_cols(insp, table: str) -> set[str]:
    return {c["name"] for c in insp.get_columns(table)}


def _add_if_missing(insp, table: str, column: sa.Column) -> None:
    if column.name not in _existing_cols(insp, table):
        op.add_column(table, column)


def upgrade() -> None:
    """Create operating_expenses and add columns previously only patched for SQLite."""
    bind = op.get_bind()
    insp = sa.inspect(bind)
    tables = set(insp.get_table_names())

    if 'operating_expenses' not in tables:
        op.create_table(
            'operating_expenses',
            sa.Column('id', sa.Integer(), nullable=False),
            sa.Column('idea_id', sa.Integer(), nullable=False),
            sa.Column('category', sa.String(length=32), nullable=False),
            sa.Column('name', sa.String(length=120), nullable=False),
            sa.Column('quantity', sa.Integer(), nullable=False, server_default='1'),
            sa.Column('unit_cost', sa.Float(), nullable=False, server_default='0'),
            sa.Column('requirement', sa.String(length=240), nullable=True),
            sa.ForeignKeyConstraint(['idea_id'], ['ideas.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id'),
        )
        op.create_index('ix_operating_expenses_idea_id', 'operating_expenses', ['idea_id'], unique=False)

    if 'offers' in tables:
        _add_if_missing(insp, 'offers', sa.Column('price_max', sa.Float(), nullable=True))

    if 'pricing_plans' in tables:
        _add_if_missing(insp, 'pricing_plans', sa.Column('pricing_model', sa.String(length=32), nullable=True))
        _add_if_missing(insp, 'pricing_plans', sa.Column('model_extras', sa.JSON(), nullable=True))

    if 'tests' in tables:
        _add_if_missing(insp, 'tests', sa.Column('version', sa.Integer(), nullable=False, server_default='1'))
        if 'seller_token' not in _existing_cols(insp, 'tests'):
            op.add_column('tests', sa.Column('seller_token', sa.String(length=64), nullable=True))
            op.create_index('ix_tests_seller_token', 'tests', ['seller_token'], unique=True)
        _add_if_missing(insp, 'tests', sa.Column('language', sa.String(length=40), nullable=False, server_default='English'))
        _add_if_missing(insp, 'tests', sa.Column('target_responses', sa.Integer(), nullable=False, server_default='30'))

    if 'test_questions' in tables:
        _add_if_missing(insp, 'test_questions', sa.Column('required', sa.Boolean(), nullable=False, server_default=sa.true()))
        _add_if_missing(insp, 'test_questions', sa.Column('purpose', sa.String(length=30), nullable=False, server_default='survey'))
        _add_if_missing(insp, 'test_questions', sa.Column('positive_options_json', sa.Text(), nullable=False, server_default='[]'))
        _add_if_missing(insp, 'test_questions', sa.Column('screen_out', sa.Boolean(), nullable=False, server_default=sa.false()))
        _add_if_missing(insp, 'test_questions', sa.Column('allow_other', sa.Boolean(), nullable=False, server_default=sa.false()))
        _add_if_missing(insp, 'test_questions', sa.Column('helper_text', sa.String(length=240), nullable=True))

    if 'test_responses' in tables:
        _add_if_missing(insp, 'test_responses', sa.Column('contact', sa.String(length=200), nullable=True))
        _add_if_missing(insp, 'test_responses', sa.Column('source', sa.String(length=40), nullable=False, server_default='direct'))
        _add_if_missing(insp, 'test_responses', sa.Column('side', sa.String(length=20), nullable=False, server_default='buyer'))
        _add_if_missing(insp, 'test_responses', sa.Column('is_friend', sa.Boolean(), nullable=False, server_default=sa.false()))
        _add_if_missing(insp, 'test_responses', sa.Column('screened_out', sa.Boolean(), nullable=False, server_default=sa.false()))
        _add_if_missing(insp, 'test_responses', sa.Column('duration_seconds', sa.Integer(), nullable=True))
        _add_if_missing(insp, 'test_responses', sa.Column('is_spam', sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    """Revert PostgreSQL schema sync migration."""
    bind = op.get_bind()
    insp = sa.inspect(bind)
    tables = set(insp.get_table_names())

    if 'test_responses' in tables:
        cols = _existing_cols(insp, 'test_responses')
        for c in ('is_spam', 'duration_seconds', 'screened_out', 'is_friend', 'side', 'source', 'contact'):
            if c in cols:
                op.drop_column('test_responses', c)

    if 'test_questions' in tables:
        cols = _existing_cols(insp, 'test_questions')
        for c in ('helper_text', 'allow_other', 'screen_out', 'positive_options_json', 'purpose', 'required'):
            if c in cols:
                op.drop_column('test_questions', c)

    if 'tests' in tables:
        idxs = {idx['name'] for idx in insp.get_indexes('tests')}
        if 'ix_tests_seller_token' in idxs:
            op.drop_index('ix_tests_seller_token', table_name='tests')
        cols = _existing_cols(insp, 'tests')
        for c in ('target_responses', 'language', 'seller_token', 'version'):
            if c in cols:
                op.drop_column('tests', c)

    if 'pricing_plans' in tables:
        cols = _existing_cols(insp, 'pricing_plans')
        for c in ('model_extras', 'pricing_model'):
            if c in cols:
                op.drop_column('pricing_plans', c)

    if 'offers' in tables and 'price_max' in _existing_cols(insp, 'offers'):
        op.drop_column('offers', 'price_max')

    if 'operating_expenses' in tables:
        idxs = {idx['name'] for idx in insp.get_indexes('operating_expenses')}
        if 'ix_operating_expenses_idea_id' in idxs:
            op.drop_index('ix_operating_expenses_idea_id', table_name='operating_expenses')
        op.drop_table('operating_expenses')
