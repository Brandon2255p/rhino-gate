"""What happens to a pull request, given its business's plan and its tier (docs/plan.md, "Behaviour by plan").
Pure: no IO, so every cell of the table is tested."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta

from .analysis.model import Tier


@dataclass(frozen=True)
class TaskSpec:
    kind: str  # task_kind
    priority: int
    title: str
    due_at: datetime | None


@dataclass(frozen=True)
class Outcome:
    status: str  # pr_status
    check_status: str  # in_progress | completed
    conclusion: str | None  # success | neutral | failure (None while in progress)
    title: str
    task: TaskSpec | None = None
    sla_due_at: datetime | None = None


def decide(
    *,
    plan: str | None,
    tier: Tier,
    is_draft: bool,
    sla_hours: int,
    number: int,
    repo: str,
    now: datetime,
    carried_approval: bool = False,
    headline: str = "",
) -> Outcome:
    ref = f"{repo}#{number}"

    if plan is None:
        task = (
            TaskSpec("critical", 0, f"Critical in unassigned repo {ref}: tell the customer", now + timedelta(hours=2))
            if tier == Tier.T4
            else None
        )
        return Outcome(
            "passed",
            "completed",
            "neutral",
            f"Advisory ({tier.label}): add this repository to a business in Rhino Gate",
            task,
        )

    if is_draft and tier >= Tier.T3:
        return Outcome(
            "passed", "completed", "neutral", f"Draft ({tier.label}): senior review starts when it's ready for review"
        )

    if plan == "scan":
        task = (
            TaskSpec("critical", 0, f"Critical finding on Scan plan {ref}: email the founder", now + timedelta(hours=4))
            if tier == Tier.T4
            else None
        )
        return Outcome("passed", "completed", "neutral", f"Advisory scan: {tier.label} risk", task)

    # guard and partner
    if tier == Tier.T4:
        return Outcome(
            "blocked",
            "completed",
            "failure",
            f"Blocked: {headline or 'critical problem found'}",
            TaskSpec("critical", 0, f"Critical: {ref} {headline}".strip(), now + timedelta(hours=2)),
        )
    if tier == Tier.T3:
        if carried_approval:
            return Outcome("approved", "completed", "success", "Approved earlier; the risky files haven't changed")
        due = now + timedelta(hours=sla_hours)
        return Outcome(
            "held",
            "in_progress",
            None,
            "Held for senior review",
            TaskSpec("review", 1, f"Review {ref}", due),
            sla_due_at=due,
        )
    if tier == Tier.T2:
        return Outcome(
            "passed",
            "completed",
            "success",
            "Safe to merge · senior review follows after merge",
            TaskSpec("post_merge_review", 2, f"Post-merge review {ref}", now + timedelta(days=3)),
        )
    return Outcome("passed", "completed", "success", f"Safe to merge ({tier.label} risk)")
