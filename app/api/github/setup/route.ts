import { NextResponse, type NextRequest } from "next/server";
import { serverBackend, UserFacingError } from "@/lib/backend/server";
import { PENDING_COOKIE, readInstallState, signPending, userCanAccessInstallation } from "@/lib/github";

// GitHub sends people here after they install (or reconfigure) the app: the app's "Setup URL". We link the
// installation to the account that started it, but only after proving it: the signed `state` says which account and
// person started the install, and the OAuth `code` proves this person can see the installation on GitHub.

function back(request: NextRequest, params: Record<string, string>) {
  const url = new URL("/app/connect", request.url);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const installationId = Number(q.get("installation_id"));
  const me = await serverBackend.me();
  if (!me) {
    const signIn = new URL("/sign-in", request.url);
    signIn.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(signIn);
  }
  if (!Number.isSafeInteger(installationId) || installationId <= 0) return back(request, { error: "missing-installation" });

  // reconfiguring an installation that's already linked needs nothing more
  if (q.get("setup_action") === "update" && !q.get("state")) return back(request, { updated: "1" });

  const accountId = readInstallState(q.get("state") ?? "", me.id);
  if (!accountId) return back(request, { error: "state" });

  const code = q.get("code");
  if (!code) return back(request, { error: "no-oauth" });
  if (!(await userCanAccessInstallation(code, installationId))) return back(request, { error: "not-yours" });

  // the webhook usually beats the person back here, but not always: wait a few seconds for the worker
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const repos = await serverBackend.linkInstallation(accountId, installationId);
      return back(request, { linked: String(repos) });
    } catch (e) {
      if (!(e instanceof UserFacingError)) throw e;
      if (!/not seen yet/i.test(e.message)) return back(request, { error: "link", message: e.message });
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  const res = back(request, { pending: String(installationId) });
  res.cookies.set(PENDING_COOKIE, signPending(accountId, installationId, me.id), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: 15 * 60,
    path: "/",
  });
  return res;
}
