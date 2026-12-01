"""How long a human review should take (docs/plan.md, "Reviewer side"). A starting formula: refit it from the
minutes reviewers record (reviews.minutes_spent) after ~50 reviews."""

from __future__ import annotations

import math

from .model import ChangedFile, Tier
from .rules import path_tier

AREAS = {
    "auth": ("auth", "login", "session", "middleware", "proxy", "permission", "role", "admin"),
    "payments": ("payment", "billing", "checkout", "stripe", "paystack", "payfast", "webhook"),
    "data": ("migration", "schema", ".sql", "supabase", "firestore", "db/"),
    "infra": (".tf", "infra", "terraform", "docker"),
    "ci": (".github/workflows",),
}


def estimate(files: list[ChangedFile], tier: Tier, ai_available: bool) -> int:
    if tier < Tier.T2:
        return 0
    minutes = 10
    risky = [f for f in files if path_tier(f.path)[0] >= Tier.T2]
    minutes += sum(f.additions + f.deletions for f in risky) // 20
    touched = {area for area, words in AREAS.items() for f in risky if any(w in f.path.lower() for w in words)}
    minutes += 5 * len(touched)
    if not ai_available:
        minutes += 10
    return minutes


def credits(minutes: int) -> int:
    """1 credit = 15 minutes."""
    return max(1, math.ceil(minutes / 15)) if minutes else 0
