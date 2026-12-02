import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { verifyWebhookSignature, signInstallState, readInstallState, appInstallUrl, signAuthorizeState, readAuthorizeState, userAuthorizeUrl } =
  await import("./index");

describe("webhook signatures", () => {
  const body = '{"action":"opened"}';
  const good = "sha256=" + createHmac("sha256", "s3cret").update(body).digest("hex");

  it("accepts GitHub's signature", () => expect(verifyWebhookSignature(body, good, "s3cret")).toBe(true));
  it("rejects a wrong secret", () => expect(verifyWebhookSignature(body, good, "other")).toBe(false));
  it("rejects a changed body", () => expect(verifyWebhookSignature(body + " ", good, "s3cret")).toBe(false));
  it("rejects a missing or malformed header", () => {
    expect(verifyWebhookSignature(body, null, "s3cret")).toBe(false);
    expect(verifyWebhookSignature(body, "sha1=abc", "s3cret")).toBe(false);
    expect(verifyWebhookSignature(body, good, "")).toBe(false);
  });
});

describe("install state", () => {
  beforeEach(() => {
    process.env.GITHUB_STATE_SECRET = "state-key";
    process.env.GITHUB_APP_SLUG = "rhino-gate";
  });

  it("round-trips for the same person within the hour", () => {
    const state = signInstallState("acc-1", "user-1", 1_000);
    expect(readInstallState(state, "user-1", 1_000 + 59 * 60_000)).toBe("acc-1");
  });
  it("refuses another person, an old state and a tampered one", () => {
    const state = signInstallState("acc-1", "user-1", 1_000);
    expect(readInstallState(state, "user-2", 1_000)).toBeNull();
    expect(readInstallState(state, "user-1", 1_000 + 61 * 60_000)).toBeNull();
    const [payload, sig] = state.split(".");
    const forged = Buffer.from(JSON.stringify({ a: "acc-2", u: "user-1", t: 1_000 })).toString("base64url");
    expect(readInstallState(`${forged}.${sig}`, "user-1", 1_000)).toBeNull();
    expect(readInstallState(`${payload}`, "user-1", 1_000)).toBeNull();
  });
  it("builds the install link", () => {
    expect(appInstallUrl("abc")).toBe("https://github.com/apps/rhino-gate/installations/new?state=abc");
  });
});

describe("sign-in state when the app was already installed", () => {
  beforeEach(() => {
    process.env.GITHUB_STATE_SECRET = "state-key";
    process.env.GITHUB_APP_CLIENT_ID = "Iv-test";
  });

  it("carries the account and installation for the same person within the hour", () => {
    const state = signAuthorizeState("acc-1", 42, "user-1", 1_000);
    expect(readAuthorizeState(state, "user-1", 1_000 + 59 * 60_000)).toEqual({ accountId: "acc-1", installationId: 42 });
  });
  it("refuses another person, an old state, a tampered one and an install state", () => {
    const state = signAuthorizeState("acc-1", 42, "user-1", 1_000);
    expect(readAuthorizeState(state, "user-2", 1_000)).toBeNull();
    expect(readAuthorizeState(state, "user-1", 1_000 + 61 * 60_000)).toBeNull();
    const sig = state.split(".")[1];
    const forged = Buffer.from(JSON.stringify({ a: "acc-1", i: 43, u: "user-1", t: 1_000 })).toString("base64url");
    expect(readAuthorizeState(`${forged}.${sig}`, "user-1", 1_000)).toBeNull();
    // the two kinds of state are signed differently, so one can't stand in for the other
    expect(readAuthorizeState(signInstallState("acc-1", "user-1", 1_000), "user-1", 1_000)).toBeNull();
    expect(readInstallState(state, "user-1", 1_000)).toBeNull();
  });
  it("builds GitHub's sign-in link back to the setup route", () => {
    const url = new URL(userAuthorizeUrl("abc", "https://app.rhino-gate.com/api/github/setup"));
    expect(url.origin + url.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "Iv-test",
      redirect_uri: "https://app.rhino-gate.com/api/github/setup",
      state: "abc",
    });
  });
});
