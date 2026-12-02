"""What the founder reads on GitHub: the summary comment and the check run's text. Pure functions.

Plain English, no fear-mongering, never "guaranteed secure" (docs/plan.md, "What the customer sees")."""

from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

from .analysis.model import Analysis, Finding
from .decide import Outcome

MARKER = "<!-- rhino-gate:summary -->"
TZ = ZoneInfo("Africa/Johannesburg")
SEVERITY_ORDER = {"critical": 0, "high": 1, "medium": 2, "low": 3, "info": 4}
FOOTER = (
    "<sub>Rhino Gate: senior review of AI-written code. Findings are expert advice, not a guarantee that the "
    "code is secure. Your code is read only to review it, under NDA. "
    "Questions: brandon@rhino-gate.com · Rhino Gate, reg. no. 2026/208300/07</sub>"
)


def _where(f: Finding) -> str:
    if not f.path:
        return ""
    return f"`{f.path}:{f.line}`" if f.line else f"`{f.path}`"


def _cell(text: str) -> str:
    return text.replace("|", "\\|").replace("\n", " ")


def visible(findings: list[Finding]) -> list[Finding]:
    """Findings worth showing, most severe first, without duplicates of the same problem in the same place."""
    seen, out = set(), []
    for f in sorted(findings, key=lambda f: (SEVERITY_ORDER.get(f.severity, 9), f.path, f.line or 0)):
        key = (f.title.lower(), f.path)
        if key in seen or f.severity == "info":
            continue
        seen.add(key)
        out.append(f)
    return out


def headline(analysis: Analysis) -> str:
    top = visible(analysis.findings)
    return top[0].title if top else ""


def when(dt: datetime | None) -> str:
    return dt.astimezone(TZ).strftime("%a %d %b, %H:%M SAST") if dt else ""


def status_line(outcome: Outcome) -> str:
    if outcome.status == "held" and outcome.sla_due_at:
        return f"Held for senior review · expected by {when(outcome.sla_due_at)}"
    return outcome.title


def summary_comment(analysis: Analysis, outcome: Outcome, portal_url: str = "") -> str:
    found = visible(analysis.findings)
    lines = [
        MARKER,
        f"### Rhino Gate: {status_line(outcome)}",
        "",
        f"**Risk: {analysis.tier.label} ({analysis.tier.db.upper()})** · "
        f"{analysis.files_changed} file(s), {analysis.lines_changed} line(s) changed",
        "",
    ]
    if analysis.ai_summary:
        lines += [analysis.ai_summary, ""]
    if outcome.status == "held":
        lines += [
            "A senior engineer will review the risky parts of this change. Everyday changes in other pull "
            "requests keep merging as normal.",
            "",
        ]
    if outcome.status == "blocked":
        lines += [
            "**Fix the critical problem below before merging.** If a secret was committed, treat it as "
            "leaked: rotate it, don't just delete it.",
            "",
        ]
    if found:
        lines += ["| Severity | Finding | Where |", "|---|---|---|"]
        lines += [f"| {f.severity.title()} | {_cell(f.title)} | {_where(f)} |" for f in found[:15]]
        if len(found) > 15:
            lines.append(f"| | …and {len(found) - 15} more | |")
        lines.append("")
        prompts = [f for f in found if f.fix_prompt][:10]
        if prompts:
            lines += ["<details><summary>Fix prompts to paste into your AI tool</summary>", ""]
            for i, f in enumerate(prompts, 1):
                place = f" in {_where(f)}" if f.path else ""
                lines += [f"**{i}. {f.title}**{place}", "", "```text", f.fix_prompt.strip(), "```", ""]
            lines += ["</details>", ""]
    else:
        lines += ["Nothing to fix in this change.", ""]
    risky = [r for r in analysis.reasons if r.tier == analysis.tier and r.tier.value >= 2][:8]
    if risky:
        lines += ["<details><summary>Why this risk level</summary>", ""]
        lines += [f"- {('`' + r.path + '`: ') if r.path else ''}{r.reason}" for r in risky]
        lines += ["", "</details>", ""]
    skipped = [name for name, run in analysis.tools.items() if not run.ok and run.error != "no checkout"]
    if skipped:
        lines += [f"<sub>Not run this time: {', '.join(skipped)}.</sub>", ""]
    if portal_url:
        lines += [f"<sub>[Open in Rhino Gate]({portal_url})</sub>"]
    lines.append(FOOTER)
    return "\n".join(lines)


def check_output(analysis: Analysis, outcome: Outcome) -> dict:
    found = visible(analysis.findings)
    summary = f"Risk: {analysis.tier.label} ({analysis.tier.db.upper()}). "
    summary += f"{len(found)} finding(s)." if found else "Nothing to fix."
    text = "\n".join(f"- **{f.severity.title()}** {f.title} {_where(f)}" for f in found[:30])
    return {"title": status_line(outcome)[:240], "summary": summary, "text": text or "No findings."}


def decision_comment(decision: str, body: str, reviewer: str) -> str:
    title = {
        "approve": "Approved",
        "request_changes": "Changes requested",
        "approve_with_notes": "Approved with notes",
    }.get(decision, decision)
    lines = [f"### Rhino Gate review: {title}", ""]
    if body.strip():
        lines += [body.strip(), ""]
    lines += [f"<sub>Reviewed by {reviewer}.</sub>", FOOTER]
    return "\n".join(lines)
