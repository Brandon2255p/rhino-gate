"""The worker end to end on a real Postgres with the schema loaded, and a fake GitHub.

    RG_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:54999/postgres uv run pytest -m integration

Each run makes a fresh database, applies supabase/tests/supabase_shim.sql and supabase/schemas in config.toml's
order, then plays GitHub webhooks through the worker exactly as production would."""

from __future__ import annotations

import contextlib
import json
import os
import re
import tempfile
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import psycopg
import pytest

from rhino_gate_worker.analysis.model import ChangedFile
from rhino_gate_worker.config import Settings
from rhino_gate_worker.db import Database
from rhino_gate_worker.jobs import Worker

pytestmark = pytest.mark.integration
ROOT = Path(__file__).resolve().parents[2]
URL = os.environ.get("RG_TEST_DATABASE_URL")
CUSTOMER = "00000000-0000-0000-0000-0000000000c1"
STAFF = "00000000-0000-0000-0000-0000000000a1"
NOW = datetime(2026, 12, 1, 8, 0, tzinfo=UTC)


def schema_sql() -> str:
    config = (ROOT / "supabase/config.toml").read_text()
    patterns = re.findall(r'"([^"]+)"', re.search(r"schema_paths = \[([^\]]*)\]", config).group(1))
    files = []
    for pattern in patterns:
        files += sorted((ROOT / "supabase").glob(pattern.removeprefix("./")))
    shim = (ROOT / "supabase/tests/supabase_shim.sql").read_text()
    return shim + "\n".join(f.read_text() for f in files)


@pytest.fixture
def db():
    if not URL:
        pytest.skip("set RG_TEST_DATABASE_URL to run the integration tests")
    name = f"rg_test_{uuid.uuid4().hex[:8]}"
    with psycopg.connect(URL, autocommit=True) as admin:
        admin.execute(f'create database "{name}"')
    url = re.sub(r"/[^/]*$", f"/{name}", URL)
    with psycopg.connect(url, autocommit=True) as conn:
        conn.execute(schema_sql())
    database = Database(url)
    yield database
    database.conn.close()
    with psycopg.connect(URL, autocommit=True) as admin:
        admin.execute(f'drop database "{name}" with (force)')


class FakeGitHub:
    """Records what the worker asks GitHub to do; serves pull request files from a dict."""

    def __init__(self):
        self.files: dict[int, list[ChangedFile]] = {}
        self.checks: dict[int, dict] = {}
        self.comments: dict[int, dict] = {}
        self.permissions: dict[str, str] = {}
        self.compare: list[str] = []
        self._next = 1000

    def _id(self) -> int:
        self._next += 1
        return self._next

    def token(self, installation_id):
        return "ghs_test"

    def pr_files(self, installation_id, repo, number):
        return self.files[number]

    def file_text(self, installation_id, repo, path, ref):
        return None

    def compare_files(self, installation_id, repo, base, head):
        return self.compare

    def permission(self, installation_id, repo, user):
        return self.permissions.get(user, "write")

    def create_check(self, installation_id, repo, sha, name, *, status, output, conclusion=None, actions=True):
        cid = self._id()
        self.checks[cid] = {"sha": sha, "status": status, "conclusion": conclusion, "output": output}
        return cid

    def update_check(self, installation_id, repo, check_id, *, status, output, conclusion=None, actions=True):
        self.checks[check_id] |= {"status": status, "conclusion": conclusion, "output": output}

    def upsert_comment(self, installation_id, repo, number, body, comment_id):
        cid = comment_id or self._id()
        self.comments[cid] = {"number": number, "body": body}
        return cid

    def comment(self, installation_id, repo, number, body):
        return self.upsert_comment(installation_id, repo, number, body, None)


@contextlib.contextmanager
def fake_checkout(repo, sha, token, workdir):
    path = Path(workdir) / sha
    path.mkdir(parents=True, exist_ok=True)
    (path / "package.json").write_text(json.dumps({"devDependencies": {"vitest": "5"}}))
    yield path


