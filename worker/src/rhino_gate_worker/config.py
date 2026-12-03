"""Worker settings, from the environment (RG_ prefix) or worker/.env. See .env.example at the repo root."""

from __future__ import annotations

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="RG_", env_file=".env", extra="ignore")

    # Postgres, as a role that can use the private schema (the Supabase "postgres" user, or a dedicated worker role)
    database_url: str = Field(default="postgresql://postgres:postgres@127.0.0.1:54432/postgres")

    # the GitHub App (docs/github-app.md)
    github_app_id: str = ""
    github_private_key: str = ""  # PEM; literal \n sequences are turned into newlines
    github_api: str = "https://api.github.com"
    check_name: str = "Rhino Gate"

    # the AI draft review: optional, the review goes on without it
    anthropic_api_key: str = ""
    ai_model: str = "claude-sonnet-5-5"

    # where customers manage businesses; linked from PR comments
    portal_url: str = "http://localhost:3000"

    # alert emails through Resend: optional, nothing is emailed without a key
    resend_api_key: str = ""
    email_from: str = "Rhino Gate <alerts@rhino-gate.com>"
    # comma-separated: staff alerts go to the customer's reviewers and leads (Staff page); these addresses only when
    # nobody on the staff has an email address for it
    staff_emails: str = ""
    due_soon_minutes: int = 60

    @property
    def staff_email_list(self) -> list[str]:
        return [e.strip() for e in self.staff_emails.split(",") if e.strip()]

    poll_seconds: float = 5.0
    lock_seconds: int = 600
    sla_sweep_seconds: int = 60
    workdir: str = "/tmp/rhino-gate"  # noqa: S108 - per-job folders inside are mkdtemp

    @property
    def private_key_pem(self) -> str:
        return self.github_private_key.replace("\\n", "\n")
