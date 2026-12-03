"use server";

import { cookies } from "next/headers";
import { serverBackend, UserFacingError } from "@/lib/backend/server";
import { PENDING_COOKIE, readPending } from "@/lib/github";
import type { AccountRole, BusinessProfile, KnowledgeKind } from "@/lib/models";
import { attempt } from "./result";

export async function updateName(name: string) {
  return attempt(async () => {
    if (name.trim().length < 2) throw new UserFacingError("Enter your full name");
    await serverBackend.updateName(name);
  });
}

export async function createAccount(name: string) {
  return attempt(() => serverBackend.createAccount(name));
}

export async function acceptNda(accountId: string, signerName: string) {
  return attempt(async () => {
    if (signerName.trim().length < 2) throw new UserFacingError("Type your full name to sign");
    await serverBackend.acceptNda(accountId, signerName);
  });
}

function cleanProfile(p: Partial<BusinessProfile>): Partial<BusinessProfile> {
  const out: Partial<BusinessProfile> = { ...p };
  for (const key of Object.keys(out) as (keyof BusinessProfile)[]) {
    const value = out[key];
    if (typeof value === "string") (out as Record<string, unknown>)[key] = value.trim();
  }
  if (out.name !== undefined && !out.name) throw new UserFacingError("Give the business a name");
  if (out.slaHours !== undefined && (out.slaHours < 1 || out.slaHours > 168)) {
    throw new UserFacingError("The review window must be between 1 and 168 hours");
  }
  return out;
}

export async function createBusiness(accountId: string, profile: BusinessProfile, finished: boolean) {
  return attempt(() => serverBackend.createBusiness(accountId, cleanProfile(profile) as BusinessProfile, finished));
}

export async function updateBusiness(id: string, profile: Partial<BusinessProfile>, finished?: boolean) {
  return attempt(() => serverBackend.updateBusiness(id, cleanProfile(profile), finished));
}

export async function deleteBusiness(id: string) {
  return attempt(() => serverBackend.deleteBusiness(id));
}

export async function saveKnowledge(
  entry: { id?: string; businessId: string; accountId: string; kind: KnowledgeKind; title: string; body: string },
) {
  return attempt(async () => {
    if (!entry.title.trim()) throw new UserFacingError("Give the note a title");
    const data = { kind: entry.kind, title: entry.title.trim(), body: entry.body.trim() };
    if (entry.id) await serverBackend.updateKnowledge(entry.id, data);
    else await serverBackend.addKnowledge(entry.businessId, entry.accountId, data);
  });
}

export async function deleteKnowledge(id: string) {
  return attempt(() => serverBackend.deleteKnowledge(id));
}

export async function assignRepo(repoId: string, businessId: string | null) {
  return attempt(() => serverBackend.assignRepo(repoId, businessId));
}

/** Finish linking an installation the setup route verified but couldn't link yet (its webhook hadn't arrived) */
export async function finishPendingInstall() {
  return attempt(async () => {
    const me = await serverBackend.me();
    const jar = await cookies();
    const pending = me ? readPending(jar.get(PENDING_COOKIE)?.value, me.id) : null;
    if (!pending) throw new UserFacingError("That link has expired. Install the app again from this page.");
    const repos = await serverBackend.linkInstallation(pending.accountId, pending.installationId);
    jar.delete(PENDING_COOKIE);
    return repos;
  });
}

// teams

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function inviteMember(accountId: string, email: string, role: AccountRole) {
  return attempt(async () => {
    const address = email.trim().toLowerCase();
    if (!EMAIL.test(address)) throw new UserFacingError("Enter their email address");
    return serverBackend.inviteMember(accountId, address, role);
  });
}

export async function revokeInvite(inviteId: string) {
  return attempt(() => serverBackend.revokeInvite(inviteId));
}

export async function setMemberRole(accountId: string, profileId: string, role: AccountRole) {
  return attempt(() => serverBackend.setMemberRole(accountId, profileId, role));
}

export async function removeMember(accountId: string, profileId: string) {
  return attempt(() => serverBackend.removeMember(accountId, profileId));
}

export async function acceptInvite(inviteId: string) {
  return attempt(() => serverBackend.acceptInvite(inviteId));
}
