"""The alert emails: what staff and founders read in their inbox. Pure functions, no IO.

Titles, links and finding names only: never code, diffs or secret values. Same plain-English tone as report.py."""

from __future__ import annotations

from dataclasses import dataclass
from html import escape

from .report import when

COMPANY_LINE = "Rhino Gate · reg. no. 2026/208300/07 · Cape Town, South Africa · brandon@rhino-gate.com"

DECISION_WORDS = {
    "approve": ("approved", "You can merge it."),
    "approve_with_notes": ("approved, with notes", "You can merge it. The notes below are worth a look."),
    "request_changes": (
        "sent back with changes to make",
        "Make the changes below, push them, and it's reviewed again.",
    ),
}


FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"
CARD = f"max-width:560px;background:#fffcf6;border:1px solid #e3d5bf;border-radius:14px;font-family:{FONT}"
BAND = "height:6px;background:#9c3d24;border-radius:14px 14px 0 0;font-size:0;line-height:0"
LIST_CELL = "padding:0 32px 14px;font-size:15px;line-height:1.5;color:#2b1d14"
NOTES_BOX = (
    "background:#f4ecdf;border:1px solid #e3d5bf;border-radius:10px;padding:14px 16px;font-size:15px;"
    "line-height:1.55;color:#2b1d14;white-space:pre-wrap"
)


@dataclass(frozen=True)
class Email:
    subject: str
    html: str
    text: str


@dataclass(frozen=True)
class PullRef:
    """The pull request an alert is about."""

    repo: str
    number: int
    title: str
    business: str = ""

    @property
    def ref(self) -> str:
        return f"{self.repo}#{self.number}"


@dataclass(frozen=True)
class FindingLine:
    severity: str
    title: str
    where: str = ""


