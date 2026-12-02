"""The worker's command line. `rhino-gate-worker run` is what the container runs."""

from __future__ import annotations

import logging
import time

import typer

from .config import Settings
from .db import Database
from .github import GitHubApp
from .jobs import Worker
from .mailer import ResendMailer

app = typer.Typer(no_args_is_help=True, add_completion=False)


def _worker() -> Worker:
    settings = Settings()
    if not settings.github_app_id or not settings.github_private_key:
        raise typer.BadParameter("Set RG_GITHUB_APP_ID and RG_GITHUB_PRIVATE_KEY (see docs/github-app.md)")
    mailer = ResendMailer(settings.resend_api_key, settings.email_from) if settings.resend_api_key else None
    return Worker(
        Database(settings.database_url),
        GitHubApp(settings.github_app_id, settings.private_key_pem, settings.github_api),
        settings,
        mailer=mailer,
    )


@app.command()
def run() -> None:
    """Claim and process jobs until stopped; release overdue holds every minute."""
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    worker = _worker()
    log = logging.getLogger("rhino_gate.worker")
    if worker.mailer is None:
        log.info("worker started (alert emails off: set RG_RESEND_API_KEY)")
    elif not worker.settings.staff_email_list:
        log.info("worker started (founder emails on; set RG_STAFF_EMAILS for staff alerts)")
    else:
        log.info("worker started (alert emails to %s)", ", ".join(worker.settings.staff_email_list))
    last_sweep = 0.0
    while True:
        if time.monotonic() - last_sweep > worker.settings.sla_sweep_seconds:
            try:
                if released := worker.sla_sweep():
                    log.info("released %s hold(s) past their review window", released)
            except Exception:  # noqa: BLE001
                log.exception("SLA sweep failed")
            last_sweep = time.monotonic()
        if worker.run_once() == 0:
            time.sleep(worker.settings.poll_seconds)


@app.command()
def once() -> None:
    """Process the jobs that are due now, then exit (handy for debugging)."""
    logging.basicConfig(level=logging.INFO)
    worker = _worker()
    typer.echo(f"processed {worker.run_once(limit=50)} job(s), released {worker.sla_sweep()} hold(s)")


@app.command()
def check() -> None:
    """Check the settings: database reachable, GitHub App key valid."""
    settings = Settings()
    db = Database(settings.database_url)
    db.one("select count(*) from private.jobs")
    typer.echo("database: ok")
    gh = GitHubApp(settings.github_app_id, settings.private_key_pem, settings.github_api)
    info = gh._request("GET", "/app", bearer=gh.app_jwt())
    typer.echo(f"github app: ok ({info.get('slug') if isinstance(info, dict) else '?'})")
    if not settings.resend_api_key:
        typer.echo("email: off (set RG_RESEND_API_KEY to send alerts)")
    else:
        staff = ", ".join(settings.staff_email_list) or "nobody: set RG_STAFF_EMAILS"
        typer.echo(f"email: on, from {settings.email_from}, staff alerts to {staff}")


if __name__ == "__main__":
    app()