class FakeMailer:
    def __init__(self):
        self.sent: list[dict] = []
        self.fail = 0

    def send(self, *, to, subject, html, text, idempotency_key):
        if self.fail:
            self.fail -= 1
            raise RuntimeError("Resend is down")
        self.sent.append({"to": to, "subject": subject, "html": html, "text": text, "key": idempotency_key})
        return f"email-{len(self.sent)}"


def make_worker(db, gh, mailer=None) -> Worker:
    settings = Settings(
        github_app_id="1",
        github_private_key="x",
        anthropic_api_key="",
        workdir=str(Path(tempfile.gettempdir()) / "rg-it"),
        portal_url="https://app.rhino-gate.com",
        resend_api_key="re_test",
        staff_emails="brandon@rhino-gate.com",
    )
    return Worker(db, gh, settings, checkout_fn=fake_checkout, now=lambda: NOW, mailer=mailer)


def deliver(db: Database, event: str, body: dict) -> None:
    db.one("select public.v1_record_github_delivery(%s, %s, %s)", (uuid.uuid4().hex, event, json.dumps(body)))


def as_user(db: Database, user: str, sql: str, params=()):
    with db.tx():
        db.conn.execute("select set_config('request.jwt.claim.sub', %s, true)", (user,))
        db.conn.execute("set local role authenticated")
        return db.one(sql, params)


def pr_event(action: str, number: int, sha: str, repo_id: int = 1, **extra) -> dict:
    return {
        "action": action,
        "installation": {"id": 77},
        "repository": {"id": repo_id, "full_name": "cara/shop", "private": True},
        "pull_request": {
            "number": number,
            "title": f"PR {number}",
            "html_url": "https://github.com/x",
            "user": {"login": "cara-bot"},
            "head": {"sha": sha},
            "base": {"ref": "main"},
            "draft": False,
            "state": "open",
            **extra.pop("pr", {}),
        },
        **extra,
    }


def patch(*added: str, removed: tuple[str, ...] = ()) -> str:
    return "@@ -1 +1 @@\n" + "\n".join([f"-{r}" for r in removed] + [f"+{a}" for a in added])


@pytest.fixture
def setup(db):
    """A customer on the Guard plan with one connected, grouped repository."""
    db.conn.execute(
        "insert into auth.users (id, email) values (%s, 'cara@x.com'), (%s, 'brandon@x.com')", (CUSTOMER, STAFF)
    )
    db.conn.execute("update public.profiles set full_name = 'Brandon Piner' where id = %s", (STAFF,))
    db.conn.execute("insert into public.admins (profile_id) values (%s)", (STAFF,))
    account = as_user(db, CUSTOMER, "select public.v1_create_account('Cara Ventures') id")["id"]
    business = as_user(
        db,
        CUSTOMER,
        "insert into public.businesses (account_id, name, intent) values (%s, 'Shop', "
        "'Sells candles online') returning id",
        (account,),
    )["id"]
    db.conn.execute("update public.businesses set plan = 'guard', sla_hours = 8 where id = %s", (business,))
    as_user(db, CUSTOMER, "select public.v1_accept_nda(%s, 'v1', 'Cara Smith')", (account,))

    gh = FakeGitHub()
    mailer = FakeMailer()
    worker = make_worker(db, gh, mailer)
    deliver(
        db,
        "installation",
        {
            "action": "created",
            "installation": {"id": 77, "account": {"login": "cara"}},
            "repositories": [
                {"id": 1, "full_name": "cara/shop", "private": True},
                {"id": 2, "full_name": "cara/blog", "private": False},
            ],
        },
    )
    worker.run_once()
    as_user(db, CUSTOMER, "select public.v1_link_installation(%s, 77, 'v1')", (account,))
    as_user(
        db,
        CUSTOMER,
        "update public.repositories set business_id = %s where github_repo_id = 1 returning id",
        (business,),
    )
    return {"db": db, "gh": gh, "worker": worker, "account": account, "business": business, "mailer": mailer}


def run_all(worker: Worker) -> None:
    while worker.run_once():
        pass


def pr_row(db, number):
    return db.one("select * from public.pull_requests where number = %s", (number,))


