"""Masking secrets in code before it's saved for reviewers. Pure.

Two sources: lines a scanner reported as a secret (Gitleaks findings, by path and line), and well-known key shapes
that are never safe to store. The masked text keeps its line count, so line numbers still match GitHub."""

from __future__ import annotations

import re
from collections.abc import Set

MASK = "[secret hidden by Rhino Gate]"

KEY_SHAPES = re.compile(
    "|".join(
        [
            r"-----BEGIN [A-Z ]*PRIVATE KEY-----",
            r"\bAKIA[0-9A-Z]{16}\b",  # AWS access key id
            r"\b(sk|rk)_(live|test)_[0-9A-Za-z]{10,}",  # Stripe
            r"\bgh[pousr]_[0-9A-Za-z]{30,}",  # GitHub tokens
            r"\bgithub_pat_[0-9A-Za-z_]{30,}",
            r"\bxox[abprs]-[0-9A-Za-z-]{10,}",  # Slack
            r"\bAIza[0-9A-Za-z_\-]{35}\b",  # Google API key
            r"\bsk-(ant-|proj-)?[0-9A-Za-z_\-]{20,}",  # OpenAI / Anthropic
            r"\bsb_secret_[0-9A-Za-z_\-]{10,}",  # Supabase secret key
            r"\beyJ[0-9A-Za-z_\-]{10,}\.eyJ[0-9A-Za-z_\-]{20,}\.[0-9A-Za-z_\-]{10,}",  # JWTs (service_role keys)
            r"\bre_[0-9A-Za-z]{8,}_[0-9A-Za-z]{16,}",  # Resend
        ]
    )
)
# a private key block: mask everything up to its END line
KEY_BLOCK = re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(-----END [A-Z ]*PRIVATE KEY-----|\Z)", re.S)


def mask_line(text: str) -> str:
    return KEY_SHAPES.sub(MASK, text)


def mask_text(text: str, secret_lines: Set[int] = frozenset()) -> str:
    """Mask a whole file. secret_lines are 1-based line numbers a scanner flagged."""
    text = KEY_BLOCK.sub(lambda m: "\n".join(MASK for _ in m.group(0).split("\n")), text)
    lines = text.split("\n")
    out = [MASK if i in secret_lines else mask_line(line) for i, line in enumerate(lines, start=1)]
    return "\n".join(out)


def mask_patch(patch: str, secret_lines: Set[int] = frozenset()) -> str:
    """Mask a unified diff. secret_lines are line numbers in the new file; removed lines are masked by shape only."""
    out: list[str] = []
    new_line = 0
    in_key = False
    for raw in patch.split("\n"):
        if raw.startswith("@@"):
            try:
                new_line = int(raw.split("+", 1)[1].split(" ", 1)[0].split(",")[0]) - 1
            except (IndexError, ValueError):
                new_line = 0
            out.append(raw)
            continue
        prefix, body = (raw[:1], raw[1:]) if raw[:1] in ("+", "-", " ") else ("", raw)
        if prefix in ("+", " "):
            new_line += 1
        if "PRIVATE KEY-----" in body and "BEGIN" in body:
            in_key = True
        if in_key or (prefix in ("+", " ") and new_line in secret_lines):
            body = MASK
        else:
            body = mask_line(body)
        if in_key and "END" in raw and "PRIVATE KEY-----" in raw:
            in_key = False
        out.append(prefix + body)
    return "\n".join(out)
