"""Everything the worker reads and writes in Postgres. Plain SQL with psycopg; the worker connects as a role that
bypasses row-level security and can use the private schema, so every query names the account it acts for."""

from __future__ import annotations

import json
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime
from typing import Any

import psycopg
from psycopg.rows import dict_row

from .analysis.model import Analysis
from .decide import TaskSpec

Row = dict[str, Any]


class Database:
    def __init__(self, url: str):
        self.url = url
        self.conn: psycopg.Connection = psycopg.connect(url, autocommit=True, row_factory=dict_row)

    @contextmanager
    def tx(self) -> Iterator[psycopg.Connection]:
        with self.conn.transaction():
            yield self.conn

    def one(self, sql: str, params: tuple | dict = ()) -> Row | None:
        return self.conn.execute(sql, params).fetchone()

    def all(self, sql: str, params: tuple | dict = ()) -> list[Row]:
        return self.conn.execute(sql, params).fetchall()

    # queue
    def claim(self, limit: int, lock_seconds: int) -> list[Row]:
        return self.all("select * from private.claim_jobs(%s, %s)", (limit, lock_seconds))

    def done(self, job_id: int) -> None:
        self.conn.execute("select private.job_done(%s)", (job_id,))

    def retry(self, job_id: int, delay: int, error: str) -> None:
        self.conn.execute("select private.job_retry(%s, %s, %s)", (job_id, delay, error))

    def enqueue(self, kind: str, pull_request_id: str | None, payload: dict) -> None:
        self.conn.execute("select private.enqueue_job(%s, %s, %s)", (kind, pull_request_id, json.dumps(payload)))

    # installations and repositories
    def upsert_installation(self, installation_id: int, login: str, account_type: str) -> None:
        self.conn.execute(
            """insert into public.github_installations (installation_id, github_login, github_account_type)
               values (%s, %s, %s)
               on conflict (installation_id) do update
               set github_login = excluded.github_login, deleted_at = null, suspended_at = null""",
            (installation_id, login, account_type),
        )

    def mark_installation(self, installation_id: int, column: str, value: datetime | None) -> None:
        if column not in ("deleted_at", "suspended_at"):
            raise ValueError(column)
        self.conn.execute(
            f"update public.github_installations set {column} = %s where installation_id = %s",  # noqa: S608
            (value, installation_id),
        )
        if column == "deleted_at" and value is not None:
            self.conn.execute(
                "update public.repositories set active = false where installation_id = %s", (installation_id,)
            )

    def upsert_repository(self, installation_id: int, repo: dict) -> None:
        self.conn.execute(
            """insert into public.repositories (github_repo_id, installation_id, account_id, full_name, private)
               values (%s, %s, (select account_id from public.github_installations where installation_id = %s), %s, %s)
               on conflict (github_repo_id) do update
               set installation_id = excluded.installation_id, full_name = excluded.full_name,
                   private = excluded.private, active = true,
                   account_id = coalesce(public.repositories.account_id, excluded.account_id)""",
            (repo["id"], installation_id, installation_id, repo["full_name"], bool(repo.get("private", True))),
        )

    def deactivate_repository(self, github_repo_id: int) -> None:
        self.conn.execute("update public.repositories set active = false where github_repo_id = %s", (github_repo_id,))

    def repository_by_github_id(self, github_repo_id: int) -> Row | None:
        return self.one("select * from public.repositories where github_repo_id = %s", (github_repo_id,))

    # pull requests
    def upsert_pull_request(self, repo: Row, pr: dict) -> Row:
        state = "merged" if pr.get("merged") else pr.get("state", "open")
        row = self.one(
            """insert into public.pull_requests
                 (repository_id, account_id, business_id, number, title, author_login, html_url, head_sha, base_ref,
                  is_draft, state)
               values (%(repo)s, %(account)s, %(business)s, %(number)s, %(title)s, %(author)s, %(url)s, %(sha)s,
                       %(base)s, %(draft)s, %(state)s)
               on conflict (repository_id, number) do update
               set title = excluded.title, html_url = excluded.html_url, head_sha = excluded.head_sha,
                   base_ref = excluded.base_ref, is_draft = excluded.is_draft, state = excluded.state,
                   account_id = excluded.account_id, business_id = excluded.business_id
               returning *""",
            {
                "repo": repo["id"],
                "account": repo["account_id"],
                "business": repo["business_id"],
                "number": pr["number"],
                "title": pr.get("title", "")[:500],
                "author": pr.get("user", {}).get("login", ""),
                "url": pr.get("html_url", ""),
                "sha": pr["head"]["sha"],
                "base": pr.get("base", {}).get("ref", ""),
                "draft": bool(pr.get("draft")),
                "state": state,
            },
        )
        if row is None:
            raise RuntimeError("upsert returned nothing")
        return row

    def pr_context(self, pr_id: str) -> Row | None:
        """The pull request with its repository, installation and business, in one row."""
        return self.one(
            """select p.*, r.full_name as repo, r.installation_id, r.default_branch,
                      b.id as b_id, b.name as b_name, b.plan as b_plan, b.sla_hours as b_sla_hours,
                      b.sla_fallback as b_sla_fallback, row_to_json(b) as business
               from public.pull_requests p
               join public.repositories r on r.id = p.repository_id
               left join public.businesses b on b.id = p.business_id
               where p.id = %s""",
            (pr_id,),
        )

    def close_if_pending(self, pr_id: str) -> None:
        """A pull request that closed before it was analysed shows as closed, not queued."""
        self.conn.execute(
            "update public.pull_requests set status = 'closed' where id = %s and status in ('queued', 'analysing')",
            (pr_id,),
        )

    def update_pr(self, pr_id: str, **fields: Any) -> None:
        if not fields:
            return
        cols = ", ".join(f"{k} = %({k})s" for k in fields)
        self.conn.execute(
            f"update public.pull_requests set {cols} where id = %(id)s",  # noqa: S608
            {**fields, "id": pr_id},
        )

    def knowledge(self, business_id: str | None) -> list[Row]:
        if not business_id:
            return []
        return self.all(
            """select kind, title, body from public.business_knowledge where business_id = %s
                           order by updated_at desc limit 20""",
            (business_id,),
        )

    def last_approval(self, pr_id: str) -> Row | None:
        return self.one(
            """select * from public.reviews where pull_request_id = %s
                           and decision in ('approve', 'approve_with_notes') order by created_at desc limit 1""",
            (pr_id,),
        )

    def open_secret_findings(self, pr_id: str) -> int:
        row = self.one(
            """select count(*) n from public.findings f
                          join public.analyses a on a.id = f.analysis_id
                          where f.pull_request_id = %s and f.tool = 'gitleaks' and f.dismissed_at is null
                            and a.id = (select id from public.analyses where pull_request_id = %s
                                        order by created_at desc limit 1)""",
            (pr_id, pr_id),
        )
        return int(row["n"]) if row else 0

    def save_analysis(self, pr: Row, analysis: Analysis) -> str:
        with self.tx():
            row = self.one(
                """insert into public.analyses (pull_request_id, account_id, head_sha, risk_tier, tier_reasons, tools,
                     tests, files_changed, lines_changed, effort_minutes, ai_model, ai_draft)
                   values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) returning id""",
                (
                    pr["id"],
                    pr["account_id"],
                    pr["head_sha"],
                    analysis.tier.db,
                    json.dumps([r.to_json() for r in analysis.reasons]),
                    json.dumps({k: v.to_json() for k, v in analysis.tools.items()}),
                    json.dumps(analysis.tests),
                    analysis.files_changed,
                    analysis.lines_changed,
                    analysis.effort_minutes,
                    analysis.ai_model,
                    analysis.ai_draft,
                ),
            )
            if row is None:
                raise RuntimeError("insert returned nothing")
            for f in analysis.findings:
                self.conn.execute(
                    """insert into public.findings (analysis_id, pull_request_id, account_id, tool, rule_id, severity,
                         tier, path, line, title, detail, fix_prompt)
                       values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                    (
                        row["id"],
                        pr["id"],
                        pr["account_id"],
                        f.tool,
                        f.rule_id,
                        f.severity,
                        f.tier.db,
                        f.path,
                        f.line,
                        f.title,
                        f.detail,
                        f.fix_prompt,
                    ),
                )
            return str(row["id"])

    # tasks and audit
    def upsert_task(self, spec: TaskSpec, pr: Row, effort_minutes: int | None = None, notes: str = "") -> Row:
        """The open task of this kind for the pull request, created or updated: {id, assignee_id, created}."""
        return self.one(
            """insert into public.tasks (kind, priority, title, notes, account_id, business_id, pull_request_id,
                                         due_at, effort_minutes)
               values (%s, %s, %s, %s, %s, %s, %s, %s, %s)
               on conflict (pull_request_id, kind) where status <> 'done' do update
               set priority = least(public.tasks.priority, excluded.priority), title = excluded.title,
                   due_at = excluded.due_at, effort_minutes = excluded.effort_minutes,
                   notes = case when excluded.notes = '' then public.tasks.notes else excluded.notes end
               returning id, assignee_id, (xmax = 0) as created""",
            (
                spec.kind,
                spec.priority,
                spec.title,
                notes,
                pr["account_id"],
                pr["business_id"],
                pr["id"],
                spec.due_at,
                effort_minutes,
            ),
        )

    def close_tasks(self, pr_id: str, kinds: tuple[str, ...]) -> None:
        self.conn.execute(
            """update public.tasks set status = 'done', done_at = now()
                             where pull_request_id = %s and status <> 'done' and kind = any(%s)""",
            (pr_id, list(kinds)),
        )

    def bump_task(self, pr_id: str) -> None:
        self.conn.execute(
            """update public.tasks set priority = 0, title = 'URGENT: ' || title
                             where pull_request_id = %s and status <> 'done' and kind = 'review'
                               and title not like 'URGENT:%%'""",
            (pr_id,),
        )

    # code reviewers read (private.review_snapshots, private.file_snapshots)
    def save_snapshot(self, pr_id: str, head_sha: str, files: list[dict], tree: list[str], truncated: bool) -> None:
        self.conn.execute(
            """insert into private.review_snapshots (pull_request_id, head_sha, files, tree, tree_truncated)
               values (%s, %s, %s, %s, %s)
               on conflict (pull_request_id, head_sha) do update
               set files = excluded.files, tree = excluded.tree, tree_truncated = excluded.tree_truncated,
                   created_at = now()""",
            (pr_id, head_sha, json.dumps(files), tree, truncated),
        )

    def claim_file_requests(self, limit: int) -> list[Row]:
        return self.all("select * from private.claim_file_requests(%s)", (limit,))

    def file_fetched(self, pr_id: str, head_sha: str, path: str, status: str, content: str | None) -> None:
        self.conn.execute(
            """update private.file_snapshots set status = %s, content = %s, fetched_at = now(), locked_until = null
               where pull_request_id = %s and head_sha = %s and path = %s""",
            (status, content, pr_id, head_sha, path),
        )

    def secret_lines(self, pr_id: str, path: str) -> set[int]:
        rows = self.all(
            """select distinct line from public.findings
               where pull_request_id = %s and path = %s and tool = 'gitleaks' and line is not null""",
            (pr_id, path),
        )
        return {int(r["line"]) for r in rows}

    def purge_code(self) -> int:
        row = self.one("select private.purge_code_snapshots() as n")
        return int(row["n"]) if row else 0

    # alert emails (private.email_outbox)
    def queue_email(self, key: str, kind: str, to: list[str], subject: str, html: str, text: str) -> bool:
        """Queue an email once per key. False when it was already queued (or there's nobody to send it to)."""
        if not to:
            return False
        row = self.one(
            """insert into private.email_outbox (dedupe_key, kind, to_addresses, subject, html, body_text)
               values (%s, %s, %s, %s, %s, %s) on conflict (dedupe_key) do nothing returning id""",
            (key, kind, to, subject, html, text),
        )
        return row is not None

    def claim_emails(self, limit: int) -> list[Row]:
        return self.all("select * from private.claim_emails(%s)", (limit,))

    def email_sent(self, email_id: int, provider_id: str) -> None:
        self.conn.execute(
            "update private.email_outbox set sent_at = now(), provider_id = %s, last_error = null where id = %s",
            (provider_id, email_id),
        )

    def email_failed(self, email_id: int, error: str, retry_seconds: int) -> None:
        self.conn.execute(
            """update private.email_outbox set last_error = %s, next_attempt_at = now() + make_interval(secs => %s)
               where id = %s""",
            (error[:1000], retry_seconds, email_id),
        )

    def account_emails(self, account_id: str | None) -> list[str]:
        """Everyone in the customer's account: who hears about critical findings and decisions."""
        if not account_id:
            return []
        rows = self.all(
            """select distinct u.email from public.account_members m join auth.users u on u.id = m.profile_id
               where m.account_id = %s and u.email is not null order by u.email""",
            (account_id,),
        )
        return [r["email"] for r in rows]

    def held_due_soon(self, within_minutes: int) -> list[Row]:
        return self.all(
            """select p.id, p.sla_due_at, b.sla_fallback from public.pull_requests p
               join public.businesses b on b.id = p.business_id
               where p.status = 'held' and p.state = 'open'
                 and p.sla_due_at > now() and p.sla_due_at <= now() + make_interval(mins => %s)""",
            (within_minutes,),
        )

    # team invites (public.account_invites)
    def staff_emails(self, account_id: str | None, *, assignee_id: str | None = None, leads: bool = False) -> list[str]:
        """Staff who hear about a customer's pull request: the task's assignee and the customer's reviewers. Leads too
        when `leads` (critical findings), or when nobody is assigned to the customer."""
        rows = self.all(
            """select distinct u.email
               from public.admins a join auth.users u on u.id = a.profile_id
               where u.email is not null and (
                 a.profile_id = %(assignee)s
                 or exists (select 1 from public.staff_assignments s
                            where s.profile_id = a.profile_id and s.account_id = %(account)s)
                 or (a.role = 'lead' and (%(leads)s or not exists (
                       select 1 from public.staff_assignments s where s.account_id = %(account)s)))
               )
               order by u.email""",
            {"assignee": assignee_id, "account": account_id, "leads": leads},
        )
        return [r["email"] for r in rows]

    def unsent_staff_invites(self, limit: int) -> list[Row]:
        """Leads' staff invitations not emailed yet: new people (pending) and existing sign-ins (already accepted)."""
        return self.all(
            """select i.id, i.email, i.role, i.created_at, i.expires_at, i.accepted_at,
                      coalesce(nullif(p.full_name, ''), p.email, 'Rhino Gate') as inviter
               from public.staff_invites i
               left join public.profiles p on p.id = i.invited_by
               where i.email_sent_at is null and i.revoked_at is null
                 and (i.accepted_at is not null or i.expires_at > now())
                 and i.created_at > now() - interval '14 days'
               order by i.created_at limit %s
               for update of i skip locked""",
            (limit,),
        )

    def staff_invite_emailed(self, invite_id: str) -> None:
        self.conn.execute("update public.staff_invites set email_sent_at = now() where id = %s", (invite_id,))

    def unsent_invites(self, limit: int) -> list[Row]:
        return self.all(
            """select i.id, i.email, i.role, i.created_at, i.expires_at, a.name as account_name,
                      coalesce(nullif(p.full_name, ''), p.email, 'Someone') as inviter
               from public.account_invites i
               join public.accounts a on a.id = i.account_id
               left join public.profiles p on p.id = i.invited_by
               where i.email_sent_at is null and i.accepted_at is null and i.revoked_at is null
                 and i.expires_at > now()
               order by i.created_at limit %s
               for update of i skip locked""",
            (limit,),
        )

    def invite_emailed(self, invite_id: str) -> None:
        self.conn.execute("update public.account_invites set email_sent_at = now() where id = %s", (invite_id,))

    def audit(self, account_id: str | None, action: str, detail: dict) -> None:
        self.conn.execute(
            "insert into public.audit_log (account_id, action, detail) values (%s, %s, %s)",
            (account_id, action, json.dumps(detail, default=str)),
        )

    # decisions and the SLA
    def review_with_reviewer(self, review_id: str) -> Row | None:
        return self.one(
            """select r.*, coalesce(nullif(p.full_name, ''), p.email, 'Rhino Gate') as reviewer
                           from public.reviews r left join public.profiles p on p.id = r.reviewer_id
                           where r.id = %s""",
            (review_id,),
        )

    def mark_published(self, review_id: str) -> None:
        self.conn.execute("update public.reviews set published_at = now() where id = %s", (review_id,))

    def held_past_sla(self) -> list[Row]:
        return self.all("""select p.id from public.pull_requests p
                           join public.businesses b on b.id = p.business_id
                           where p.status = 'held' and p.state = 'open' and p.sla_due_at < now()
                             and b.sla_fallback = 'release_with_warning'""")
