"""The scanners Rhino Gate runs on its side, so the customer installs nothing (docs/plan.md, toolchain).

Each runs on a checkout in the worker's sandbox, with a time limit, and reports only what touches files the pull
request changed. A tool that isn't installed is recorded as skipped, never as a pass.

Licences: Gitleaks (MIT), OSV-Scanner (Apache-2.0) and Opengrep (LGPL-2.1) are fine for a paid service. Opengrep runs
only Rhino Gate's own rules in worker/rules; Semgrep's registry rules are not licensed for use as a service.
"""

from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

from .model import Finding, Tier, ToolRun

RULES_DIR = Path(__file__).resolve().parents[3] / "rules"
TIMEOUT = 240
LOCKFILES = {
    "package-lock.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "requirements.txt",
    "poetry.lock",
    "uv.lock",
    "Pipfile.lock",
    "go.sum",
    "Gemfile.lock",
    "Cargo.lock",
    "composer.lock",
}


def _run(args: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
    # no shell, no inherited secrets: the checkout is untrusted
    env = {"PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": str(cwd)}
    return subprocess.run(args, cwd=cwd, capture_output=True, text=True, timeout=TIMEOUT, env=env, check=False)


def gitleaks(checkout: Path, changed: set[str]) -> tuple[list[Finding], ToolRun]:
    """Secrets in the files this pull request changed. Values are never kept: only the rule and where."""
    if not shutil.which("gitleaks"):
        return [], ToolRun(ok=False, error="not installed")
    start = time.monotonic()
    with tempfile.NamedTemporaryFile(suffix=".json") as report:
        proc = _run(
            [
                "gitleaks",
                "dir",
                ".",
                "--report-format",
                "json",
                "--report-path",
                report.name,
                "--redact",
                "--no-banner",
                "--exit-code",
                "0",
            ],
            checkout,
        )
        if proc.returncode != 0:
            return [], ToolRun(ok=False, seconds=time.monotonic() - start, error=proc.stderr[-500:])
        data = json.loads(Path(report.name).read_text() or "[]")
    out = []
    for leak in data:
        path = str(leak.get("File", "")).removeprefix("./")
        if path not in changed:
            continue
        out.append(
            Finding(
                tool="gitleaks",
                tier=Tier.T4,
                rule_id=str(leak.get("RuleID", "")),
                title=f"Secret in code: {leak.get('Description') or leak.get('RuleID')}",
                detail="A credential is committed. Treat it as leaked: rotate it, then remove it from the code.",
                path=path,
                line=leak.get("StartLine"),
                fix_prompt="Move this credential to an environment variable that is not committed, read it from there, "
                "and add the file pattern to .gitignore. Then tell me how to rotate the old credential.",
            )
        )
    return out, ToolRun(ok=True, findings=len(out), seconds=time.monotonic() - start)


def osv_scanner(checkout: Path, changed: set[str]) -> tuple[list[Finding], ToolRun]:
    """Known vulnerabilities in dependencies, when the pull request touches a lockfile."""
    touched = sorted(p for p in changed if Path(p).name in LOCKFILES)
    if not touched:
        return [], ToolRun(ok=True, error="no lockfile changed")
    if not shutil.which("osv-scanner"):
        return [], ToolRun(ok=False, error="not installed")
    start = time.monotonic()
    args = ["osv-scanner", "scan", "--format", "json"]
    for p in touched:
        args += ["--lockfile", p]
    proc = _run(args, checkout)
    try:
        data = json.loads(proc.stdout or "{}")
    except json.JSONDecodeError:
        return [], ToolRun(ok=False, seconds=time.monotonic() - start, error=proc.stderr[-500:])
    out = []
    for result in data.get("results", []):
        source = str(result.get("source", {}).get("path", "")).removeprefix(str(checkout) + "/")
        for pkg in result.get("packages", []):
            name = pkg.get("package", {}).get("name", "?")
            version = pkg.get("package", {}).get("version", "?")
            vulns = pkg.get("vulnerabilities", [])
            if not vulns:
                continue
            severe = any(_cvss(v) >= 7.0 for v in vulns)
            ids = ", ".join(v.get("id", "") for v in vulns[:5])
            out.append(
                Finding(
                    tool="osv-scanner",
                    tier=Tier.T3 if severe else Tier.T2,
                    rule_id=ids,
                    title=f"Vulnerable dependency: {name} {version}",
                    detail=f"Known issues: {ids}." + (" At least one is rated high or critical." if severe else ""),
                    path=source,
                    fix_prompt=f"Upgrade {name} from {version} to the nearest version without known vulnerabilities "
                    f"({ids}), update the lockfile, and tell me if anything else needs to change.",
                )
            )
    return out, ToolRun(ok=True, findings=len(out), seconds=time.monotonic() - start)


def _cvss(vuln: dict) -> float:
    for sev in vuln.get("severity", []) or []:
        score = str(sev.get("score", ""))
        try:
            return float(score)
        except ValueError:
            continue
    db = (vuln.get("database_specific") or {}).get("severity", "")
    return {"CRITICAL": 9.0, "HIGH": 7.5, "MODERATE": 5.0, "MEDIUM": 5.0, "LOW": 2.0}.get(str(db).upper(), 0.0)


def opengrep(checkout: Path, changed: set[str]) -> tuple[list[Finding], ToolRun]:
    """Static analysis with Rhino Gate's own rules (worker/rules), on the changed files only."""
    targets = [p for p in sorted(changed) if (checkout / p).is_file()]
    if not targets:
        return [], ToolRun(ok=True, error="nothing to scan")
    binary = shutil.which("opengrep")
    if not binary:
        return [], ToolRun(ok=False, error="not installed")
    start = time.monotonic()
    proc = _run(
        [binary, "scan", "--config", str(RULES_DIR), "--json", "--quiet", "--metrics", "off", *targets], checkout
    )
    try:
        data = json.loads(proc.stdout or "{}")
    except json.JSONDecodeError:
        return [], ToolRun(ok=False, seconds=time.monotonic() - start, error=proc.stderr[-500:])
    out = []
    for r in data.get("results", []):
        extra = r.get("extra", {})
        meta = extra.get("metadata", {})
        tier = Tier.from_db(str(meta.get("rhino_tier", "t2")))
        out.append(
            Finding(
                tool="opengrep",
                tier=tier,
                rule_id=str(r.get("check_id", "")).rsplit(".", 1)[-1],
                title=str(meta.get("title") or extra.get("message", "")).strip()[:200],
                detail=str(extra.get("message", "")).strip(),
                path=str(r.get("path", "")),
                line=(r.get("start") or {}).get("line"),
                fix_prompt=str(meta.get("fix_prompt", "")),
            )
        )
    return out, ToolRun(ok=True, findings=len(out), seconds=time.monotonic() - start)
