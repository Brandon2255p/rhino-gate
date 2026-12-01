"""The customer's .rhinogate.yml. It can add risk, never remove it (docs/plan.md, "Onboarding and configuration")."""

from __future__ import annotations

from dataclasses import dataclass, field

import yaml

from .model import Tier

DEFAULT_OVERRIDE_LABEL = "rhinogate:override"


@dataclass
class RepoConfig:
    raise_rules: list[tuple[str, Tier]] = field(default_factory=list)
    ignore: list[str] = field(default_factory=list)
    override_label: str = DEFAULT_OVERRIDE_LABEL
    problems: list[str] = field(default_factory=list)


def parse(text: str | None) -> RepoConfig:
    """Parse .rhinogate.yml. A broken file is reported, not fatal: the built-in rules still apply."""
    cfg = RepoConfig()
    if not text:
        return cfg
    try:
        data = yaml.safe_load(text) or {}
    except yaml.YAMLError as e:
        cfg.problems.append(f".rhinogate.yml isn't valid YAML: {e}")
        return cfg
    if not isinstance(data, dict):
        cfg.problems.append(".rhinogate.yml should be a mapping")
        return cfg
    risk = data.get("risk") or {}
    if isinstance(risk, dict):
        for key in ("t4", "t3", "t2", "t1"):
            globs = risk.get(key) or []
            if isinstance(globs, list):
                cfg.raise_rules += [(str(g), Tier.from_db(key)) for g in globs if isinstance(g, str)]
        ignore = risk.get("ignore") or []
        if isinstance(ignore, list):
            cfg.ignore = [str(g) for g in ignore if isinstance(g, str)]
    override = data.get("override") or {}
    if isinstance(override, dict) and isinstance(override.get("label"), str) and override["label"].strip():
        cfg.override_label = override["label"].strip()
    return cfg