def test_unlinked_installation_is_not_read(db):
    gh = FakeGitHub()
    worker = make_worker(db, gh)
    deliver(
        db,
        "installation",
        {
            "action": "created",
            "installation": {"id": 5, "account": {"login": "x"}},
            "repositories": [{"id": 9, "full_name": "x/y"}],
        },
    )
    deliver(db, "pull_request", pr_event("opened", 1, "s1", repo_id=9) | {"installation": {"id": 5}})
    run_all(worker)
    assert db.one("select count(*) n from public.pull_requests")["n"] == 0
    assert gh.checks == {}


def test_critical_change_is_blocked(setup):
    db, gh, worker = setup["db"], setup["gh"], setup["worker"]
    gh.files[1] = [
        ChangedFile(
            "app/api/webhooks/stripe/route.ts",
            "modified",
            1,
            1,
            patch(
                "const event = JSON.parse(body)",
                removed=("const event = stripe.webhooks.constructEvent(body, sig, secret)",),
            ),
        )
    ]
    deliver(db, "pull_request", pr_event("opened", 1, "sha1"))
    run_all(worker)

    pr = pr_row(db, 1)
    assert pr["status"] == "blocked" and pr["risk_tier"] == "t4"
    check = gh.checks[pr["check_run_id"]]
    assert check["conclusion"] == "failure" and "signature check was removed" in check["output"]["title"]
    assert "Rhino Gate: Blocked" in gh.comments[pr["summary_comment_id"]]["body"]
    task = db.one("select * from public.tasks where pull_request_id = %s", (pr["id"],))
    assert task["kind"] == "critical" and task["priority"] == 0
    findings = db.all("select rule_id from public.findings where pull_request_id = %s", (pr["id"],))
    assert "signature-check-removed" in {f["rule_id"] for f in findings}


def test_held_then_approved_then_carried(setup):
    db, gh, worker = setup["db"], setup["gh"], setup["worker"]
    gh.files[2] = [ChangedFile("lib/auth/session.ts", "modified", 3, 0, patch("export const ttl = 3600"))]
    deliver(db, "pull_request", pr_event("opened", 2, "a1"))
    run_all(worker)

    pr = pr_row(db, 2)
    assert pr["status"] == "held" and pr["sla_due_at"] == NOW + timedelta(hours=8)
    assert gh.checks[pr["check_run_id"]]["status"] == "in_progress"
    task = db.one("select * from public.tasks where pull_request_id = %s and kind = 'review'", (pr["id"],))
    assert task["status"] == "todo" and task["effort_minutes"] >= 10

    # staff approve in the portal; the worker publishes it
    as_user(db, STAFF, "select public.v1_admin_decide(%s, 'approve', 'Session length is fine.', 9)", (pr["id"],))
    run_all(worker)
    check = gh.checks[pr["check_run_id"]]
    assert check["conclusion"] == "success" and check["output"]["title"] == "Approved by Brandon Piner"
    assert any("Rhino Gate review: Approved" in c["body"] for c in gh.comments.values())
    assert db.one("select published_at from public.reviews")["published_at"] is not None

    # a later commit that only touches docs keeps the approval
    gh.files[2] = gh.files[2] + [ChangedFile("README.md", "modified", 1, 0, patch("docs"))]
    gh.compare = ["README.md"]
    deliver(db, "pull_request", pr_event("synchronize", 2, "a2"))
    run_all(worker)
    pr = pr_row(db, 2)
    assert pr["status"] == "approved" and gh.checks[pr["check_run_id"]]["conclusion"] == "success"

    # a commit that changes the risky file again goes back to the queue
    gh.compare = ["lib/auth/session.ts"]
    deliver(db, "pull_request", pr_event("synchronize", 2, "a3"))
    run_all(worker)
    assert pr_row(db, 2)["status"] == "held"


