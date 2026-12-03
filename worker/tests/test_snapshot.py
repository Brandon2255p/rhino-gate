"""Masking secrets and building the reviewer's snapshot (pure)."""

from __future__ import annotations

from pathlib import Path

from rhino_gate_worker.analysis.model import ChangedFile, Finding, Reason, Tier
from rhino_gate_worker.redact import MASK, mask_patch, mask_text
from rhino_gate_worker.snapshot import build_files, classify, full_text_paths, read_text

STRIPE = "sk_live_" + "51HqLyjWDarjtT1zdp7dcXYZ"
# a fake key, put together at runtime so the source doesn't look like a committed key to scanners (Rhino Gate's own)
KEY_LABEL = "RSA " + "PRIVATE KEY"
PEM = f"-----BEGIN {KEY_LABEL}-----\nMIIEow\nAAAA\n-----END {KEY_LABEL}-----"


def test_mask_text_keeps_line_numbers():
    text = f"a = 1\nkey = '{STRIPE}'\n{PEM}\npassword = 'hunter2'\nb = 2"
    masked = mask_text(text, secret_lines={8})
    lines = masked.split("\n")
    assert len(lines) == len(text.split("\n"))
    assert lines[0] == "a = 1" and lines[1] == f"key = '{MASK}'"
    assert lines[2:6] == [MASK] * 4  # the whole key block
    assert lines[6] == "password = 'hunter2'" and lines[7] == MASK  # flagged by a scanner


def test_mask_patch_by_new_line_number():
    patch = "@@ -1,2 +1,3 @@\n a = 1\n-old = 2\n+token = 'abc'\n+aws = 'AKIAIOSFODNN7EXAMPLE'"
    masked = mask_patch(patch, secret_lines={2}).split("\n")
    assert masked[0] == "@@ -1,2 +1,3 @@" and masked[1] == " a = 1" and masked[2] == "-old = 2"
    assert masked[3] == f"+{MASK}" and masked[4] == f"+aws = '{MASK}'"


def test_snapshot_orders_by_risk_and_keeps_risky_files_in_full(tmp_path: Path):
    files = [
        ChangedFile("README.md", "modified", 1, 0, "@@ -1 +1 @@\n+docs"),
        ChangedFile("lib/auth/session.ts", "modified", 1, 0, f"@@ -1 +1 @@\n+const k = '{STRIPE}'"),
        ChangedFile("lib/auth/old.ts", "removed", 0, 3, "@@ -1,3 +0,0 @@\n-x"),
    ]
    reasons = [
        Reason("path", Tier.T3, "sign-in and sessions", "lib/auth/session.ts"),
        Reason("path", Tier.T3, "sign-in and sessions", "lib/auth/old.ts"),
    ]
    assert full_text_paths(files, reasons) == ["lib/auth/session.ts"]  # removed files have no new text

    (tmp_path / "lib/auth").mkdir(parents=True)
    (tmp_path / "lib/auth/session.ts").write_text(f"const k = '{STRIPE}'\n")
    contents = {"lib/auth/session.ts": read_text(tmp_path, "lib/auth/session.ts")}
    findings = [Finding("gitleaks", Tier.T4, "A secret is in the code", path="lib/auth/session.ts", line=1)]
    entries = build_files(files, reasons, findings, contents)
    assert [e["path"] for e in entries] == ["lib/auth/old.ts", "lib/auth/session.ts", "README.md"]
    session = entries[1]
    assert session["risk"] == "t3" and session["reasons"] == ["sign-in and sessions"]
    assert STRIPE not in session["patch"] + session["content"] and session["content"] == f"{MASK}\n"


def test_read_text_refuses_escapes_binaries_and_big_files(tmp_path: Path):
    (tmp_path / "img.png").write_bytes(b"\x89PNG\x00\x00")
    (tmp_path / "big.txt").write_text("x" * 400_000)
    assert read_text(tmp_path, "../etc/passwd") == ("missing", None)
    assert read_text(tmp_path, "img.png") == ("binary", None)
    assert read_text(tmp_path, "big.txt") == ("too_large", None)
    assert classify(b"hello") == ("ready", "hello")