def _layout(
    portal: str, heading: str, paragraphs: list[str], button: tuple[str, str] | None, extra_html: str = ""
) -> str:
    """paragraphs are already-escaped HTML fragments."""
    body = "".join(
        f'<tr><td style="padding:0 32px 14px;font-size:16px;line-height:1.55;color:#2b1d14">{p}</td></tr>'
        for p in paragraphs
    )
    btn = ""
    if button:
        label, href = button
        btn = (
            '<tr><td style="padding:6px 32px 22px"><a href="' + escape(href, quote=True) + '" '
            'style="display:inline-block;background:#9c3d24;color:#fffcf6;text-decoration:none;font-weight:600;'
            f'font-size:16px;padding:13px 24px;border-radius:10px">{escape(label)}</a></td></tr>'
        )
    logo = escape(portal.rstrip("/") + "/apple-icon.png", quote=True)
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(heading)}</title></head>
<body style="margin:0;padding:0;background:#f4ecdf">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4ecdf"><tr>
<td align="center" style="padding:28px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="{CARD}">
<tr><td style="{BAND}">&nbsp;</td></tr>
<tr><td style="padding:24px 32px 6px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="vertical-align:middle">
<img src="{logo}" width="36" height="36" alt="" style="display:block;border-radius:8px"></td>
<td style="vertical-align:middle;padding-left:10px;font-size:18px;font-weight:700;color:#2b1d14">Rhino Gate</td>
</tr></table></td></tr>
<tr><td style="padding:14px 32px 10px;font-size:21px;font-weight:700;color:#2b1d14">{escape(heading)}</td></tr>
{body}{extra_html}{btn}
<tr><td style="padding:14px 32px 24px;border-top:1px solid #e3d5bf;font-size:12px;line-height:1.5;color:#66513f">
Findings are expert advice, not a guarantee that the code is secure.<br>{escape(COMPANY_LINE)}</td></tr>
</table></td></tr></table></body></html>
"""


def _text(heading: str, lines: list[str], link: str) -> str:
    return "\n\n".join([heading, *lines, f"Open: {link}", "--", COMPANY_LINE]) + "\n"


def _pr_line(pr: PullRef) -> str:
    biz = f" ({pr.business})" if pr.business else ""
    return f"{pr.ref}{biz}: {pr.title}"


def _pr_html(pr: PullRef) -> str:
    biz = f" · {escape(pr.business)}" if pr.business else ""
    return f"<strong>{escape(pr.title)}</strong><br><span style='color:#66513f'>{escape(pr.ref)}{biz}</span>"


def _findings_html(findings: list[FindingLine]) -> str:
    if not findings:
        return ""
    rows = "".join(
        f"<li style='margin:0 0 6px'><strong>{escape(f.severity.capitalize())}</strong>: {escape(f.title)}"
        + (f" <span style='color:#66513f'>({escape(f.where)})</span>" if f.where else "")
        + "</li>"
        for f in findings[:8]
    )
    return f'<tr><td style="{LIST_CELL}"><ul style="margin:0;padding-left:20px">{rows}</ul></td></tr>'


def _findings_text(findings: list[FindingLine]) -> list[str]:
    return [f"- {f.severity.capitalize()}: {f.title}" + (f" ({f.where})" if f.where else "") for f in findings[:8]]


# to staff


def staff_held(
    portal: str, pr: PullRef, *, tier: str, headline: str, due, effort_minutes: int | None, link: str
) -> Email:
    due_s = when(due) if due else "no deadline"
    effort = f" · about {effort_minutes} min" if effort_minutes else ""
    heading = f"Held for your review: {pr.ref}"
    why = headline or f"{tier} risk"
    return Email(
        subject=f"[Rhino Gate] Review {pr.ref} by {due_s}",
        html=_layout(
            portal,
            heading,
            [_pr_html(pr), f"Why: {escape(why)}", f"Due {escape(due_s)}{escape(effort)}."],
            ("Open the review", link),
        ),
        text=_text(heading, [_pr_line(pr), f"Why: {why}", f"Due {due_s}{effort}."], link),
    )


def staff_critical(
    portal: str, pr: PullRef, *, headline: str, blocked: bool, findings: list[FindingLine], link: str
) -> Email:
    state = "Blocked" if blocked else "Critical finding (not blocked: Scan plan or repo not in a business)"
    heading = f"Critical: {pr.ref}"
    return Email(
        subject=f"[Rhino Gate] CRITICAL {pr.ref}: {headline or 'stop the line'}",
        html=_layout(
            portal,
            heading,
            [_pr_html(pr), escape(state) + ". The founder has been emailed too."],
            ("Open it", link),
            _findings_html(findings),
        ),
        text=_text(
            heading, [_pr_line(pr), state + ". The founder has been emailed too.", *_findings_text(findings)], link
        ),
    )


def staff_merged_while_held(portal: str, pr: PullRef, *, status_before: str, link: str) -> Email:
    heading = f"Merged while {status_before}: {pr.ref}"
    lines = ["It was merged before your decision. Review it now and tell the founder if anything needs fixing."]
    return Email(
        subject=f"[Rhino Gate] Merged while {status_before}: {pr.ref}",
        html=_layout(portal, heading, [_pr_html(pr), *map(escape, lines)], ("Open the review", link)),
        text=_text(heading, [_pr_line(pr), *lines], link),
    )


def staff_due_soon(portal: str, pr: PullRef, *, due, releases: bool, link: str) -> Email:
    after = "the hold is released and the review moves to after merge" if releases else "it stays held"
    heading = f"Due {when(due)}: {pr.ref}"
    lines = [f"The review window ends {when(due)}. After that, {after}."]
    return Email(
        subject=f"[Rhino Gate] Due within the hour: {pr.ref}",
        html=_layout(portal, heading, [_pr_html(pr), *map(escape, lines)], ("Open the review", link)),
        text=_text(heading, [_pr_line(pr), *lines], link),
    )


def staff_released(portal: str, pr: PullRef, *, link: str) -> Email:
    heading = f"Released unreviewed: {pr.ref}"
    lines = [
        "The review window passed, so the hold was released and the founder can merge. The review task stays open."
    ]
    return Email(
        subject=f"[Rhino Gate] Released after the window: {pr.ref}",
        html=_layout(portal, heading, [_pr_html(pr), *map(escape, lines)], ("Open the review", link)),
        text=_text(heading, [_pr_line(pr), *lines], link),
    )


# to founders


def founder_critical(portal: str, pr: PullRef, *, blocked: bool, findings: list[FindingLine], link: str) -> Email:
    heading = "We found a critical problem in a change"
    first = (
        "Rhino Gate stopped this change from merging because it has a critical problem."
        if blocked
        else "This change has a critical problem. Please don't merge it until it's fixed."
    )
    lines = [
        first,
        "Brandon has been told and will be in touch. Each problem has a fix prompt you can paste into your AI tool.",
    ]
    return Email(
        subject=f"Rhino Gate: critical problem in {pr.ref}",
        html=_layout(
            portal,
            heading,
            [_pr_html(pr), *map(escape, lines)],
            ("See the problems and fixes", link),
            _findings_html(findings),
        ),
        text=_text(heading, [_pr_line(pr), *lines, *_findings_text(findings)], link),
    )


def founder_decision(portal: str, pr: PullRef, *, decision: str, reviewer: str, body: str, link: str) -> Email:
    verb, next_step = DECISION_WORDS[decision]
    heading = f"Your change was {verb}"
    lines = [f"{reviewer} reviewed it. {next_step}"]
    notes = ""
    if body.strip():
        notes = (
            f'<tr><td style="padding:0 32px 16px"><div style="{NOTES_BOX}">'
            f"{escape(body.strip()[:4000])}</div></td></tr>"
        )
    return Email(
        subject=f"Rhino Gate: {pr.ref} {verb}",
        html=_layout(portal, heading, [_pr_html(pr), *map(escape, lines)], ("Open in Rhino Gate", link), notes),
        text=_text(heading, [_pr_line(pr), *lines, body.strip()[:4000]], link),
    )


def invite(portal: str, *, account: str, inviter: str, role: str, expires, link: str) -> Email:
    heading = f"{inviter} invited you to {account} on Rhino Gate"
    what = (
        "As an owner you can connect GitHub, manage the team and see every review."
        if role == "owner"
        else "You'll see the account's businesses, their pull requests and the senior reviews, and can add context."
    )
    lines = [
        "Rhino Gate is the senior human review of the account's AI-written code.",
        what,
        f"Sign in with this email address to join. The invite works until {when(expires)}.",
    ]
    return Email(
        subject=f"{inviter} invited you to {account} on Rhino Gate",
        html=_layout(portal, heading, [escape(x) for x in lines], ("Join the team", link)),
        text=_text(heading, lines, link),
    )


def staff_invite(portal: str, *, inviter: str, role: str, expires, link: str) -> Email:
    """expires: None when they already sign in to Rhino Gate (staff now), else the last day to sign in."""
    what = (
        "As a lead you see every customer, the whole task board, and manage the staff."
        if role == "lead"
        else "As a reviewer you see the customers assigned to you: their pull requests, code and review tasks."
    )
    how = (
        "Sign in with this email address to find the task board."
        if expires is None
        else f"Sign in with this email address before {when(expires)} to join."
    )
    lines = [
        f"{inviter} added you to the Rhino Gate staff as a {'lead' if role == 'lead' else 'reviewer'}.",
        what,
        how,
        "Customers trust us with their code: keep what you see to the review.",
    ]
    heading = "You're on the Rhino Gate staff"
    return Email(
        subject=f"{inviter} added you to the Rhino Gate staff",
        html=_layout(portal, heading, [escape(x) for x in lines], ("Open the task board", link)),
        text=_text(heading, lines, link),
    )


__all__ = [
    "invite",
    "staff_invite",
    "Email",
    "FindingLine",
    "PullRef",
    "founder_critical",
    "founder_decision",
    "staff_critical",
    "staff_due_soon",
    "staff_held",
    "staff_merged_while_held",
    "staff_released",
]
