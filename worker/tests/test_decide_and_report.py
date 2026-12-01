from datetime import UTC, datetime, timedelta

import pytest

from rhino_gate_worker.analysis.model import Analysis, Finding, Reason, Tier, ToolRun
from rhino_gate_worker.decide import decide
from rhino_gate_worker.report import MARKER, check_output, decision_comment, summary_comment

NOW = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)


def d(plan, tier, draft=False, carried=False):
    return decide(
        plan=plan,
        tier=tier,
        is_draft=draft,
        sla_hours=8,
        number=7,
        repo="acme/app",
        now=NOW,
        carried_approval=carried,
        headline="Secret in code",
    )


@pytest.mark.parametrize("plan", ["guard", "partner"])
def test_paid_plans(plan):
    assert d(plan, Tier.T0).conclusion == "success" and d(plan, Tier.T0).task is None
    assert d(plan, Tier.T1).status == "passed"
    t2 = d(plan, Tier.T2)
    assert t2.conclusion == "success" and t2.task.kind == "post_merge_review"
    t3 = d(plan, Tier.T3)
    assert t3.status == "held" and t3.check_status == "in_progress" and t3.conclusion is None
    assert t3.task.kind == "review" and t3.sla_due_at == NOW + timedelta(hours=8) == t3.task.due_at
    t4 = d(plan, Tier.T4)
    assert t4.status == "blocked" and t4.conclusion == "failure" and t4.task.priority == 0
    assert "Secret in code" in t4.title


def test_scan_plan_never_blocks():
    for tier in Tier:
        out = d("scan", tier)
        assert out.conclusion == "neutral" and out.status == "passed"
    assert d("scan", Tier.T4).task.kind == "critical"
    assert d("scan", Tier.T3).task is None


def test_unassigned_repo_is_advisory():
    out = d(None, Tier.T3)
    assert out.conclusion == "neutral" and "add this repository to a business" in out.title


def test_drafts_are_never_held():
    out = d("guard", Tier.T3, draft=True)
    assert out.status == "passed" and out.conclusion == "neutral" and out.task is None
    assert d("guard", Tier.T2, draft=True).task.kind == "post_merge_review"


def test_approval_carries_when_risky_files_unchanged():
    out = d("guard", Tier.T3, carried=True)
    assert out.status == "approved" and out.conclusion == "success" and out.task is None
    # but never past a critical finding
    assert d("guard", Tier.T4, carried=True).status == "blocked"


def analysis(**kw):
    base = dict(
        tier=Tier.T3,
        files_changed=2,
        lines_changed=30,
        reasons=[Reason("path", Tier.T3, "payments", "app/api/webhooks/stripe/route.ts")],
        findings=[
            Finding(
                "rules",
                Tier.T4,
                "A webhook signature check was removed",
                "detail",
                "app/api/webhooks/stripe/route.ts",
                4,
                "x",
                "Restore the check.",
            ),
            Finding("tests", Tier.T1, "No tests | at all", severity="medium", fix_prompt="Add tests."),
            Finding("ai", Tier.T0, "noise", severity="info"),
        ],
        tools={"rules": ToolRun(True), "gitleaks": ToolRun(False, error="not installed")},
    )
    return Analysis(**(base | kw))


def test_summary_comment():
    out = d("guard", Tier.T3)
    text = summary_comment(analysis(), out, "https://rhino-gate.com/app/pulls/1")
    assert text.startswith(MARKER)
    assert "expected by Tue 01 Dec, 20:00 SAST" in text  # 10:00 UTC + 8h = 18:00 UTC, shown in SAST (UTC+2)
    assert text.index("Critical") < text.index("Medium")  # most severe first
    assert "No tests \\| at all" in text  # pipes escaped in the table
    assert "noise" not in text  # info hidden
    assert "```text\nRestore the check.\n```" in text
    assert "Not run this time: gitleaks" in text
    assert "not a guarantee" in text


def test_clean_comment_and_check_output():
    clean = analysis(tier=Tier.T0, findings=[], reasons=[])
    out = d("guard", Tier.T0)
    assert "Nothing to fix" in summary_comment(clean, out)
    assert check_output(clean, out)["summary"].endswith("Nothing to fix.")


def test_decision_comment():
    text = decision_comment("request_changes", "Restore the signature check.", "Brandon Piner")
    assert "Changes requested" in text and "Brandon Piner" in text
