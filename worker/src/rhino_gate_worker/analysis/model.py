"""The shapes analysis passes around. Plain dataclasses, no IO."""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import IntEnum


class Tier(IntEnum):
    """Risk of a change. Ordered, so max() gives the riskiest."""

    T0 = 0  # trivial: docs, styling, tests
    T1 = 1  # low: ordinary app code
    T2 = 2  # medium: endpoints, queries, dependencies, config
    T3 = 3  # high: auth, payments, personal data, security rules, infra, CI
    T4 = 4  # critical: stop the line

    @property
    def db(self) -> str:
        return f"t{int(self)}"

    @classmethod
    def from_db(cls, value: str) -> Tier:
        return cls(int(value.removeprefix("t")))

    @property
    def label(self) -> str:
        return {0: "Trivial", 1: "Low", 2: "Medium", 3: "High", 4: "Critical"}[int(self)]


SEVERITY_FOR_TIER = {Tier.T0: "info", Tier.T1: "low", Tier.T2: "medium", Tier.T3: "high", Tier.T4: "critical"}


@dataclass(frozen=True)
class ChangedFile:
    """One file in a pull request, as GitHub's pulls/{n}/files reports it."""

    path: str
    status: str  # added, modified, removed, renamed, ...
    additions: int = 0
    deletions: int = 0
    patch: str = ""  # unified diff; GitHub leaves it out for very large or binary files
    previous_path: str | None = None

    def added_lines(self) -> list[tuple[int, str]]:
        """(line number in the new file, text) for each added line."""
        return _diff_lines(self.patch)[0]

    def removed_lines(self) -> list[str]:
        return _diff_lines(self.patch)[1]


def _diff_lines(patch: str) -> tuple[list[tuple[int, str]], list[str]]:
    added: list[tuple[int, str]] = []
    removed: list[str] = []
    new_line = 0
    for raw in patch.splitlines():
        if raw.startswith("@@"):
            # @@ -a,b +c,d @@
            try:
                plus = raw.split("+", 1)[1].split(" ", 1)[0]
                new_line = int(plus.split(",")[0]) - 1
            except (IndexError, ValueError):
                new_line = 0
            continue
        if raw.startswith("+") and not raw.startswith("+++"):
            new_line += 1
            added.append((new_line, raw[1:]))
        elif raw.startswith("-") and not raw.startswith("---"):
            removed.append(raw[1:])
        elif not raw.startswith("\\"):
            new_line += 1
    return added, removed


@dataclass(frozen=True)
class Reason:
    """Why a pull request got (at least) a tier. Shown to the reviewer and in the PR comment."""

    source: str  # path, pattern, config, gitleaks, osv-scanner, opengrep, ai
    tier: Tier
    reason: str
    path: str = ""

    def to_json(self) -> dict:
        return {"source": self.source, "tier": self.tier.db, "reason": self.reason, "path": self.path}


@dataclass
class Finding:
    """A problem worth telling the founder about."""

    tool: str
    tier: Tier
    title: str
    detail: str = ""
    path: str = ""
    line: int | None = None
    rule_id: str = ""
    fix_prompt: str = ""
    severity: str = ""

    def __post_init__(self) -> None:
        if not self.severity:
            self.severity = SEVERITY_FOR_TIER[self.tier]


@dataclass
class ToolRun:
    ok: bool
    findings: int = 0
    seconds: float = 0.0
    error: str = ""

    def to_json(self) -> dict:
        out: dict = {"ok": self.ok, "findings": self.findings, "seconds": round(self.seconds, 2)}
        if self.error:
            out["error"] = self.error
        return out


@dataclass
class Analysis:
    """Everything one run found, before it is stored and published."""

    tier: Tier
    reasons: list[Reason] = field(default_factory=list)
    findings: list[Finding] = field(default_factory=list)
    tools: dict[str, ToolRun] = field(default_factory=dict)
    tests: dict = field(default_factory=dict)
    files_changed: int = 0
    lines_changed: int = 0
    effort_minutes: int = 0
    ai_model: str | None = None
    ai_draft: str | None = None
    ai_summary: str | None = None
