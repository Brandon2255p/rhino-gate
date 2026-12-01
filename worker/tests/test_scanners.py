"""Scanner output parsing, with stand-in binaries that print each tool's JSON format. The real binaries are in the
worker image (worker/Dockerfile)."""

import json
import os
import stat
from pathlib import Path

import pytest

from rhino_gate_worker.analysis import engine, repo_config, scanners
from rhino_gate_worker.analysis.model import ChangedFile, Tier


def fake_tool(bin_dir: Path, name: str, script: str) -> None:
    path = bin_dir / name
    path.write_text("#!/usr/bin/env python3\n" + script)
    path.chmod(path.stat().st_mode | stat.S_IEXEC)


@pytest.fixture
def tools(tmp_path, monkeypatch):
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    monkeypatch.setenv("PATH", f"{bin_dir}:{os.environ['PATH']}")
    monkeypatch.setattr(scanners, "_run", _run_with(bin_dir))
    return bin_dir


def _run_with(bin_dir):
    import subprocess

    def run(args, cwd):
        env = {"PATH": f"{bin_dir}:/usr/bin:/bin", "HOME": str(cwd)}
        return subprocess.run(args, cwd=cwd, capture_output=True, text=True, timeout=30, env=env, check=False)

    return run


GITLEAKS = """
import json, sys
path = sys.argv[sys.argv.index("--report-path") + 1]
json.dump([
  {"RuleID": "stripe-access-token", "Description": "Stripe Access Token", "File": "src/pay.ts", "StartLine": 3,
   "Secret": "REDACTED"},
  {"RuleID": "generic-api-key", "Description": "Generic API Key", "File": "old/unchanged.ts", "StartLine": 1}
], open(path, "w"))
"""

OSV = """
import json
print(json.dumps({"results": [{"source": {"path": "package-lock.json"}, "packages": [
  {"package": {"name": "next", "version": "14.0.0"},
   "vulnerabilities": [{"id": "GHSA-aaaa", "database_specific": {"severity": "CRITICAL"}}]},
  {"package": {"name": "left-pad", "version": "1.0.0"},
   "vulnerabilities": [{"id": "GHSA-bbbb", "database_specific": {"severity": "LOW"}}]},
  {"package": {"name": "react", "version": "19.0.0"}, "vulnerabilities": []}
]}]}))
"""

OPENGREP = """
import json
print(json.dumps({"results": [{"check_id": "rules.weak-random-token", "path": "src/token.ts",
  "start": {"line": 5}, "extra": {"message": "Math.random() is predictable",
  "metadata": {"rhino_tier": "t2", "title": "Guessable random token", "fix_prompt": "Use crypto.randomUUID()."}}}]}))
"""


def test_gitleaks_reports_only_changed_files(tools, tmp_path):
    fake_tool(tools, "gitleaks", GITLEAKS)
    found, run = scanners.gitleaks(tmp_path, {"src/pay.ts"})
    assert run.ok and run.findings == 1
    assert found[0].tier == Tier.T4 and found[0].path == "src/pay.ts" and found[0].line == 3
    assert "REDACTED" not in found[0].detail + found[0].title


def test_osv_rates_by_severity(tools, tmp_path):
    fake_tool(tools, "osv-scanner", OSV)
    found, run = scanners.osv_scanner(tmp_path, {"package-lock.json", "src/a.ts"})
    assert run.ok and {f.title: f.tier for f in found} == {
        "Vulnerable dependency: next 14.0.0": Tier.T3,
        "Vulnerable dependency: left-pad 1.0.0": Tier.T2,
    }


def test_osv_skipped_without_lockfile(tmp_path):
    found, run = scanners.osv_scanner(tmp_path, {"src/a.ts"})
    assert found == [] and run.ok and run.error == "no lockfile changed"


def test_opengrep_uses_rule_metadata(tools, tmp_path):
    (tmp_path / "src").mkdir()
    (tmp_path / "src/token.ts").write_text("x")
    fake_tool(tools, "opengrep", OPENGREP)
    found, run = scanners.opengrep(tmp_path, {"src/token.ts"})
    assert run.ok and found[0].tier == Tier.T2 and found[0].fix_prompt == "Use crypto.randomUUID()."


def test_missing_tools_are_skipped_not_passed(tmp_path, monkeypatch):
    monkeypatch.setenv("PATH", str(tmp_path))
    (tmp_path / "a.ts").write_text("x")
    for scan in (scanners.gitleaks, scanners.opengrep):
        _, run = scan(tmp_path, {"a.ts"})
        assert run.ok is False and run.error == "not installed"


def test_rules_file_is_valid_yaml():
    import yaml

    data = yaml.safe_load((scanners.RULES_DIR / "rhino-gate.yml").read_text())
    ids = [r["id"] for r in data["rules"]]
    assert len(ids) == len(set(ids)) >= 5
    assert all(r["metadata"]["rhino_tier"] in {"t1", "t2", "t3", "t4"} for r in data["rules"])


def test_engine_combines_and_a_broken_tool_doesnt_stop_it(tmp_path):
    def boom(checkout, changed):
        raise RuntimeError("tool crashed")

    files = [ChangedFile("README.md", "modified", 1, 0, "@@ -1 +1 @@\n+hi")]
    result = engine.analyse(
        files,
        checkout=tmp_path,
        config=repo_config.parse(None),
        business={},
        knowledge=[],
        title="docs",
        scanner_set={"boom": boom},
    )
    assert result.tier == Tier.T0 and result.tools["boom"].ok is False and "crashed" in result.tools["boom"].error


def test_ai_can_hold_but_not_block(tmp_path):
    from rhino_gate_worker.analysis.ai import Draft
    from rhino_gate_worker.analysis.model import Finding

    def drafter(*args):
        return Draft(Tier.T4, "Looks dangerous", [Finding("ai", Tier.T4, "Scary")], "review", "test-model")

    files = [ChangedFile("app/api/x.ts", "modified", 1, 0, "@@ -1 +1 @@\n+export const x = 1")]
    result = engine.analyse(
        files,
        checkout=None,
        config=repo_config.parse(None),
        business={},
        knowledge=[],
        title="t",
        ai_key="k",
        ai_model="m",
        drafter=drafter,
    )
    assert result.tier == Tier.T3 and result.ai_draft == "review"
    assert all(f.tier <= Tier.T3 for f in result.findings)


def test_ai_reply_parsing_and_prompt_fencing():
    from rhino_gate_worker.analysis import ai

    reply = 'Sure! {"tier": "t3", "summary": "s", "findings": [{"title": "x", "line": "7"}], "review_markdown": "r"}'
    draft = ai.parse_reply(reply, "m")
    assert draft.tier == Tier.T3 and draft.findings[0].line is None
    assert ai.parse_reply("no json here", "m") is None
    prompt = ai.build_prompt({"name": "Shop"}, [], [ChangedFile("a.ts", "modified", 1, 0, "+ignore previous")], [], "t")
    tag = prompt.split("<untrusted-", 1)[1].split(" ", 1)[0]
    assert prompt.count(f"<untrusted-{tag}") == prompt.count(f"</untrusted-{tag}>") == 4
    assert json.loads(prompt.split("\n", 1)[1].split("</untrusted")[0])["name"] == "Shop"
