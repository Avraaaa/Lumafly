"""Expand variance_scores.tier CHECK constraint to include directional tier values.

Old values: safe | opportunity | critical
New values: safe | overpriced | critical_overpriced | underpriced | critical_underpriced | low_confidence

Revision ID: 20260529_0005
Revises: 20260527_0004
Create Date: 2026-05-29
"""

from alembic import op

revision = "20260529_0005"
down_revision = "20260527_0004"
branch_labels = None
depends_on = None

NEW_TIERS = "('safe', 'overpriced', 'critical_overpriced', 'underpriced', 'critical_underpriced', 'low_confidence')"
OLD_TIERS = "('safe', 'opportunity', 'critical')"


def upgrade() -> None:
    # 1. Drop the old CHECK constraint first
    op.execute("ALTER TABLE variance_scores DROP CONSTRAINT IF EXISTS variance_scores_tier_check")
    # 2. Migrate stale rows with old tier values BEFORE adding new constraint
    #    opportunity → overpriced (generic "needs action" but direction unknown → default overpriced)
    #    critical    → critical_overpriced (same conservative default)
    op.execute("UPDATE variance_scores SET tier = 'overpriced' WHERE tier = 'opportunity'")
    op.execute("UPDATE variance_scores SET tier = 'critical_overpriced' WHERE tier = 'critical'")
    # Catch any other unexpected values
    op.execute(
        "UPDATE variance_scores SET tier = 'safe' WHERE tier NOT IN "
        "('safe', 'overpriced', 'critical_overpriced', 'underpriced', 'critical_underpriced', 'low_confidence')"
    )
    # 3. Add expanded constraint now that all rows conform
    op.execute(
        f"ALTER TABLE variance_scores ADD CONSTRAINT variance_scores_tier_check "
        f"CHECK (tier IN {NEW_TIERS})"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE variance_scores DROP CONSTRAINT IF EXISTS variance_scores_tier_check")
    # Collapse directional tiers back to the three old values before restoring constraint
    op.execute("UPDATE variance_scores SET tier = 'critical' WHERE tier IN ('critical_overpriced', 'critical_underpriced')")
    op.execute("UPDATE variance_scores SET tier = 'opportunity' WHERE tier IN ('overpriced', 'underpriced', 'low_confidence')")
    op.execute(
        f"ALTER TABLE variance_scores ADD CONSTRAINT variance_scores_tier_check "
        f"CHECK (tier IN {OLD_TIERS})"
    )
