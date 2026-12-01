"""Runs every check on a pull request and combines them into one Analysis. The tier is the highest floor any check
set: path rules, content patterns, scanners, the customer's config, and the AI. Nothing lowers it."""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path

from . import ai, effort, rules, scanners, tests_check
from .model import Analysis, ChangedFile, Finding, Reason, ToolRun
from .repo_config import RepoConfig

Scanner = Callable[[Path, set[str]], tuple[list[Finding], ToolRun]]
DEFAULT_SCANNERS: dict[str, Scanner] = {
    "gitleaks": scanners.gitleaks,
    "osv-scanner": scanners.osv_scanner,
    "opengrep": scanners.opengrep,
}


def analyse(
    files: list[ChangedFile],
    *,
    checkout: Path | None,
    config: RepoConfig,
    business: dict,
    knowledge: list[dict],
    title: str,
    ai_key: str | None = None,
    ai_model: str = "",
    scanner_set: dict[str, Scanner] | None = None,
    drafter: Callable[..., ai.Draft | None] = ai.draft,
) -> Analysis:
    reasons: list[Reason] = rules.path_reasons(files, config.raise_rules, config.ignore)
    findings: list[Finding] = rules.scan_patterns(files)
    tools: dict[str, ToolRun] = {"rules": ToolRun(ok=True, findings=len(findings))}

    changed = {f.path for f in files if f.status != "removed"}
    if checkout is not None:
        for name, run in (scanner_set if scanner_set is not None else DEFAULT_SCANNERS).items():
            try:
                found, result = run(checkout, changed)
            except Exception as e:  # noqa: BLE001 - one broken tool must not stop the review
                found, result = [], ToolRun(ok=False, error=f"{type(e).__name__}: {e}"[:500])
            findings += found
            tools[name] = result

    tests_summary, test_findings = tests_check.check(checkout, files)
    findings += test_findings
    tools["tests"] = ToolRun(
        ok=checkout is not None, findings=len(test_findings), error="" if checkout else "no checkout"
    )

    for problem in config.problems:
        findings.append(Finding(tool="config", tier=rules.Tier.T0, title=problem, severity="low"))

    reasons += [Reason(f.tool, f.tier, f.title, f.path) for f in findings if f.tier >= rules.Tier.T2]
    tier = rules.overall_tier(reasons, findings)

    result = Analysis(
        tier=tier,
        reasons=reasons,
        findings=findings,
        tools=tools,
        tests=tests_summary,
        files_changed=len(files),
        lines_changed=sum(f.additions + f.deletions for f in files),
    )

    # the AI only for changes a human may look at; T0-T1 aren't worth the tokens
    if tier >= rules.Tier.T2 and ai_key:
        d = drafter(ai_key, ai_model, business, knowledge, files, findings, title)
        tools["ai"] = ToolRun(
            ok=d is not None, findings=len(d.findings) if d else 0, error="" if d else "no usable reply"
        )
        if d is not None:
            result.ai_model, result.ai_draft, result.ai_summary = d.model, d.review_markdown, d.summary
            # the AI can hold a change for a human (T3) but never block one (T4): only rules and scanners do that
            for f in d.findings:
                f.tier = min(f.tier, rules.Tier.T3)
                f.severity = "high" if f.tier == rules.Tier.T3 else f.severity
            findings += d.findings
            ai_tier = min(d.tier, rules.Tier.T3)
            if ai_tier > tier:
                reasons.append(Reason("ai", ai_tier, d.summary or "the AI review rated it higher"))
            result.tier = rules.overall_tier(reasons, findings)

    result.effort_minutes = effort.estimate(files, result.tier, ai_available=result.ai_draft is not None)
    return result
