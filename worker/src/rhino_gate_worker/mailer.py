"""Sending email through Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email)."""

from __future__ import annotations

from typing import Protocol

import httpx


class MailError(Exception):
    pass


class Mailer(Protocol):
    def send(self, *, to: list[str], subject: str, html: str, text: str, idempotency_key: str) -> str: ...


class ResendMailer:
    def __init__(
        self, api_key: str, sender: str, client: httpx.Client | None = None, api: str = "https://api.resend.com"
    ):
        self.sender, self.api = sender, api.rstrip("/")
        self.http = client or httpx.Client(timeout=20)
        self.headers = {"Authorization": f"Bearer {api_key}", "User-Agent": "rhino-gate"}

    def send(self, *, to: list[str], subject: str, html: str, text: str, idempotency_key: str) -> str:
        res = self.http.post(
            f"{self.api}/emails",
            headers={**self.headers, "Idempotency-Key": idempotency_key[:256]},
            json={"from": self.sender, "to": to, "subject": subject, "html": html, "text": text},
        )
        if res.status_code >= 400:
            raise MailError(f"Resend {res.status_code}: {res.text[:300]}")
        return str(res.json().get("id", ""))
