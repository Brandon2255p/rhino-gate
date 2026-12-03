"""What reviewers can read of a pull request (private.review_snapshots): the diff of every changed file, the full
text of the risky ones for context, and the repository's file list. Pure, apart from read_text()."""

from __future__ import annotations

from collections import defaultdict
from pathlib import Path

from .analysis.model import ChangedFile, Finding, Reason, Tier
from .redact import mask_patch, mask_text

MAX_BYTES = 300_000  # bigger files aren't shown in full
MAX_FULL_FILES = 30  # full text of at most this many changed files per snapshot


def read_text(root: Path, path: str) -> tuple[str, str | None]:
    """(status, text) of a file in a checkout: ready, missing, binary or too_large."""
    target = (root / path).resolve()
    if not target.is_relative_to(root.resolve()) or not target.is_file() or target.is_symlink():
        return "missing", None
    if target.stat().st_size > MAX_BYTES:
        return "too_large", None
    return classify(target.read_bytes())


def classify(data: bytes) -> tuple[str, str | None]:
    if len(data) > MAX_BYTES:
        return "too_large", None
    if b"\x00" in data[:8000]:
        return "binary", None
    return "ready", data.decode("utf-8", errors="replace")


def secret_lines(findings: list[Finding]) -> dict[str, set[int]]:
    """Lines Gitleaks reported as secrets, by path."""
    out: dict[str, set[int]] = defaultdict(set)
    for f in findings:
        if f.tool == "gitleaks" and f.path and f.line:
            out[f.path].add(f.line)
    return out


def file_risk(files: list[ChangedFile], reasons: list[Reason]) -> dict[str, tuple[Tier, list[str]]]:
    risk: dict[str, tuple[Tier, list[str]]] = {f.path: (Tier.T0, []) for f in files}
    for r in reasons:
        if r.path in risk:
            tier, why = risk[r.path]
            risk[r.path] = (max(tier, r.tier), [*why, r.reason] if r.reason not in why else why)
    return risk


def full_text_paths(files: list[ChangedFile], reasons: list[Reason]) -> list[str]:
    """The changed files worth showing in full: medium risk and up, riskiest first."""
    risk = file_risk(files, reasons)
    keep = [f.path for f in files if f.status != "removed" and risk[f.path][0] >= Tier.T2]
    return sorted(keep, key=lambda p: (-int(risk[p][0]), p))[:MAX_FULL_FILES]


def build_files(
    files: list[ChangedFile],
    reasons: list[Reason],
    findings: list[Finding],
    contents: dict[str, tuple[str, str | None]],
) -> list[dict]:
    """The snapshot's file entries, riskiest first, with secrets masked."""
    risk, secrets = file_risk(files, reasons), secret_lines(findings)
    out = []
    for f in sorted(files, key=lambda f: (-int(risk[f.path][0]), f.path)):
        tier, why = risk[f.path]
        status, text = contents.get(f.path, ("", None))
        out.append(
            {
                "path": f.path,
                "previous_path": f.previous_path,
                "status": f.status,
                "additions": f.additions,
                "deletions": f.deletions,
                "patch": mask_patch(f.patch, secrets.get(f.path, set())) if f.patch else "",
                "risk": tier.db,
                "reasons": why,
                "content_status": status or None,
                "content": mask_text(text, secrets.get(f.path, set())) if text is not None else None,
            }
        )
    return out
