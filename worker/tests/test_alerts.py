"""The alert emails (pure) and the Resend client."""

from __future__ import annotations

import json
from datetime import UTC, datetime

import httpx
import pytest

from rhino_gate_worker import alerts
from rhino_gate_worker.mailer import MailError, ResendMailer

PR = alerts.PullRef("cara/shop", 7, "Add <script> to login", "Shop & Co")
PORTAL = "https://app.rhino-gate.com"


def test_staff_held_has_the_deadline_link_and_escapes_titles():
    due = datetime(2026, 12, 3, 8, 0, tzinfo=UTC)
    email = alerts.staff_held(
        PORTAL, PR, tier="High", headline="Sign-in code changed", due=due, effort_minutes=20, link=f"{PORTAL}/admin/x"
    )
    assert email.subject == "[Rhino Gate] Review cara/shop#7 by Thu 03 Dec, 10:00 SAST"
    assert "Add &lt;script&gt; to login" in email.html and "Shop &amp; Co" in email.html
    assert "<script>" not in email.html
    assert f'href="{PORTAL}/admin/x"' in email.html and f"Open: {PORTAL}/admin/x" in email.text
    assert "about 20 min" in email.text and "2026/208300/07" in email.text


@pytest.mark.parametrize(
    ("decision", "words"),
    [("approve", "approved"), ("approve_with_notes", "approved, with notes"), ("request_changes", "changes to make")],
)
def test_founder_decision_wording(decision, words):
    email = alerts.founder_decision(PORTAL, PR, decision=decision, reviewer="Brandon Piner", body="", link="l")
    assert words in email.subject and "Brandon Piner reviewed it." in email.text


def test_founder_critical_lists_findings_without_code():
    findings = [alerts.FindingLine("critical", "A secret key is committed", "config.ts:3")]
    email = alerts.founder_critical(PORTAL, PR, blocked=True, findings=findings, link="l")
    assert "Critical</strong>: A secret key is committed" in email.html
    assert "- Critical: A secret key is committed (config.ts:3)" in email.text
    assert "stopped this change from merging" in email.text


def test_resend_mailer_sends_with_an_idempotency_key():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"], seen["headers"], seen["body"] = str(request.url), request.headers, json.loads(request.content)
        return httpx.Response(200, json={"id": "re_123"})

    client = httpx.Client(transport=httpx.MockTransport(handler))
    mailer = ResendMailer("re_key", "Rhino Gate <alerts@rhino-gate.com>", client)
    assert mailer.send(to=["a@b.co"], subject="s", html="<p>h</p>", text="t", idempotency_key="held:1") == "re_123"
    assert seen["url"] == "https://api.resend.com/emails"
    assert seen["headers"]["authorization"] == "Bearer re_key" and seen["headers"]["idempotency-key"] == "held:1"
    assert seen["body"] == {
        "from": "Rhino Gate <alerts@rhino-gate.com>",
        "to": ["a@b.co"],
        "subject": "s",
        "html": "<p>h</p>",
        "text": "t",
    }


def test_resend_errors_raise():
    client = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(422, json={"message": "bad from"})))
    with pytest.raises(MailError, match="422"):
        ResendMailer("k", "x", client).send(to=["a@b.co"], subject="s", html="h", text="t", idempotency_key="k")


def test_invite_explains_the_role_and_escapes_names():
    email = alerts.invite(
        PORTAL,
        account="Shop & Co",
        inviter="Cara <c>",
        role="member",
        expires=datetime(2026, 12, 10, 8, tzinfo=UTC),
        link="l",
    )
    assert email.subject == "Cara <c> invited you to Shop & Co on Rhino Gate"
    assert "Cara &lt;c&gt;" in email.html and "Shop &amp; Co" in email.html
    assert "can add context" in email.text and "Thu 10 Dec, 10:00 SAST" in email.text


def test_staff_invite_says_what_the_role_sees():
    new = alerts.staff_invite(
        PORTAL, inviter="Brandon <b>", role="reviewer", expires=datetime(2026, 12, 18, 8, tzinfo=UTC), link="l"
    )
    assert new.subject == "Brandon <b> added you to the Rhino Gate staff"
    assert "Brandon &lt;b&gt;" in new.html
    assert "customers assigned to you" in new.text and "before Fri 18 Dec, 10:00 SAST" in new.text
    existing = alerts.staff_invite(PORTAL, inviter="Brandon", role="lead", expires=None, link="l")
    assert "as a lead" in existing.text and "find the task board" in existing.text
