import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * GitHub helpers for the web app. The web app holds only the webhook secret and the app's OAuth client
 * credentials; the private key (which can read code) lives in the worker alone. See docs/github-app.md.
 */

/** GitHub's X-Hub-Signature-256 check on the raw body. Constant time. */
export function verifyWebhookSignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature?.startsWith("sha256=") || !secret) return false;
  const expected = Buffer.from("sha256=" + createHmac("sha256", secret).update(rawBody).digest("hex"));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

const STATE_TTL_MS = 60 * 60 * 1000;

function stateKey(): string {
  const key = process.env.GITHUB_STATE_SECRET || process.env.GITHUB_WEBHOOK_SECRET;
  if (!key) throw new Error("Set GITHUB_STATE_SECRET");
  return key;
}

/** A signed, expiring `state` for the install link, tying the install to an account and the person who started it. */
export function signInstallState(accountId: string, userId: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ a: accountId, u: userId, t: now })).toString("base64url");
  const sig = createHmac("sha256", stateKey()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function readInstallState(state: string, userId: string, now = Date.now()): string | null {
  const [payload, sig] = state.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", stateKey()).update(payload).digest("base64url");
  if (expected.length !== sig.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as { a: string; u: string; t: number };
    if (data.u !== userId || now - data.t > STATE_TTL_MS) return null;
    return data.a;
  } catch {
    return null;
  }
}

/**
 * A verified installation waiting for its webhook (the worker records installations asynchronously). Kept in a
 * signed, short-lived cookie so the person can finish linking with one click once it has arrived.
 */
export const PENDING_COOKIE = "rg_pending_install";
const PENDING_TTL_MS = 15 * 60 * 1000;

export function signPending(accountId: string, installationId: number, userId: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ a: accountId, i: installationId, u: userId, t: now })).toString("base64url");
  return `${payload}.${createHmac("sha256", stateKey()).update("pending." + payload).digest("base64url")}`;
}

export function readPending(value: string | undefined, userId: string, now = Date.now()): { accountId: string; installationId: number } | null {
  const [payload, sig] = (value ?? "").split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", stateKey()).update("pending." + payload).digest("base64url");
  if (expected.length !== sig.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, "base64url").toString()) as { a: string; i: number; u: string; t: number };
    return d.u === userId && now - d.t <= PENDING_TTL_MS ? { accountId: d.a, installationId: d.i } : null;
  } catch {
    return null;
  }
}

/**
 * When the app is already installed, GitHub returns from the install page as an update, without an OAuth `code`.
 * We then send the person through GitHub's sign-in once to get one; this signed `state` carries the account and
 * installation across that round trip.
 */
export function signAuthorizeState(accountId: string, installationId: number, userId: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ a: accountId, i: installationId, u: userId, t: now })).toString("base64url");
  return `${payload}.${createHmac("sha256", stateKey()).update("authorize." + payload).digest("base64url")}`;
}

export function readAuthorizeState(state: string, userId: string, now = Date.now()): { accountId: string; installationId: number } | null {
  const [payload, sig] = state.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", stateKey()).update("authorize." + payload).digest("base64url");
  if (expected.length !== sig.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, "base64url").toString()) as { a: string; i: number; u: string; t: number };
    const fresh = d.u === userId && now - d.t <= STATE_TTL_MS && Number.isSafeInteger(d.i) && d.i > 0;
    return fresh ? { accountId: d.a, installationId: d.i } : null;
  } catch {
    return null;
  }
}

/** GitHub's sign-in page for the app, returning to `redirectUri` (a registered callback URL) with a `code`. */
export function userAuthorizeUrl(state: string, redirectUri: string): string {
  const clientId = process.env.GITHUB_APP_CLIENT_ID;
  if (!clientId) throw new Error("Set GITHUB_APP_CLIENT_ID");
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  return url.toString();
}

export function appInstallUrl(state?: string): string | null {
  const slug = process.env.GITHUB_APP_SLUG;
  if (!slug) return null;
  const url = new URL(`https://github.com/apps/${slug}/installations/new`);
  if (state) url.searchParams.set("state", state);
  return url.toString();
}

/**
 * Proves the person coming back from GitHub can actually see this installation: exchange the OAuth `code` GitHub
 * sends (with "Request user authorization during installation" on) for a user token, and look the installation up
 * in that user's installations. Without this, anyone could claim someone else's fresh installation by its id.
 */
export async function userCanAccessInstallation(code: string, installationId: number): Promise<boolean> {
  const clientId = process.env.GITHUB_APP_CLIENT_ID;
  const clientSecret = process.env.GITHUB_APP_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("Set GITHUB_APP_CLIENT_ID and GITHUB_APP_CLIENT_SECRET");
  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code }),
  });
  const token = ((await tokenRes.json()) as { access_token?: string }).access_token;
  if (!token) return false;
  try {
    for (let page = 1; page <= 10; page++) {
      const res = await fetch(`https://api.github.com/user/installations?per_page=100&page=${page}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { installations: { id: number }[] };
      if (data.installations.some((i) => i.id === installationId)) return true;
      if (data.installations.length < 100) return false;
    }
    return false;
  } finally {
    // the user token was only needed for this one check
    await fetch(`https://api.github.com/applications/${clientId}/token`, {
      method: "DELETE",
      headers: {
        Authorization: "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString("base64"),
        Accept: "application/vnd.github+json",
      },
      body: JSON.stringify({ access_token: token }),
    }).catch(() => undefined);
  }
}
