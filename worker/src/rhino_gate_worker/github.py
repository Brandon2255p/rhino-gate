"""A small GitHub App client: app JWT, installation tokens, and the few REST calls the worker needs.

Permissions the app asks for (docs/github-app.md): metadata read, contents read, pull requests read & write,
checks read & write, issues read & write. No write access to code, ever.
"""

from __future__ import annotations

import base64
import time
from dataclasses import dataclass
from urllib.parse import quote

import httpx
import jwt

from .analysis.model import ChangedFile

CHECK_ACTIONS = [
    {"label": "Urgent review", "description": "Ask for a faster senior review", "identifier": "urgent"},
    {"label": "Re-run checks", "description": "Analyse this commit again", "identifier": "rerun"},
]


class GitHubError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(f"GitHub {status}: {message}")
        self.status = status


class GitHub404(GitHubError):
    """The repository, pull request or installation is gone (or the app lost access)."""


def _dict(data: object) -> dict:
    if not isinstance(data, dict):
        raise GitHubError(500, f"expected an object, got {type(data).__name__}")
    return data


def _list(data: object) -> list:
    if not isinstance(data, list):
        raise GitHubError(500, f"expected a list, got {type(data).__name__}")
    return data


@dataclass
class _Token:
    value: str
    expires: float


class GitHubApp:
    def __init__(
        self, app_id: str, private_key: str, api: str = "https://api.github.com", client: httpx.Client | None = None
    ):
        self.app_id = app_id
        self.private_key = private_key
        self.api = api.rstrip("/")
        self.http = client or httpx.Client(timeout=30, headers={"User-Agent": "rhino-gate"})
        self._tokens: dict[int, _Token] = {}

    # auth
    def app_jwt(self) -> str:
        now = int(time.time())
        return jwt.encode({"iat": now - 60, "exp": now + 540, "iss": self.app_id}, self.private_key, algorithm="RS256")

    def token(self, installation_id: int) -> str:
        cached = self._tokens.get(installation_id)
        if cached and cached.expires - time.time() > 300:
            return cached.value
        data = self._request("POST", f"/app/installations/{installation_id}/access_tokens", bearer=self.app_jwt())
        expires = time.time() + 3000
        self._tokens[installation_id] = _Token(data["token"], expires)
        return data["token"]

    def _request(
        self,
        method: str,
        path: str,
        *,
        bearer: str,
        json: dict | None = None,
        params: dict | None = None,
        accept: str = "application/vnd.github+json",
    ) -> dict | list | str:
        url = path if path.startswith("http") else f"{self.api}{path}"
        r = self.http.request(
            method,
            url,
            json=json,
            params=params,
            headers={"Authorization": f"Bearer {bearer}", "Accept": accept, "X-GitHub-Api-Version": "2022-11-28"},
        )
        if r.status_code == 404:
            raise GitHub404(404, r.text[:300])
        if r.status_code >= 400:
            raise GitHubError(r.status_code, r.text[:300])
        if accept.endswith("raw") or accept.endswith("raw+json"):
            return r.text
        return r.json() if r.content else {}

    def call(self, installation_id: int, method: str, path: str, **kw) -> dict | list | str:
        return self._request(method, path, bearer=self.token(installation_id), **kw)

    # reads
    def pr_files(self, installation_id: int, repo: str, number: int, limit: int = 3000) -> list[ChangedFile]:
        files: list[ChangedFile] = []
        page = 1
        while len(files) < limit:
            batch = _list(
                self.call(
                    installation_id,
                    "GET",
                    f"/repos/{repo}/pulls/{number}/files",
                    params={"per_page": 100, "page": page},
                )
            )
            files += [
                ChangedFile(
                    path=f["filename"],
                    status=f.get("status", "modified"),
                    additions=f.get("additions", 0),
                    deletions=f.get("deletions", 0),
                    patch=f.get("patch", ""),
                    previous_path=f.get("previous_filename"),
                )
                for f in batch
            ]
            if len(batch) < 100:
                break
            page += 1
        return files

    def compare_files(self, installation_id: int, repo: str, base: str, head: str) -> list[str]:
        data = _dict(self.call(installation_id, "GET", f"/repos/{repo}/compare/{base}...{head}"))
        return [f["filename"] for f in data.get("files", [])]

    def file_text(self, installation_id: int, repo: str, path: str, ref: str) -> str | None:
        try:
            text = self.call(
                installation_id,
                "GET",
                f"/repos/{repo}/contents/{quote(path)}",  # a path can't add query parameters
                params={"ref": ref},
                accept="application/vnd.github.raw+json",
            )
        except GitHubError as e:
            if e.status == 404:
                return None
            raise
        return text if isinstance(text, str) else None

    def tree(self, installation_id: int, repo: str, sha: str, limit: int = 20000) -> tuple[list[str], bool]:
        """Every file path at a commit, and whether the list is cut short (GitHub truncates very large trees)."""
        data = _dict(self.call(installation_id, "GET", f"/repos/{repo}/git/trees/{sha}", params={"recursive": "1"}))
        paths = [str(e["path"]) for e in data.get("tree", []) if isinstance(e, dict) and e.get("type") == "blob"]
        return sorted(paths)[:limit], bool(data.get("truncated")) or len(paths) > limit

    def permission(self, installation_id: int, repo: str, username: str) -> str:
        data = _dict(self.call(installation_id, "GET", f"/repos/{repo}/collaborators/{username}/permission"))
        return str(data.get("permission", "none"))

    # check runs
    def create_check(
        self,
        installation_id: int,
        repo: str,
        head_sha: str,
        name: str,
        *,
        status: str,
        output: dict,
        conclusion: str | None = None,
        actions: bool = True,
    ) -> int:
        body: dict = {"name": name, "head_sha": head_sha, "status": status, "output": output}
        if conclusion:
            body["conclusion"] = conclusion
        if actions:
            body["actions"] = CHECK_ACTIONS
        data = _dict(self.call(installation_id, "POST", f"/repos/{repo}/check-runs", json=body))
        return int(data["id"])

    def update_check(
        self,
        installation_id: int,
        repo: str,
        check_id: int,
        *,
        status: str,
        output: dict,
        conclusion: str | None = None,
        actions: bool = True,
    ) -> None:
        body: dict = {"status": status, "output": output}
        if conclusion:
            body["conclusion"] = conclusion
        body["actions"] = CHECK_ACTIONS if actions and status != "completed" else []
        self.call(installation_id, "PATCH", f"/repos/{repo}/check-runs/{check_id}", json=body)

    # comments
    def upsert_comment(self, installation_id: int, repo: str, number: int, body: str, comment_id: int | None) -> int:
        if comment_id:
            try:
                self.call(installation_id, "PATCH", f"/repos/{repo}/issues/comments/{comment_id}", json={"body": body})
                return comment_id
            except GitHubError as e:
                if e.status != 404:
                    raise
        data = _dict(self.call(installation_id, "POST", f"/repos/{repo}/issues/{number}/comments", json={"body": body}))
        return int(data["id"])

    def comment(self, installation_id: int, repo: str, number: int, body: str) -> int:
        return self.upsert_comment(installation_id, repo, number, body, None)

    def review_comments(
        self, installation_id: int, repo: str, number: int, commit_id: str, body: str, comments: list[dict]
    ) -> int:
        """A pull request review (event COMMENT) with comments on lines of the new version of the files."""
        data = _dict(
            self.call(
                installation_id,
                "POST",
                f"/repos/{repo}/pulls/{number}/reviews",
                json={
                    "commit_id": commit_id,
                    "body": body,
                    "event": "COMMENT",
                    "comments": [
                        {"path": c["path"], "line": int(c["line"]), "side": "RIGHT", "body": c["body"]}
                        for c in comments
                    ],
                },
            )
        )
        return int(data.get("id", 0))


def auth_header(token: str) -> str:
    """For git over HTTPS: keeps the token out of the URL and .git/config."""
    return "AUTHORIZATION: basic " + base64.b64encode(f"x-access-token:{token}".encode()).decode()
