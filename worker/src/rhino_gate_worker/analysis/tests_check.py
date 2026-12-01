"""Are there tests, and do the risky changes have any? Reads the checkout; runs nothing.

Running the customer's tests and measuring coverage of changed lines is the next step (docs/plan.md); it needs a
locked-down container per job, because it executes their code.
"""

from __future__ import annotations

import json
from pathlib import Path, PurePosixPath

from .model import ChangedFile, Finding, Tier
from .rules import is_test_file, path_tier

FRAMEWORKS_JS = ("vitest", "jest", "mocha", "@playwright/test", "cypress", "ava")
SKIP_DIRS = {"node_modules", ".git", ".next", "dist", "build", ".venv", "venv", "__pycache__"}


def detect_framework(checkout: Path) -> str | None:
    pkg = checkout / "package.json"
    if pkg.is_file():
        try:
            data = json.loads(pkg.read_text())
        except (json.JSONDecodeError, OSError):
            data = {}
        deps = {**data.get("dependencies", {}), **data.get("devDependencies", {})}
        for name in FRAMEWORKS_JS:
            if name in deps:
                return name
    for name in ("pyproject.toml", "requirements.txt", "requirements-dev.txt", "pytest.ini", "setup.cfg"):
        f = checkout / name
        if f.is_file() and "pytest" in f.read_text(errors="ignore"):
            return "pytest"
    if (checkout / "go.mod").is_file():
        return "go test"
    return None


def count_test_files(checkout: Path, limit: int = 5000) -> int:
    n = 0
    for p in checkout.rglob("*"):
        if n >= limit:
            break
        if any(part in SKIP_DIRS for part in p.parts):
            continue
        if p.is_file() and is_test_file(str(p.relative_to(checkout))):
            n += 1
    return n


def check(checkout: Path | None, files: list[ChangedFile]) -> tuple[dict, list[Finding]]:
    framework = detect_framework(checkout) if checkout else None
    test_files = count_test_files(checkout) if checkout else 0
    changed_tests = {PurePosixPath(f.path).name.split(".")[0] for f in files if is_test_file(f.path)}
    risky_untested = [
        f.path
        for f in files
        if f.status != "removed"
        and not is_test_file(f.path)
        and path_tier(f.path)[0] >= Tier.T2
        and PurePosixPath(f.path).suffix in {".ts", ".tsx", ".js", ".jsx", ".py", ".go", ".rb"}
        and PurePosixPath(f.path).stem not in changed_tests
    ]
    summary = {"framework": framework, "test_files": test_files, "risky_changes_without_tests": risky_untested[:20]}
    findings: list[Finding] = []
    if checkout and framework is None and test_files == 0:
        findings.append(
            Finding(
                tool="tests",
                tier=Tier.T0,  # a note about the repository, not a risk in this change
                severity="medium",
                title="No automated tests in this repository",
                detail="Nothing checks that a change didn't break login, payments or data access. Every AI edit is a "
                "leap of faith.",
                fix_prompt="Set up a test framework for this project (Vitest for TypeScript, pytest for Python) and "
                "write tests for the most important flows: signing in, payments and anything that reads "
                "or writes customer data.",
            )
        )
    elif risky_untested:
        findings.append(
            Finding(
                tool="tests",
                tier=Tier.T0,  # a note about the repository, not a risk in this change
                severity="low",
                title=f"{len(risky_untested)} sensitive file(s) changed without matching tests",
                detail="Changed: " + ", ".join(risky_untested[:5]) + ("…" if len(risky_untested) > 5 else ""),
                fix_prompt="Write tests for the changes in "
                + ", ".join(risky_untested[:5])
                + ". Cover the success case and what happens when the caller isn't allowed.",
            )
        )
    return summary, findings
