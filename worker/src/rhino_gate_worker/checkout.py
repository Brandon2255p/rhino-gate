"""A throwaway, shallow checkout of one commit, deleted when the job ends (docs/plan.md, "Security of Rhino Gate").

Customer code is untrusted: git hooks are off, LFS isn't fetched, the token goes in a header (never the URL or
.git/config), and nothing from the checkout is ever executed by this module."""

from __future__ import annotations

import contextlib
import shutil
import subprocess
import tempfile
from collections.abc import Iterator
from pathlib import Path

from .github import auth_header


class CheckoutError(Exception):
    pass


@contextlib.contextmanager
def checkout(repo: str, sha: str, token: str, workdir: str, timeout: int = 180) -> Iterator[Path]:
    Path(workdir).mkdir(parents=True, exist_ok=True)
    path = Path(tempfile.mkdtemp(prefix="pr-", dir=workdir))
    env = {
        "PATH": "/usr/local/bin:/usr/bin:/bin",
        "GIT_TERMINAL_PROMPT": "0",
        "GIT_LFS_SKIP_SMUDGE": "1",
        "HOME": str(path),
    }
    git = ["git", "-c", "core.hooksPath=/dev/null", "-c", "advice.detachedHead=false"]
    try:
        for args in (
            [*git, "init", "-q", "."],
            [
                *git,
                "-c",
                f"http.extraheader={auth_header(token)}",
                "fetch",
                "-q",
                "--depth",
                "1",
                "--no-tags",
                f"https://github.com/{repo}.git",
                sha,
            ],
            [*git, "checkout", "-q", "FETCH_HEAD"],
        ):
            proc = subprocess.run(args, cwd=path, env=env, capture_output=True, text=True, timeout=timeout, check=False)
            if proc.returncode != 0:
                raise CheckoutError(proc.stderr.replace(token, "***")[-500:])
        yield path
    finally:
        shutil.rmtree(path, ignore_errors=True)