def test_override_needs_admin_and_sla_release(setup):
    db, gh, worker = setup["db"], setup["gh"], setup["worker"]
    gh.files[3] = [ChangedFile(".github/workflows/deploy.yml", "modified", 1, 0, patch("on: push"))]
    deliver(db, "pull_request", pr_event("opened", 3, "w1"))
    run_all(worker)
    assert pr_row(db, 3)["status"] == "held"

    label = {"label": {"name": "rhinogate:override"}, "sender": {"login": "intern"}}
    deliver(db, "pull_request", pr_event("labeled", 3, "w1", **label))
    run_all(worker)
    assert pr_row(db, 3)["status"] == "held"
    assert any("only repository admins" in c["body"] for c in gh.comments.values())

    gh.permissions["cara"] = "admin"
    deliver(
        db, "pull_request", pr_event("labeled", 3, "w1", label={"name": "rhinogate:override"}, sender={"login": "cara"})
    )
    run_all(worker)
    pr = pr_row(db, 3)
    assert pr["status"] == "overridden" and gh.checks[pr["check_run_id"]]["conclusion"] == "success"
    assert (
        db.one("select kind from public.tasks where pull_request_id = %s and status = 'todo'", (pr["id"],))["kind"]
        == "post_merge_review"
    )

    # another hold, past its window, on a business that releases
    gh.files[4] = [ChangedFile("supabase/migrations/1_x.sql", "added", 1, 0, patch("create table t (id int);"))]
    deliver(db, "pull_request", pr_event("opened", 4, "m1"))
    run_all(worker)
    db.conn.execute("update public.pull_requests set sla_due_at = now() - interval '1 minute' where number = 4")
    assert worker.sla_sweep() == 1
    pr = pr_row(db, 4)
    assert pr["status"] == "released" and gh.checks[pr["check_run_id"]]["conclusion"] == "success"


def test_merged_while_held_alerts(setup):
    db, gh, worker = setup["db"], setup["gh"], setup["worker"]
    gh.files[5] = [ChangedFile("app/admin/users.tsx", "modified", 1, 0, patch("x"))]
    deliver(db, "pull_request", pr_event("opened", 5, "h1"))
    run_all(worker)
    deliver(db, "pull_request", pr_event("closed", 5, "h1", pr={"merged": True, "state": "closed"}))
    run_all(worker)
    pr = pr_row(db, 5)
    assert pr["state"] == "merged" and pr["status"] == "closed"
    task = db.one("select * from public.tasks where pull_request_id = %s and status = 'todo'", (pr["id"],))
    assert task["kind"] == "post_merge_review" and task["priority"] == 0 and "Merged while held" in task["title"]


def test_scan_plan_is_advisory(setup):
    db, gh, worker = setup["db"], setup["gh"], setup["worker"]
    db.conn.execute("update public.businesses set plan = 'scan'")
    gh.files[6] = [ChangedFile("lib/auth/x.ts", "modified", 1, 0, patch("x"))]
    deliver(db, "pull_request", pr_event("opened", 6, "s6"))
    run_all(worker)
    pr = pr_row(db, 6)
    assert pr["status"] == "passed" and gh.checks[pr["check_run_id"]]["conclusion"] == "neutral"


def test_closed_pull_requests_are_not_left_queued(setup):
    db, gh, worker = setup["db"], setup["gh"], setup["worker"]
    # first seen when it closes (it was opened before the app was installed)
    deliver(db, "pull_request", pr_event("closed", 7, "c7", pr={"state": "closed"}))
    # opened, then closed before the worker got to the analysis
    gh.files[8] = [ChangedFile("lib/auth/x.ts", "modified", 1, 0, patch("x"))]
    deliver(db, "pull_request", pr_event("opened", 8, "c8"))
    worker.run_once(limit=1)
    deliver(db, "pull_request", pr_event("closed", 8, "c8", pr={"state": "closed"}))
    run_all(worker)
    for number in (7, 8):
        pr = pr_row(db, number)
        assert pr["state"] == "closed" and pr["status"] == "closed", number
    assert all(c["sha"] != "c8" for c in gh.checks.values())  # never analysed


def sent_to(mailer, address):
    return [m for m in mailer.sent if address in m["to"]]


