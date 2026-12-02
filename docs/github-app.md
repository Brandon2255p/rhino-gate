# The Rhino Gate GitHub App

One app serves every customer. Each install is tied to one customer account (and so to the right businesses) by the
portal's install link. The web app and the worker split the app's secrets so the part on the internet can't read code:

| Secret | Where | Why |
|---|---|---|
| Webhook secret | web (`GITHUB_WEBHOOK_SECRET`) | checks every delivery's signature |
| Client ID + client secret | web (`GITHUB_APP_CLIENT_ID/SECRET`) | proves who is linking an install (OAuth during install) |
| Private key + app ID | worker only (`RG_GITHUB_PRIVATE_KEY`, `RG_GITHUB_APP_ID`) | the only thing that can read code or post checks |

## Create the app

1. GitHub → Settings → Developer settings → GitHub Apps → **New GitHub App** (or under your organisation).
2. Use the values in [`github-app-manifest.json`](../github-app-manifest.json), with your domain:
   - **Homepage URL**: `https://rhino-gate.com`
   - **Callback URL**: `https://rhino-gate.com/api/github/setup`
   - **Request user authorization (OAuth) during installation**: **on**. The setup route uses the code GitHub sends to
     prove the person can see the installation before linking it. Without it, linking is refused.
   - **Setup URL**: `https://rhino-gate.com/api/github/setup`, **Redirect on update**: on
   - **Webhook URL**: `https://rhino-gate.com/api/github/webhook`, **Webhook secret**: a long random string
3. **Repository permissions** (least privilege, never write access to code):
   - Metadata: read · Contents: read · Pull requests: read & write · Checks: read & write · Issues: read & write
4. **Subscribe to events**: Pull request, Check run, Check suite. (Installation events are always sent.)
5. **Where can this app be installed?** Any account, so customers can install it.
6. After creating: note the **App ID**, **Client ID**, generate a **client secret** and a **private key** (.pem).
7. The app's URL slug (github.com/apps/**rhino-gate**) is `GITHUB_APP_SLUG`.

## The install flow

```mermaid
sequenceDiagram
  participant C as Customer
  participant P as Portal
  participant G as GitHub
  participant W as Worker
  C->>P: Accept NDA, click "Install the GitHub App"
  P->>G: /apps/rhino-gate/installations/new?state=<signed account + user, 1 h>
  C->>G: Choose repositories, authorise
  G-->>P: webhook: installation created (queued, signature checked)
  P-->>W: job: record installation + repositories (no account yet)
  G->>P: /api/github/setup?installation_id&state&code
  P->>G: exchange code, list the user's installations: is this one theirs?
  P->>P: v1_link_installation (NDA accepted, install unlinked and < 24 h old)
  P-->>C: "GitHub connected: 3 repositories". Group them into businesses.
```

GitHub only sends the `code` on a first install. If the app is already installed on that GitHub account (installed
from GitHub directly, or a second try), it comes back as an update without one; the setup route then sends the person
through GitHub's sign-in for the app (`/login/oauth/authorize`, back to the same callback URL with a signed state
carrying the account and installation) and does the same check with that code.

If the webhook hasn't arrived when the customer lands back, the portal waits a few seconds, then keeps the verified
install in a signed 15-minute cookie and shows **Finish connecting**.

## What the app does on a pull request

See `docs/plan.md` for the full rules. In short: every push is analysed (rules, Gitleaks, OSV-Scanner, Opengrep with
Rhino Gate's own rules, a test check, and on T2+ an AI first draft), given a tier T0–T4, and the business's plan
decides the check run: pass, advisory, **held** (in progress until staff decide) or **blocked**.

A hold only blocks merging when the customer makes **Rhino Gate** a required check (branch protection or a ruleset).
GitHub only offers that on private repos with Pro, Team or Enterprise; on GitHub Free, the hold is advisory and the
worker raises a task if a held pull request is merged anyway.

Repository admins can add the label `rhinogate:override` (or the label in `.rhinogate.yml`) to release a hold; the
override is logged and a post-merge review task is created. It is refused while a committed secret is open.
