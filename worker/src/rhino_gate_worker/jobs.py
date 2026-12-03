"""The worker's job handlers: GitHub webhooks, analysing a pull request, publishing a staff decision, and the SLA
sweep. Everything that talks to GitHub or the database for a job lives here; the decisions themselves are pure
(analysis/, decide.py, report.py)."""

from __future__ import annotations

import logging
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from . import alerts
from . import snapshot as snap
from .analysis import engine, repo_config
from .analysis.model import ChangedFile, Tier
from .analysis.rules import path_reasons
from .checkout import CheckoutError, checkout
from .config import Settings
from .db import Database, Row
from .decide import TaskSpec, decide
from .github import GitHub404, GitHubApp, GitHubError
from .mailer import Mailer
from .redact import mask_text
from .report import check_output, decision_comment, headline, summary_comment, visible

log = logging.getLogger("rhino_gate.worker")
CONFIG_FILE = ".rhinogate.yml"
ANALYSE_ACTIONS = {"opened", "reopened", "synchronize", "ready_for_review"}


def utcnow() -> datetime:
    return datetime.now(UTC)


class Worker:
    def __init__(
        self,
        db: Database,
        gh: GitHubApp,
        settings: Settings,
        *,
        analyser: Callable[..., Any] = engine.analyse,
        checkout_fn: Callable[..., Any] = checkout,
        now: Callable[[], datetime] = utcnow,
        mailer: Mailer | None = None,
    ):
        self.db, self.gh, self.settings = db, gh, settings
        self.mailer = mailer  # None: alerts aren't emailed
        self.analyser, self.checkout_fn, self.now = analyser, checkout_fn, now

    # the loop
    def run_once(self, limit: int = 5) -> int:
        jobs = self.db.claim(limit, self.settings.lock_seconds)
        for job in jobs:
            try:
                self.handle(job)
                self.db.done(job["id"])
            except GitHub404 as e:
                log.warning("job %s: %s (gone on GitHub, dropping)", job["id"], e)
                self.db.done(job["id"])
            except Exception as e:  # noqa: BLE001 - every failure is retried with backoff
                log.exception("job %s (%s) failed", job["id"], job["kind"])
                self.db.retry(job["id"], min(60 * job["attempts"] ** 2, 3600), f"{type(e).__name__}: {e}")
        return len(jobs) + self.fetch_files() + self.queue_invites() + self.queue_staff_invites() + self.send_emails()

    def handle(self, job: Row) -> None:
        payload = job["payload"] or {}
        if job["kind"] == "webhook":
            self.on_webhook(payload["event"], payload["body"])
        elif job["kind"] == "analyze":
            self.analyze(str(job["pull_request_id"]), payload.get("head_sha"))
        elif job["kind"] == "publish_decision":
            self.publish(str(job["pull_request_id"]), payload["review_id"])
        else:
            raise ValueError(f"unknown job kind {job['kind']}")

    # webhooks
    def on_webhook(self, event: str, body: dict) -> None:
        handler = {
            "installation": self.on_installation,
            "installation_repositories": self.on_installation_repositories,
            "pull_request": self.on_pull_request,
            "check_run": self.on_check_run,
            "check_suite": self.on_check_suite,
        }.get(event)
        if handler:
            handler(body)

    def on_installation(self, body: dict) -> None:
        inst = body["installation"]
        iid, action = int(inst["id"]), body.get("action")
        if action == "deleted":
            self.db.mark_installation(iid, "deleted_at", self.now())
        elif action == "suspend":
            self.db.mark_installation(iid, "suspended_at", self.now())
        else:  # created, new_permissions_accepted, unsuspend
            account = inst.get("account") or {}
            self.db.upsert_installation(iid, account.get("login", ""), account.get("type", "User"))
            for repo in body.get("repositories") or []:
                self.db.upsert_repository(iid, repo)

    def on_installation_repositories(self, body: dict) -> None:
        iid = int(body["installation"]["id"])
        account = body["installation"].get("account") or {}
        self.db.upsert_installation(iid, account.get("login", ""), account.get("type", "User"))
        for repo in body.get("repositories_added") or []:
            self.db.upsert_repository(iid, repo)
        for repo in body.get("repositories_removed") or []:
            self.db.deactivate_repository(int(repo["id"]))

    def _repo(self, body: dict) -> Row | None:
        repo = self.db.repository_by_github_id(int(body["repository"]["id"]))
        if repo is None and body.get("installation"):
            self.db.upsert_repository(int(body["installation"]["id"]), body["repository"])
            repo = self.db.repository_by_github_id(int(body["repository"]["id"]))
        return repo

    def on_pull_request(self, body: dict) -> None:
        repo = self._repo(body)
        # no account means no NDA accepted for this code yet: don't read it
        if repo is None or repo["account_id"] is None or not repo["active"]:
            return
        action, pr_data = body.get("action"), body["pull_request"]
        before = self.db.one(
            "select status from public.pull_requests where repository_id = %s and number = %s",
            (repo["id"], pr_data["number"]),
        )
        pr = self.db.upsert_pull_request(repo, pr_data)

        if action in ANALYSE_ACTIONS:
            self.db.update_pr(pr["id"], status="queued")
            self.db.enqueue("analyze", str(pr["id"]), {"head_sha": pr["head_sha"]})
        elif action == "labeled":
            self.on_label(pr, repo, body)
        elif action == "closed":
            self.on_closed(pr, before["status"] if before else None, bool(pr_data.get("merged")))

    def on_closed(self, pr: Row, status_before: str | None, merged: bool) -> None:
        if merged and status_before in ("held", "blocked", "changes_requested"):
            self.db.close_tasks(pr["id"], ("review",))
            spec = TaskSpec(
                "post_merge_review", 0, f"Merged while {status_before}: #{pr['number']} {pr['title']}", self.now()
            )
            self.db.upsert_task(spec, pr)
            ctx = self.db.pr_context(str(pr["id"]))
            if ctx:
                self._email(
                    f"merged-while-held:{pr['id']}",
                    "staff_merged_while_held",
                    self._staff(ctx),
                    alerts.staff_merged_while_held(
                        self.settings.portal_url,
                        self._ref(ctx),
                        status_before=status_before,
                        link=self._staff_link(ctx),
                    ),
                )
            self.db.audit(
                pr["account_id"],
                "pr.merged_while_held",
                {"pull_request_id": pr["id"], "number": pr["number"], "status": status_before},
            )
        # also a pull request first seen when it closes, which would otherwise sit in "queued" for ever
        if status_before in (None, "queued", "analysing", "held", "blocked"):
            self.db.update_pr(pr["id"], status="closed")
        if not merged:
            self.db.close_tasks(pr["id"], ("review", "critical", "post_merge_review"))

    def on_label(self, pr: Row, repo: Row, body: dict) -> None:
        label = (body.get("label") or {}).get("name", "")
        cfg = repo_config.parse(
            self.gh.file_text(repo["installation_id"], repo["full_name"], CONFIG_FILE, pr["head_sha"])
        )
        if label != cfg.override_label or pr["status"] not in ("held", "blocked", "changes_requested"):
            return
        sender = (body.get("sender") or {}).get("login", "")
        iid, name = repo["installation_id"], repo["full_name"]
        if self.gh.permission(iid, name, sender) != "admin":
            self.gh.comment(
                iid, name, pr["number"], f"@{sender} only repository admins can use `{label}`. The hold stays in place."
            )
            return
        if self.db.open_secret_findings(pr["id"]):
            self.gh.comment(
                iid,
                name,
                pr["number"],
                f"`{label}` can't release this pull request: it contains a committed secret. Rotate the "
                "secret and remove it from the code first.",
            )
            return
        if pr["check_run_id"]:
            self.gh.update_check(
                iid,
                name,
                pr["check_run_id"],
                status="completed",
                conclusion="success",
                output={
                    "title": f"Overridden by @{sender}: senior review follows after merge",
                    "summary": "A repository admin released this hold. Rhino Gate will still review it.",
                },
            )
        self.db.update_pr(pr["id"], status="overridden", decided_at=self.now())
        self.db.close_tasks(pr["id"], ("review",))
        self.db.upsert_task(
            TaskSpec("post_merge_review", 1, f"Overridden by @{sender}: #{pr['number']} {pr['title']}", self.now()), pr
        )
        self.db.audit(pr["account_id"], "pr.overridden", {"pull_request_id": pr["id"], "by": sender})

    def on_check_run(self, body: dict) -> None:
        check = body.get("check_run") or {}
        pr = self.db.one("select * from public.pull_requests where check_run_id = %s", (check.get("id"),))
        if pr is None:
            return
        action = body.get("action")
        identifier = (body.get("requested_action") or {}).get("identifier")
        if action == "requested_action" and identifier == "urgent":
            self.db.bump_task(pr["id"])
            self.db.audit(
                pr["account_id"],
                "pr.urgent_requested",
                {"pull_request_id": pr["id"], "by": (body.get("sender") or {}).get("login")},
            )
        elif (action == "requested_action" and identifier == "rerun") or action == "rerequested":
            self.db.enqueue("analyze", str(pr["id"]), {"head_sha": pr["head_sha"]})

    def on_check_suite(self, body: dict) -> None:
        if body.get("action") != "rerequested":
            return
        sha = (body.get("check_suite") or {}).get("head_sha")
        for pr in self.db.all(
            "select id, head_sha from public.pull_requests where head_sha = %s and state = 'open'", (sha,)
        ):
            self.db.enqueue("analyze", str(pr["id"]), {"head_sha": pr["head_sha"]})

    # analysis
    def analyze(self, pr_id: str, head_sha: str | None) -> None:
        ctx = self.db.pr_context(pr_id)
        if ctx is not None and ctx["state"] != "open":
            # closed before we got to it: don't leave it looking queued
            self.db.close_if_pending(pr_id)
            return
        if ctx is None or (head_sha and ctx["head_sha"] != head_sha):
            return  # gone, or a newer commit has its own job
        iid, repo, sha = ctx["installation_id"], ctx["repo"], ctx["head_sha"]
        self.db.update_pr(pr_id, status="analysing")
        check_id = self.gh.create_check(
            iid,
            repo,
            sha,
            self.settings.check_name,
            status="in_progress",
            output={"title": "Checking your changes…", "summary": "Rhino Gate is analysing this commit."},
        )
        self.db.update_pr(pr_id, check_run_id=check_id)

        files = self.gh.pr_files(iid, repo, ctx["number"])
        cfg = repo_config.parse(self.gh.file_text(iid, repo, CONFIG_FILE, sha))
        business = ctx["business"] or {}
        kwargs = dict(
            config=cfg,
            business=business,
            knowledge=self.db.knowledge(ctx["b_id"]),
            title=ctx["title"],
            ai_key=self.settings.anthropic_api_key or None,
            ai_model=self.settings.ai_model,
        )
        contents: dict[str, tuple[str, str | None]] = {}
        try:
            with self.checkout_fn(repo, sha, self.gh.token(iid), self.settings.workdir) as path:
                analysis = self.analyser(files, checkout=path, **kwargs)
                # read the risky files for the reviewer while the checkout exists
                for p in snap.full_text_paths(files, analysis.reasons):
                    contents[p] = snap.read_text(Path(path), p)
        except CheckoutError as e:
            log.warning("checkout of %s@%s failed, analysing the diff only: %s", repo, sha, e)
            analysis = self.analyser(files, checkout=None, **kwargs)

        carried = self._approval_carries(ctx, analysis.reasons, iid)
        outcome = decide(
            plan=ctx["b_plan"] if ctx["b_id"] else None,
            tier=analysis.tier,
            is_draft=ctx["is_draft"],
            sla_hours=ctx["b_sla_hours"] or 8,
            number=ctx["number"],
            repo=repo,
            now=self.now(),
            carried_approval=carried,
            headline=headline(analysis),
        )

        self.db.save_analysis(ctx, analysis)
        self._save_snapshot(ctx, files, analysis, contents)
        fields: dict[str, Any] = {"risk_tier": analysis.tier.db, "status": outcome.status}
        if outcome.status == "held":
            fields |= {"held_at": ctx["held_at"] or self.now(), "sla_due_at": outcome.sla_due_at}
        self.db.update_pr(pr_id, **fields)
        task = (
            self.db.upsert_task(outcome.task, ctx, analysis.effort_minutes, analysis.ai_summary or "")
            if outcome.task
            else None
        )
        if outcome.status in ("passed", "approved"):
            self.db.close_tasks(pr_id, ("review",))

        self.gh.update_check(
            iid,
            repo,
            check_id,
            status=outcome.check_status,
            conclusion=outcome.conclusion,
            output=check_output(analysis, outcome),
        )
        portal = f"{self.settings.portal_url.rstrip('/')}/app/pulls/{pr_id}"
        comment_id = self.gh.upsert_comment(
            iid, repo, ctx["number"], summary_comment(analysis, outcome, portal), ctx["summary_comment_id"]
        )
        self.db.update_pr(pr_id, summary_comment_id=comment_id)
        if task is not None and outcome.task is not None:
            self._alert_outcome(ctx, analysis, outcome, outcome.task.kind, task)
        self.db.audit(
            ctx["account_id"],
            "analysis.completed",
            {
                "pull_request_id": pr_id,
                "number": ctx["number"],
                "head_sha": sha,
                "tier": analysis.tier.db,
                "status": outcome.status,
                "findings": len(analysis.findings),
            },
        )

    def _approval_carries(self, ctx: Row, reasons: list, iid: int) -> bool:
        """An approval on an earlier commit still stands if no high-risk file changed since it."""
        last = self.db.last_approval(ctx["id"])
        if last is None:
            return False
        if last["head_sha"] == ctx["head_sha"]:
            return True
        try:
            changed = self.gh.compare_files(iid, ctx["repo"], last["head_sha"], ctx["head_sha"])
        except GitHubError:
            return False  # history rewritten (force push): review again
        risky_now = {r.path for r in reasons if r.tier >= Tier.T3 and r.path}
        risky_changed = {
            r.path for r in path_reasons([ChangedFile(p, "modified") for p in changed]) if r.tier >= Tier.T3
        }
        return not (set(changed) & risky_now) and not risky_changed

    # decisions
    def publish(self, pr_id: str, review_id: str) -> None:
        ctx = self.db.pr_context(pr_id)
        review = self.db.review_with_reviewer(review_id)
        if ctx is None or review is None or review["published_at"]:
            return
        iid, repo = ctx["installation_id"], ctx["repo"]
        decision = review["decision"]
        if ctx["check_run_id"] and review["head_sha"] == ctx["head_sha"] and ctx["state"] == "open":
            title = {
                "approve": f"Approved by {review['reviewer']}",
                "approve_with_notes": f"Approved with notes by {review['reviewer']}",
                "request_changes": f"Changes requested by {review['reviewer']}",
            }[decision]
            self.gh.update_check(
                iid,
                repo,
                ctx["check_run_id"],
                status="completed",
                conclusion="failure" if decision == "request_changes" else "success",
                output={"title": title, "summary": (review["body"] or title)[:60000]},
            )
        self.gh.comment(iid, repo, ctx["number"], decision_comment(decision, review["body"] or "", review["reviewer"]))
        self.db.mark_published(review_id)
        if review.get("line_comments"):
            self._post_line_comments(ctx, review)
        self._email(
            f"decision:{review_id}",
            "founder_decision",
            self.db.account_emails(ctx["account_id"]),
            alerts.founder_decision(
                self.settings.portal_url,
                self._ref(ctx),
                decision=decision,
                reviewer=review["reviewer"],
                body=review["body"] or "",
                link=self._founder_link(ctx),
            ),
        )
        self.db.audit(ctx["account_id"], "review.published", {"pull_request_id": pr_id, "review_id": review_id})

    # the SLA
    def sla_sweep(self) -> int:
        for row in self.db.held_due_soon(self.settings.due_soon_minutes):
            ctx = self.db.pr_context(str(row["id"]))
            if ctx is None:
                continue
            self._email(
                f"due-soon:{row['id']}:{row['sla_due_at'].isoformat()}",
                "staff_due_soon",
                self._staff(ctx),
                alerts.staff_due_soon(
                    self.settings.portal_url,
                    self._ref(ctx),
                    due=row["sla_due_at"],
                    releases=row["sla_fallback"] == "release_with_warning",
                    link=self._staff_link(ctx),
                ),
            )
        released = 0
        for row in self.db.held_past_sla():
            ctx = self.db.pr_context(str(row["id"]))
            if ctx is None:
                continue
            iid, repo = ctx["installation_id"], ctx["repo"]
            if ctx["check_run_id"]:
                self.gh.update_check(
                    iid,
                    repo,
                    ctx["check_run_id"],
                    status="completed",
                    conclusion="success",
                    output={
                        "title": "Released after the review window: senior review follows after merge",
                        "summary": "This business chose to release holds when the review window passes, so nothing "
                        "is blocked. The review still happens.",
                    },
                )
            self.gh.comment(
                iid,
                repo,
                ctx["number"],
                "Rhino Gate released this hold because the review window passed. You can merge; the "
                "senior review will still happen and any problems will come back to you.",
            )
            self.db.update_pr(ctx["id"], status="released")
            self._email(
                f"released:{ctx['id']}:{ctx['sla_due_at'].isoformat() if ctx['sla_due_at'] else ''}",
                "staff_released",
                self._staff(ctx),
                alerts.staff_released(self.settings.portal_url, self._ref(ctx), link=self._staff_link(ctx)),
            )
            self.db.audit(ctx["account_id"], "pr.released", {"pull_request_id": ctx["id"], "number": ctx["number"]})
            released += 1
        if purged := self.db.purge_code():
            log.info("deleted %s code snapshot(s) of pull requests closed over 30 days ago", purged)
        return released

    # alert emails: queued in the database with the event, sent by the loop (send_emails)
    def _ref(self, ctx: Row) -> alerts.PullRef:
        return alerts.PullRef(ctx["repo"], ctx["number"], ctx["title"], ctx.get("b_name") or "")

    def _staff_link(self, ctx: Row) -> str:
        return f"{self.settings.portal_url.rstrip('/')}/admin/reviews/{ctx['id']}"

    def _founder_link(self, ctx: Row) -> str:
        return f"{self.settings.portal_url.rstrip('/')}/app/pulls/{ctx['id']}"

    def _staff(self, ctx: Row, assignee: str | None = None, *, leads: bool = False) -> list[str]:
        """Who on the staff hears about this pull request (db.staff_emails); RG_STAFF_EMAILS if nobody."""
        if self.mailer is None:
            return []
        to = self.db.staff_emails(ctx["account_id"], assignee_id=assignee, leads=leads)
        return to or self.settings.staff_email_list

    def _email(self, key: str, kind: str, to: list[str], email: alerts.Email) -> None:
        if self.mailer is None:
            return
        self.db.queue_email(key, kind, to, email.subject, email.html, email.text)

    def _alert_outcome(self, ctx: Row, analysis: Any, outcome: Any, task_kind: str, task: Row) -> None:
        portal, pr = self.settings.portal_url, self._ref(ctx)
        if task_kind == "review":
            # one email per hold: the open review task's id stays the same across new commits
            self._email(
                f"held:{task['id']}",
                "staff_held",
                self._staff(ctx, task.get("assignee_id")),
                alerts.staff_held(
                    portal,
                    pr,
                    tier=analysis.tier.label,
                    headline=headline(analysis),
                    due=outcome.sla_due_at,
                    effort_minutes=analysis.effort_minutes,
                    link=self._staff_link(ctx),
                ),
            )
        elif task_kind == "critical":
            findings = [
                alerts.FindingLine(f.severity, f.title, f"{f.path}:{f.line}" if f.line else f.path)
                for f in visible(analysis.findings)
                if f.severity in ("critical", "high")
            ]
            blocked = outcome.status == "blocked"
            key = f"critical:{ctx['id']}:{ctx['head_sha']}"
            self._email(
                f"staff-{key}",
                "staff_critical",
                self._staff(ctx, task.get("assignee_id"), leads=True),
                alerts.staff_critical(
                    portal,
                    pr,
                    headline=headline(analysis),
                    blocked=blocked,
                    findings=findings,
                    link=self._staff_link(ctx),
                ),
            )
            self._email(
                f"founder-{key}",
                "founder_critical",
                self.db.account_emails(ctx["account_id"]),
                alerts.founder_critical(portal, pr, blocked=blocked, findings=findings, link=self._founder_link(ctx)),
            )

    def send_emails(self, limit: int = 10) -> int:
        """Send due alert emails. Failures retry with backoff; Resend's idempotency key stops double sends."""
        if self.mailer is None:
            return 0
        rows = self.db.claim_emails(limit)
        for row in rows:
            try:
                provider_id = self.mailer.send(
                    to=list(row["to_addresses"]),
                    subject=row["subject"],
                    html=row["html"],
                    text=row["body_text"],
                    idempotency_key=row["dedupe_key"],
                )
                self.db.email_sent(row["id"], provider_id)
            except Exception as e:  # noqa: BLE001 - retried with backoff, and logged
                log.warning("email %s (%s) failed: %s", row["id"], row["kind"], e)
                self.db.email_failed(row["id"], f"{type(e).__name__}: {e}", min(60 * 2 ** row["attempts"], 3600))
        return len(rows)

    # the code reviewers read (snapshot.py; private.review_snapshots and private.file_snapshots)
    def _save_snapshot(self, ctx: Row, files: list[ChangedFile], analysis: Any, contents: dict) -> None:
        """Best effort: a review goes ahead without it, and the reviewer sees that the code wasn't captured."""
        iid, repo, sha = ctx["installation_id"], ctx["repo"], ctx["head_sha"]
        try:
            for p in snap.full_text_paths(files, analysis.reasons):
                if contents.get(p, ("missing", None))[0] == "missing":  # no checkout: ask GitHub
                    text = self.gh.file_text(iid, repo, p, sha)
                    contents[p] = snap.classify(text.encode()) if text is not None else ("missing", None)
            tree, truncated = self.gh.tree(iid, repo, sha)
            entries = snap.build_files(files, analysis.reasons, analysis.findings, contents)
            self.db.save_snapshot(str(ctx["id"]), sha, entries, tree, truncated)
        except Exception:  # noqa: BLE001
            log.exception("couldn't save the code snapshot of %s#%s", repo, ctx["number"])

    def fetch_files(self, limit: int = 5) -> int:
        """Fetch files reviewers opened for context, at the snapshot's commit, with secrets masked."""
        rows = self.db.claim_file_requests(limit)
        for row in rows:
            pr_id, sha, path = str(row["pull_request_id"]), row["head_sha"], row["path"]
            ctx = self.db.pr_context(pr_id)
            try:
                if ctx is None:
                    self.db.file_fetched(pr_id, sha, path, "failed", None)
                    continue
                text = self.gh.file_text(ctx["installation_id"], ctx["repo"], path, sha)
                status, content = snap.classify(text.encode()) if text is not None else ("missing", None)
                if content is not None:
                    content = mask_text(content, self.db.secret_lines(pr_id, path))
                self.db.file_fetched(pr_id, sha, path, status, content)
            except Exception as e:  # noqa: BLE001 - retried until attempts run out
                log.warning("fetching %s for pull request %s failed: %s", path, pr_id, e)
                if row["attempts"] >= 3:
                    self.db.file_fetched(pr_id, sha, path, "failed", None)
        return len(rows)

    def _post_line_comments(self, ctx: Row, review: Row) -> None:
        """Line comments as a GitHub review; if GitHub refuses them (the commit moved on), as one ordinary comment."""
        iid, repo, comments = ctx["installation_id"], ctx["repo"], review["line_comments"]
        try:
            self.gh.review_comments(
                iid, repo, ctx["number"], review["head_sha"], f"Line comments from {review['reviewer']}", comments
            )
        except GitHubError as e:
            log.warning("line comments on %s#%s refused (%s), posting them as a comment", repo, ctx["number"], e)
            lines = [f"- `{c['path']}:{c['line']}`: {c['body']}" for c in comments]
            body = f"### Line comments from {review['reviewer']}\n\n" + "\n".join(lines)
            self.gh.comment(iid, repo, ctx["number"], body)

    def queue_staff_invites(self, limit: int = 20) -> int:
        """Email people a lead added to the staff: how to sign in, and what their role lets them see."""
        if self.mailer is None:
            return 0
        with self.db.tx():
            rows = self.db.unsent_staff_invites(limit)
            for row in rows:
                email = alerts.staff_invite(
                    self.settings.portal_url,
                    inviter=row["inviter"],
                    role=row["role"],
                    expires=None if row["accepted_at"] else row["expires_at"],
                    link=f"{self.settings.portal_url.rstrip('/')}/admin",
                )
                self._email(f"staff-invite:{row['id']}", "staff_invite", [row["email"]], email)
                self.db.staff_invite_emailed(str(row["id"]))
        return len(rows)

    def queue_invites(self, limit: int = 20) -> int:
        """Email new team invites (the outbox sends them). Without email set up, the owner shares the link instead."""
        if self.mailer is None:
            return 0
        with self.db.tx():
            rows = self.db.unsent_invites(limit)
            for row in rows:
                link = f"{self.settings.portal_url.rstrip('/')}/invite/{row['id']}"
                email = alerts.invite(
                    self.settings.portal_url,
                    account=row["account_name"],
                    inviter=row["inviter"],
                    role=row["role"],
                    expires=row["expires_at"],
                    link=link,
                )
                self._email(f"invite:{row['id']}:{row['created_at'].isoformat()}", "invite", [row["email"]], email)
                self.db.invite_emailed(str(row["id"]))
        return len(rows)