def test_alerts_for_holds_criticals_and_decisions(setup):
    db, gh, worker, mailer = setup["db"], setup["gh"], setup["worker"], setup["mailer"]

    # a hold emails staff once, however many commits follow while it's held
    gh.files[11] = [ChangedFile("lib/auth/session.ts", "modified", 3, 0, patch("export const ttl = 3600"))]
    deliver(db, "pull_request", pr_event("opened", 11, "h11a"))
    run_all(worker)
    deliver(db, "pull_request", pr_event("synchronize", 11, "h11b"))
    run_all(worker)
    held = [m for m in sent_to(mailer, "brandon@rhino-gate.com") if "Review cara/shop#11" in m["subject"]]
    assert len(held) == 1
    pr = pr_row(db, 11)
    assert f"https://app.rhino-gate.com/admin/reviews/{pr['id']}" in held[0]["html"]
    assert not sent_to(mailer, "cara@x.com")  # founders aren't emailed about ordinary holds

    # the decision goes to the founder, with the reviewer's message, escaped
    as_user(
        db, STAFF, "select public.v1_admin_decide(%s, 'request_changes', 'Use <httpOnly> cookies.', 9)", (pr["id"],)
    )
    run_all(worker)
    (decision,) = sent_to(mailer, "cara@x.com")
    assert decision["subject"] == "Rhino Gate: cara/shop#11 sent back with changes to make"
    assert "Use &lt;httpOnly&gt; cookies." in decision["html"] and "Use <httpOnly> cookies." in decision["text"]
    assert f"https://app.rhino-gate.com/app/pulls/{pr['id']}" in decision["text"]

    # a critical finding emails staff and the founder, never the code itself
    gh.files[12] = [
        ChangedFile(
            "app/api/webhooks/stripe/route.ts",
            "modified",
            1,
            1,
            patch(
                "const event = JSON.parse(body)",
                removed=("const event = stripe.webhooks.constructEvent(body, sig, secret)",),
            ),
        )
    ]
    deliver(db, "pull_request", pr_event("opened", 12, "c12"))
    run_all(worker)
    staff = [m for m in sent_to(mailer, "brandon@rhino-gate.com") if "CRITICAL cara/shop#12" in m["subject"]]
    founder = [m for m in sent_to(mailer, "cara@x.com") if "critical problem in cara/shop#12" in m["subject"]]
    assert len(staff) == 1 and len(founder) == 1
    assert "stopped this change from merging" in founder[0]["text"]
    assert "constructEvent" not in founder[0]["html"] + staff[0]["html"]

    # every email is sent once: idempotency keys are unique and nothing is left in the outbox
    keys = [m["key"] for m in mailer.sent]
    assert len(keys) == len(set(keys))
    assert db.one("select count(*) n from private.email_outbox where sent_at is null")["n"] == 0


def test_due_soon_warning_and_retries(setup):
    db, gh, worker, mailer = setup["db"], setup["gh"], setup["worker"], setup["mailer"]
    gh.files[13] = [ChangedFile(".github/workflows/deploy.yml", "modified", 1, 0, patch("on: push"))]
    deliver(db, "pull_request", pr_event("opened", 13, "d13"))
    run_all(worker)
    db.conn.execute("update public.pull_requests set sla_due_at = now() + interval '30 minutes' where number = 13")
    before = len(mailer.sent)

    mailer.fail = 1  # Resend fails once: kept and retried, not lost or doubled
    worker.sla_sweep()
    worker.sla_sweep()  # a second sweep in the same window doesn't queue it again
    assert worker.send_emails() == 1 and len(mailer.sent) == before
    row = db.one("select * from private.email_outbox where kind = 'staff_due_soon'")
    assert row["sent_at"] is None and "Resend is down" in row["last_error"]

    db.conn.execute("update private.email_outbox set next_attempt_at = now() where id = %s", (row["id"],))
    worker.send_emails()
    (warning,) = mailer.sent[before:]
    assert warning["subject"] == "[Rhino Gate] Due within the hour: cara/shop#13"
    assert "released and the review moves to after merge" in warning["text"]


def test_no_emails_without_resend(db):
    gh = FakeGitHub()
    worker = make_worker(db, gh, mailer=None)
    assert worker.send_emails() == 0
    worker.sla_sweep()
    assert db.one("select count(*) n from private.email_outbox")["n"] == 0
