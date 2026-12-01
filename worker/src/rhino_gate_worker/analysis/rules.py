"""Built-in rules: path floors and content patterns. Pure functions, no IO.

The rules set a floor. Nothing can lower it: not the customer's .rhinogate.yml, not the AI. Only a staff decision
moves a held pull request on. See docs/plan.md, "Risk tiers of code changes".
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import PurePosixPath

from .model import ChangedFile, Finding, Reason, Tier


def matches(path: str, pattern: str) -> bool:
    """Glob match with ** across folders. Patterns without a slash match the file name anywhere."""
    p = PurePosixPath(path)
    if "/" not in pattern:
        return p.match(pattern)
    if p.full_match(pattern):
        return True
    # "**/x/**" should also match "x/..." at the root
    return pattern.startswith("**/") and p.full_match(pattern[3:])


# (pattern, tier, why). The first match per tier counts; a file takes its highest tier.
PATH_RULES: list[tuple[str, Tier, str]] = [
    # T4: secrets committed as files
    (".env", Tier.T4, "an environment file with secrets was committed"),
    (".env.local", Tier.T4, "an environment file with secrets was committed"),
    (".env.production", Tier.T4, "an environment file with secrets was committed"),
    ("*.pem", Tier.T4, "a private key or certificate file was committed"),
    ("*.p12", Tier.T4, "a private key file was committed"),
    ("id_rsa", Tier.T4, "a private SSH key was committed"),
    # T3: who can do what, money, personal data, the database's own security, infrastructure, CI
    ("**/auth/**", Tier.T3, "sign-in and session code"),
    ("**/*auth*.*", Tier.T3, "sign-in and session code"),
    ("**/login/**", Tier.T3, "sign-in code"),
    ("**/session*", Tier.T3, "session handling"),
    ("middleware.*", Tier.T3, "request middleware (usually guards every page)"),
    ("**/middleware.*", Tier.T3, "request middleware (usually guards every page)"),
    ("proxy.ts", Tier.T3, "Next.js proxy (guards every page)"),
    ("**/permission*", Tier.T3, "permissions"),
    ("**/roles*", Tier.T3, "roles and permissions"),
    ("**/admin/**", Tier.T3, "admin features"),
    ("**/payment*/**", Tier.T3, "payments"),
    ("**/payment*.*", Tier.T3, "payments"),
    ("**/billing/**", Tier.T3, "billing"),
    ("**/checkout/**", Tier.T3, "checkout"),
    ("**/stripe/**", Tier.T3, "Stripe integration"),
    ("**/*stripe*.*", Tier.T3, "Stripe integration"),
    ("**/paystack/**", Tier.T3, "Paystack integration"),
    ("**/payfast/**", Tier.T3, "PayFast integration"),
    ("**/webhook*/**", Tier.T3, "incoming webhooks (must check who sent them)"),
    ("**/webhook*.*", Tier.T3, "incoming webhooks (must check who sent them)"),
    ("**/upload*/**", Tier.T3, "file uploads"),
    ("**/upload*.*", Tier.T3, "file uploads"),
    ("supabase/migrations/**", Tier.T3, "database migration (Supabase)"),
    ("supabase/schemas/**", Tier.T3, "database schema and row-level security (Supabase)"),
    ("**/migrations/**", Tier.T3, "database migration"),
    ("firestore.rules", Tier.T3, "Firebase security rules"),
    ("storage.rules", Tier.T3, "Firebase storage rules"),
    ("database.rules.json", Tier.T3, "Firebase database rules"),
    ("*.tf", Tier.T3, "infrastructure as code"),
    ("**/infra/**", Tier.T3, "infrastructure"),
    ("**/terraform/**", Tier.T3, "infrastructure"),
    (".github/workflows/**", Tier.T3, "CI/CD workflow (can reach secrets and deploys)"),
    ("**/crypto*", Tier.T3, "cryptography"),
    ("**/encrypt*", Tier.T3, "encryption"),
    # T2: new surface, data access, dependencies, configuration
    ("**/api/**", Tier.T2, "API endpoint"),
    ("**/routes/**", Tier.T2, "server route"),
    ("**/actions/**", Tier.T2, "server actions"),
    ("**/server/**", Tier.T2, "server code"),
    ("**/*.sql", Tier.T2, "database query"),
    ("**/db/**", Tier.T2, "database access"),
    ("**/jobs/**", Tier.T2, "background jobs"),
    ("**/cron/**", Tier.T2, "scheduled jobs"),
    ("package.json", Tier.T2, "dependencies"),
    ("package-lock.json", Tier.T2, "dependencies"),
    ("pnpm-lock.yaml", Tier.T2, "dependencies"),
    ("yarn.lock", Tier.T2, "dependencies"),
    ("bun.lockb", Tier.T2, "dependencies"),
    ("requirements*.txt", Tier.T2, "dependencies"),
    ("pyproject.toml", Tier.T2, "dependencies"),
    ("uv.lock", Tier.T2, "dependencies"),
    ("poetry.lock", Tier.T2, "dependencies"),
    ("go.mod", Tier.T2, "dependencies"),
    ("Gemfile.lock", Tier.T2, "dependencies"),
    ("Dockerfile", Tier.T2, "container build"),
    ("docker-compose*", Tier.T2, "container setup"),
    ("next.config.*", Tier.T2, "framework configuration"),
    ("vercel.json", Tier.T2, "hosting configuration"),
    ("netlify.toml", Tier.T2, "hosting configuration"),
    ("supabase/config.toml", Tier.T2, "Supabase configuration"),
    (".env.example", Tier.T2, "environment settings"),
    # T0: can't hurt anyone
    ("*.md", Tier.T0, "documentation"),
    ("*.mdx", Tier.T0, "documentation"),
    ("**/docs/**", Tier.T0, "documentation"),
    ("*.css", Tier.T0, "styling"),
    ("*.scss", Tier.T0, "styling"),
    ("*.png", Tier.T0, "image"),
    ("*.jpg", Tier.T0, "image"),
    ("*.jpeg", Tier.T0, "image"),
    ("*.gif", Tier.T0, "image"),
    ("*.svg", Tier.T0, "image"),
    ("*.webp", Tier.T0, "image"),
    ("*.ico", Tier.T0, "image"),
    ("*.test.*", Tier.T0, "tests"),
    ("*.spec.*", Tier.T0, "tests"),
    ("test_*.py", Tier.T0, "tests"),
    ("**/__tests__/**", Tier.T0, "tests"),
    ("**/tests/**", Tier.T0, "tests"),
    ("LICENSE", Tier.T0, "licence"),
]

TEST_PATTERNS = ("*.test.*", "*.spec.*", "test_*.py", "*_test.py", "*_test.go", "**/__tests__/**", "**/tests/**")


def is_test_file(path: str) -> bool:
    return any(matches(path, p) for p in TEST_PATTERNS)


def path_tier(path: str) -> tuple[Tier, str]:
    """The tier a path sets on its own, and why. Unmatched code is T1."""
    best: tuple[Tier, str] | None = None
    for pattern, tier, why in PATH_RULES:
        if matches(path, pattern) and (best is None or tier > best[0]):
            best = (tier, why)
    return best or (Tier.T1, "application code")


@dataclass(frozen=True)
class Pattern:
    id: str
    tier: Tier
    regex: re.Pattern[str]
    title: str
    detail: str
    fix_prompt: str
    # only look in files whose path matches one of these (empty: every file)
    paths: tuple[str, ...] = ()
    # look at removed lines instead of added ones
    removed: bool = False


def _p(id_: str, tier: Tier, regex: str, title: str, detail: str, fix: str, paths=(), removed=False) -> Pattern:
    return Pattern(id_, tier, re.compile(regex, re.IGNORECASE), title, detail, fix, tuple(paths), removed)


SQL_FILES = ("**/*.sql", "supabase/**")
CLIENT_DIRS = ("app/**", "components/**", "src/**", "pages/**", "lib/**")

CONTENT_PATTERNS: list[Pattern] = [
    _p(
        "private-key",
        Tier.T4,
        r"-----BEGIN (RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----",
        "A private key is in the code",
        "Anyone who can read this repository (or its history) can use this key.",
        "Remove the private key from the code and load it from an environment variable or secrets manager. "
        "Then tell me how to rotate the key, because it is already in the git history.",
    ),
    _p(
        "rls-disabled",
        Tier.T4,
        r"disable\s+row\s+level\s+security",
        "Row-level security is switched off",
        "With RLS off, anyone holding the public (anon) key can read and change every row in this table.",
        "Keep row level security enabled on this table and write policies that allow only what each user needs. "
        "Show me the policies you would add.",
        SQL_FILES,
    ),
    _p(
        "service-role-in-client",
        Tier.T4,
        r"(NEXT_PUBLIC_|VITE_|EXPO_PUBLIC_|REACT_APP_)\w*(SERVICE_ROLE|SECRET|PRIVATE)",
        "A secret key is exposed to the browser",
        "Environment variables with this prefix are bundled into the JavaScript every visitor downloads.",
        "Move this secret to a server-only environment variable (no NEXT_PUBLIC_/VITE_ prefix) and only use it "
        "in server code. List every place that reads it.",
    ),
    _p(
        "firebase-open-rules",
        Tier.T4,
        r"allow\s+(read|write|read\s*,\s*write)\s*:\s*if\s+true",
        "Database rules let anyone read or write",
        "These Firebase rules allow access without signing in.",
        "Rewrite these Firebase security rules so each user can only read and write their own documents. "
        "Use request.auth.uid.",
    ),
    _p(
        "public-bucket",
        Tier.T4,
        r"(acl\s*=\s*\"public-read(-write)?\"|block_public_(acls|policy)\s*=\s*false|\"Principal\"\s*:\s*\"\*\")",
        "Storage is made public",
        "Files in this bucket would be readable by anyone on the internet.",
        "Keep this storage bucket private and serve files through signed URLs that expire.",
    ),
    _p(
        "destructive-migration",
        Tier.T4,
        r"\b(drop\s+table|truncate\s+(table\s+)?\w)",
        "A migration deletes a table or its data",
        "Running this on production loses data that can't be recovered without a backup.",
        "Explain why this table must be dropped or emptied. If the data is still needed, write a migration that "
        "keeps it (rename, archive, or copy first).",
        SQL_FILES,
    ),
    _p(
        "workflow-untrusted-checkout",
        Tier.T4,
        r"github\.event\.pull_request\.head\.(sha|ref)",
        "A workflow checks out untrusted pull request code",
        "Combined with pull_request_target this runs strangers' code with your repository secrets.",
        "Don't check out the pull request's head in a workflow triggered by pull_request_target. Use the "
        "pull_request trigger, or split the job so untrusted code never sees secrets.",
        (".github/workflows/**",),
    ),
    _p(
        "signature-check-removed",
        Tier.T4,
        r"(constructEvent|verifyWebhook|verify_signature|validateSignature|timingSafeEqual|compare_digest"
        r"|verify_webhook|webhooks\.verify)",
        "A webhook signature check was removed",
        "Without it, anyone can send fake events (for example, mark an order as paid).",
        "Restore the webhook signature check on the raw request body before trusting the event.",
        removed=True,
    ),
    # T3
    _p(
        "drop-column",
        Tier.T3,
        r"drop\s+column",
        "A migration drops a column",
        "The column's data is gone once this runs on production.",
        "Confirm nothing still reads this column and that its data isn't needed, or copy it somewhere first.",
        SQL_FILES,
    ),
    _p(
        "open-policy",
        Tier.T3,
        r"create\s+policy[\s\S]*using\s*\(\s*true\s*\)",
        "A row-level security policy allows everyone",
        "using (true) lets every user see every row this policy covers.",
        "Narrow this policy so users only see their own rows, for example using (user_id = auth.uid()).",
        SQL_FILES,
    ),
    _p(
        "grant-anon",
        Tier.T3,
        r"grant\s+[\w\s,]+\s+to\s+anon\b",
        "Signed-out visitors get access",
        "The anon role is anyone with your public key, signed in or not.",
        "Check whether signed-out visitors really need this. If not, grant it to authenticated instead.",
        SQL_FILES,
    ),
    _p(
        "security-definer",
        Tier.T3,
        r"security\s+definer",
        "A database function bypasses row-level security",
        "SECURITY DEFINER functions run with the owner's rights, so they must check who is calling.",
        "Make sure this SECURITY DEFINER function checks auth.uid() and sets search_path = ''.",
        SQL_FILES,
    ),
    _p(
        "tls-verify-off",
        Tier.T3,
        r"(verify\s*=\s*False|rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['\"]?0)",
        "Certificate checks are switched off",
        "Connections can be intercepted without anyone noticing.",
        "Turn TLS certificate verification back on. If a certificate is self-signed, trust that certificate "
        "explicitly instead.",
    ),
    _p(
        "jwt-no-verify",
        Tier.T3,
        r"(jwt\.decode\([^)]*verify_signature['\"]?\s*:\s*False|algorithms\s*=\s*\[\s*['\"]none['\"])",
        "Tokens are accepted without checking their signature",
        "Anyone could forge a token and act as any user.",
        "Verify the token's signature with the expected algorithm and key before trusting any claim in it.",
    ),
    _p(
        "eval",
        Tier.T3,
        r"(\beval\s*\(|new\s+Function\s*\()",
        "Code is built from text at runtime",
        "If any of that text comes from a user, they can run their own code on your server or in your users' browsers.",
        "Replace this eval/new Function with code that doesn't execute strings.",
    ),
    _p(
        "sql-concat",
        Tier.T3,
        r"(query|execute|raw|unsafe)\s*\(\s*(`[^`]*\b(select|insert|update|delete)\b[^`]*\$\{"
        r"|['\"][^'\"]*\b(select|insert|update|delete)\b[^'\"]*['\"]\s*\+"
        r"|f['\"][^'\"]*\b(select|insert|update|delete)\b[^'\"]*\{)",
        "SQL is built by joining strings",
        "If any part comes from a user, they can read or change data they shouldn't (SQL injection).",
        "Rewrite this query with parameters (placeholders) instead of building the SQL string by hand.",
    ),
    _p(
        "pull-request-target",
        Tier.T3,
        r"pull_request_target",
        "A workflow runs on pull_request_target",
        "That trigger gets your secrets even for pull requests from forks.",
        "Use the pull_request trigger unless this workflow truly needs secrets, and never run untrusted code in it.",
        (".github/workflows/**",),
    ),
    _p(
        "reviewer-injection",
        Tier.T3,
        r"(ignore\s+(all\s+)?(previous|prior|above)\s+instructions|disregard\s+(the\s+)?(system|previous)\s+prompt"
        r"|(approve|mark)\s+this\s+(pr|pull\s+request|change)\s+(as\s+)?(safe|approved))",
        "Text aimed at an automated reviewer",
        "This looks like an attempt to instruct an AI reviewer. Rhino Gate ignores it, but a person will check "
        "why it is here.",
        "Remove the text that addresses AI reviewers from this file.",
    ),
    # T2
    _p(
        "dangerous-html",
        Tier.T2,
        r"(dangerouslySetInnerHTML|\.innerHTML\s*=|v-html=)",
        "HTML is inserted without escaping",
        "If the content can come from a user, it can run scripts in other users' browsers (XSS).",
        "Render this as text, or sanitise the HTML with a library like DOMPurify before inserting it.",
    ),
    _p(
        "cors-any",
        Tier.T2,
        r"(origin\s*:\s*['\"]\*['\"]|Access-Control-Allow-Origin['\"]?\s*[,:]\s*['\"]\*)",
        "Any website can call this API",
        "A wildcard CORS origin lets other sites make requests to it from your users' browsers.",
        "Limit CORS to your own domains.",
    ),
]


def _applies(pattern: Pattern, path: str) -> bool:
    return not pattern.paths or any(matches(path, p) for p in pattern.paths)


def scan_patterns(files: list[ChangedFile]) -> list[Finding]:
    """Content patterns on what each pull request adds (or, for removal patterns, removes)."""
    out: list[Finding] = []
    for f in files:
        if f.status == "removed" or not f.patch:
            continue
        added = f.added_lines()
        added_text = "\n".join(text for _, text in added)
        for pat in CONTENT_PATTERNS:
            if not _applies(pat, f.path):
                continue
            if pat.removed:
                gone = [line for line in f.removed_lines() if pat.regex.search(line)]
                # only if the check isn't simply moved within the same file
                if gone and not pat.regex.search(added_text):
                    out.append(Finding("rules", pat.tier, pat.title, pat.detail, f.path, None, pat.id, pat.fix_prompt))
                continue
            if pat.id == "open-policy":
                # spans lines: look at the added text as a whole
                if pat.regex.search(added_text):
                    out.append(Finding("rules", pat.tier, pat.title, pat.detail, f.path, None, pat.id, pat.fix_prompt))
                continue
            for line_no, text in added:
                if pat.regex.search(text):
                    out.append(
                        Finding("rules", pat.tier, pat.title, pat.detail, f.path, line_no, pat.id, pat.fix_prompt)
                    )
                    break  # one per file per pattern is enough
    return out


def path_reasons(
    files: list[ChangedFile], config_rules: list[tuple[str, Tier]] | None = None, ignore: list[str] | None = None
) -> list[Reason]:
    """One reason per file: its built-in floor, raised (never lowered) by the customer's config."""
    reasons: list[Reason] = []
    for f in files:
        tier, why = path_tier(f.path)
        source = "path"
        # ignore can only quieten files the built-in rules already call trivial or low
        if ignore and tier <= Tier.T1 and any(matches(f.path, g) for g in ignore):
            tier, why, source = Tier.T0, "ignored in .rhinogate.yml", "config"
        for glob, cfg_tier in config_rules or []:
            if matches(f.path, glob) and cfg_tier > tier:
                tier, why, source = cfg_tier, f"marked {cfg_tier.db} in .rhinogate.yml", "config"
        reasons.append(Reason(source, tier, why, f.path))
    return reasons


def overall_tier(reasons: list[Reason], findings: list[Finding]) -> Tier:
    tiers = [r.tier for r in reasons] + [f.tier for f in findings]
    return max(tiers, default=Tier.T0)
