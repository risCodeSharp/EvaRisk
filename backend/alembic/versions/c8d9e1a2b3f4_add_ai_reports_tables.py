"""add ai_reports and ai_report_sections tables

Revision ID: c8d9e1a2b3f4
Revises: 6551b483c021
Create Date: 2026-12-05 21:08:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c8d9e1a2b3f4'
down_revision: Union[str, Sequence[str], None] = '6551b483c021'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create ai_reports and ai_report_sections tables."""
    op.create_table(
        'ai_reports',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('idea_id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('report_version', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('prompt_version', sa.String(length=40), nullable=False, server_default='v1.0'),
        sa.Column('model_name', sa.String(length=80), nullable=False, server_default='gemini-2.5-flash'),
        sa.Column('language', sa.String(length=40), nullable=False, server_default='English'),
        sa.Column('depth', sa.String(length=20), nullable=False, server_default='standard'),
        sa.Column('data_hash', sa.String(length=128), nullable=False),
        sa.Column('fact_pack_json', sa.Text(), nullable=False, server_default='{}'),
        sa.Column('report_json', sa.Text(), nullable=False, server_default='{}'),
        sa.Column('status', sa.String(length=32), nullable=False, server_default='pending'),
        sa.Column('input_tokens', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('output_tokens', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('thinking_tokens', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('estimated_cost_usd', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('estimated_cost_inr', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('duration_ms', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('retries', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('pdf_path', sa.String(length=500), nullable=True),
        sa.Column('error', sa.Text(), nullable=True),
        sa.Column('share_token', sa.String(length=64), nullable=True),
        sa.Column('is_shared', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column('generated_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['idea_id'], ['ideas.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_ai_reports_idea_id', 'ai_reports', ['idea_id'], unique=False)
    op.create_index('ix_ai_reports_user_id', 'ai_reports', ['user_id'], unique=False)
    op.create_index('ix_ai_reports_data_hash', 'ai_reports', ['data_hash'], unique=False)
    op.create_index('ix_ai_reports_status', 'ai_reports', ['status'], unique=False)
    op.create_index('ix_ai_reports_share_token', 'ai_reports', ['share_token'], unique=True)

    op.create_table(
        'ai_report_sections',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('ai_report_id', sa.Integer(), nullable=False),
        sa.Column('section_id', sa.String(length=64), nullable=False),
        sa.Column('chapter_number', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('call_index', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('status', sa.String(length=32), nullable=False, server_default='pending'),
        sa.Column('section_json', sa.Text(), nullable=True),
        sa.Column('validation_errors_json', sa.Text(), nullable=False, server_default='[]'),
        sa.Column('is_fallback', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column('model_name', sa.String(length=80), nullable=True),
        sa.Column('input_tokens', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('output_tokens', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('thinking_tokens', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('estimated_cost_usd', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('estimated_cost_inr', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('duration_ms', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('retries', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('fact_deps_json', sa.Text(), nullable=False, server_default='[]'),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['ai_report_id'], ['ai_reports.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_ai_report_sections_ai_report_id', 'ai_report_sections', ['ai_report_id'], unique=False)
    op.create_index('ix_ai_report_sections_section_id', 'ai_report_sections', ['section_id'], unique=False)


def downgrade() -> None:
    """Drop ai_report_sections and ai_reports tables."""
    op.drop_index('ix_ai_report_sections_section_id', table_name='ai_report_sections')
    op.drop_index('ix_ai_report_sections_ai_report_id', table_name='ai_report_sections')
    op.drop_table('ai_report_sections')
    op.drop_index('ix_ai_reports_share_token', table_name='ai_reports')
    op.drop_index('ix_ai_reports_status', table_name='ai_reports')
    op.drop_index('ix_ai_reports_data_hash', table_name='ai_reports')
    op.drop_index('ix_ai_reports_user_id', table_name='ai_reports')
    op.drop_index('ix_ai_reports_idea_id', table_name='ai_reports')
    op.drop_table('ai_reports')
