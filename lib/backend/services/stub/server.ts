import { NDA_VERSION } from "@/lib/nda";
import { UserFacingError, type ServerBackendService } from "@/lib/backend/interfaces/server";
import type {
  AccountRole,
  BoardScreen,
  BusinessProfile,
  BusinessScreen,
  CodeSnapshot,
  ConnectScreen,
  CustomerRow,
  HomeScreen,
  KnowledgeKind,
  LineComment,
  Me,
  PendingInvite,
  Plan,
  PullDetail,
  PullSummary,
  RepoFile,
  ReviewDecision,
  ReviewScreen,
  StaffRole,
  StaffScreen,
  TaskKind,
  TaskStatus,
  TeamScreen,
} from "@/lib/models";
import { STUB_CODE, STUB_REPO_FILES } from "./code";
import { seed, STUB_PEOPLE, STUB_USER, type StubAccount, type StubPull, type StubState } from "./seed";

// In-memory data for the life of the dev server (USE_STUB_DATABASE=true). Any 6-digit code signs in; 000000 fails,
// so error states can be checked. The stub user is both a customer and staff, so every screen is reachable.

const g = globalThis as unknown as { __rhinoStub?: StubState };
const state = (): StubState => (g.__rhinoStub ??= seed(NDA_VERSION));
const log = (...args: unknown[]) => console.log("[stub]", ...args);
/** a little latency, so loading states show on the stub too */
const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms));
const id = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
const personName = (profileId: string) => STUB_PEOPLE[profileId]?.name ?? profileId;

/** The database's staff rules, for the stub: who can work on a customer, and who gets its next task. */
function canWorkOn(profileId: string, accountId: string | null) {
  const m = state().staff.find((x) => x.profileId === profileId);
  return !!m && (m.role === "lead" || accountId === null || m.accountIds.includes(accountId));
}
function pickReviewer(accountId: string | null): string | null {
  const s = state();
  if (!accountId) return null;
  const open = (pid: string) => s.tasks.filter((t) => t.assigneeId === pid && t.status !== "done").length;
  const on = s.staff.filter((m) => m.accountIds.includes(accountId)).sort((a, b) => open(a.profileId) - open(b.profileId));
  return on[0]?.profileId ?? null;
}
function reassignOpenTasks(profileId: string) {
  for (const t of state().tasks) {
    if (t.assigneeId === profileId && t.status !== "done" && !canWorkOn(profileId, t.accountId)) {
      t.assigneeId = pickReviewer(t.accountId);
      t.assigneeName = t.assigneeId ? personName(t.assigneeId) : null;
    }
  }
}
function lead() {
  if (STUB_USER.staffRole !== "lead") throw new UserFacingError("Only a Rhino Gate lead can do that");
}

function summary(p: StubPull): PullSummary {
  const s = state();
  return {
    id: p.id,
    number: p.number,
    title: p.title,
    repo: s.repos.find((r) => r.id === p.repositoryId)?.fullName ?? "",
    businessId: p.businessId,
    businessName: s.businesses.find((b) => b.id === p.businessId)?.name ?? null,
    status: p.status,
    riskTier: p.riskTier,
    htmlUrl: p.htmlUrl,
    slaDueAt: p.slaDueAt,
    updatedAt: p.updatedAt,
  };
}

export class StubServerBackend implements ServerBackendService {
  private myAccounts() {
    return state()
      .accounts.filter((a) => a.members.includes(STUB_USER.id))
      .map((a) => ({
        id: a.id,
        name: a.name,
        role: a.roles?.[STUB_USER.id] ?? ("owner" as const),
        ndaAccepted: a.ndaVersions.includes(NDA_VERSION),
        businessCount: state().businesses.filter((b) => b.accountId === a.id).length,
      }));
  }

  private pendingFor(email: string): PendingInvite[] {
    const s = state();
    return s.invites
      .filter((i) => i.email === email.toLowerCase() && !i.acceptedAt && !i.revokedAt && new Date(i.expiresAt) > new Date())
      .filter((i) => !s.accounts.find((a) => a.id === i.accountId)?.members.includes(STUB_USER.id))
      .map((i) => ({
        id: i.id,
        accountId: i.accountId,
        accountName: s.accounts.find((a) => a.id === i.accountId)?.name ?? "",
        role: i.role,
        invitedBy: STUB_PEOPLE[i.invitedBy]?.name ?? "Someone",
        expiresAt: i.expiresAt,
      }));
  }

  private ownedAccount(accountId: string): StubAccount {
    const account = state().accounts.find((a) => a.id === accountId && a.members.includes(STUB_USER.id));
    if (!account || (account.roles?.[STUB_USER.id] ?? "owner") !== "owner") {
      throw new UserFacingError("Only an owner of this account can do that");
    }
    return account;
  }

  private stubAudit(accountId: string, action: string, detail: Record<string, unknown>) {
    const s = state();
    s.audit.unshift({ accountId, id: s.audit.length + 1, action, detail, createdAt: new Date().toISOString() });
  }

  async teamScreen(): Promise<TeamScreen> {
    await wait();
    const s = state();
    return {
      me: STUB_USER,
      teams: this.myAccounts().map((account) => {
        const a = s.accounts.find((x) => x.id === account.id)!;
        return {
          account,
          members: a.members
            .map((id) => ({
              profileId: id,
              name: STUB_PEOPLE[id]?.name ?? id,
              email: STUB_PEOPLE[id]?.email ?? "",
              role: a.roles?.[id] ?? ("owner" as const),
              joinedAt: STUB_PEOPLE[id]?.joinedAt ?? new Date().toISOString(),
              isMe: id === STUB_USER.id,
            }))
            .sort((x, y) => (x.role === y.role ? x.name.localeCompare(y.name) : x.role === "owner" ? -1 : 1)),
          invites: s.invites
            .filter((i) => i.accountId === a.id && !i.acceptedAt && !i.revokedAt)
            .map((i) => ({
              id: i.id,
              email: i.email,
              role: i.role,
              invitedBy: STUB_PEOPLE[i.invitedBy]?.name ?? "Someone",
              createdAt: i.createdAt,
              expiresAt: i.expiresAt,
              expired: new Date(i.expiresAt) <= new Date(),
              emailSent: i.emailSent,
            })),
        };
      }),
    };
  }

  async inviteMember(accountId: string, email: string, role: AccountRole) {
    await wait();
    const account = this.ownedAccount(accountId);
    const address = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) throw new UserFacingError("That doesn't look like an email address");
    if (account.members.some((m) => STUB_PEOPLE[m]?.email === address)) throw new UserFacingError(`${address} is already in this account`);
    const s = state();
    const now = new Date();
    const open = s.invites.find((i) => i.accountId === accountId && i.email === address && !i.acceptedAt && !i.revokedAt);
    if (open && now.getTime() - new Date(open.createdAt).getTime() < 10 * 60_000) {
      throw new UserFacingError(`You just invited ${address} — give the email a few minutes to arrive`);
    }
    const fields = {
      role,
      invitedBy: STUB_USER.id,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 7 * 864e5).toISOString(),
      emailSent: false,
    };
    const invite = open ? Object.assign(open, fields) : { id: `inv-${s.invites.length + 1}`, accountId, email: address, ...fields };
    if (!open) s.invites.push(invite);
    this.stubAudit(accountId, "member.invited", { email: address, role });
    log("invite", accountId, address, role);
    return invite.id;
  }

  async revokeInvite(inviteId: string) {
    await wait();
    const invite = state().invites.find((i) => i.id === inviteId);
    if (!invite) throw new UserFacingError("That invite doesn't exist");
    this.ownedAccount(invite.accountId);
    invite.revokedAt = new Date().toISOString();
    this.stubAudit(invite.accountId, "member.invite_withdrawn", { email: invite.email });
    log("revoke invite", inviteId);
  }

  async setMemberRole(accountId: string, profileId: string, role: AccountRole) {
    await wait();
    const account = this.ownedAccount(accountId);
    const roles = { ...(account.roles ?? {}) };
    const owners = account.members.filter((m) => (m === profileId ? role : (roles[m] ?? "owner")) === "owner");
    if (owners.length === 0) throw new UserFacingError("An account needs at least one owner");
    roles[profileId] = role;
    account.roles = roles;
    this.stubAudit(accountId, "member.role_changed", { profile_id: profileId, role });
    log("role", accountId, profileId, role);
  }

  async removeMember(accountId: string, profileId: string) {
    await wait();
    const account = state().accounts.find((a) => a.id === accountId && a.members.includes(STUB_USER.id));
    if (!account) throw new UserFacingError("That account doesn't exist");
    if (profileId !== STUB_USER.id) this.ownedAccount(accountId);
    const isOwner = (m: string) => (account.roles?.[m] ?? "owner") === "owner";
    if (isOwner(profileId) && account.members.filter(isOwner).length === 1) {
      throw new UserFacingError("An account needs at least one owner: make someone else an owner first");
    }
    account.members = account.members.filter((m) => m !== profileId);
    this.stubAudit(accountId, profileId === STUB_USER.id ? "member.left" : "member.removed", { profile_id: profileId });
    log("remove member", accountId, profileId);
  }

  async myInvites(): Promise<PendingInvite[]> {
    await wait();
    return this.pendingFor(STUB_USER.email);
  }

  async acceptInvite(inviteId: string) {
    await wait();
    const s = state();
    const invite = s.invites.find((i) => i.id === inviteId);
    if (!invite || invite.email !== STUB_USER.email) {
      throw new UserFacingError("This invite is for a different email address. Sign in with the address it was sent to.");
    }
    if (invite.revokedAt) throw new UserFacingError("This invite was withdrawn");
    if (new Date(invite.expiresAt) <= new Date()) throw new UserFacingError("This invite has expired. Ask for a new one.");
    const account = s.accounts.find((a) => a.id === invite.accountId)!;
    if (!account.members.includes(STUB_USER.id)) {
      account.members.push(STUB_USER.id);
      account.roles = { ...(account.roles ?? {}), [STUB_USER.id]: invite.role };
    }
    invite.acceptedAt ??= new Date().toISOString();
    this.stubAudit(account.id, "member.joined", { email: invite.email, role: invite.role });
    log("accept invite", inviteId);
    return account.id;
  }

  async me(): Promise<Me> {
    await wait();
    return STUB_USER;
  }
  async sendCode(email: string) {
    await wait();
    log("sendCode", email);
  }
  async verifyCode(email: string, code: string) {
    await wait();
    log("verifyCode", email, code);
    if (!/^\d{6}$/.test(code) || code === "000000") throw new UserFacingError("That code didn't work. Check it, or send a new one.");
  }
  async signOut() {
    await wait();
    log("signOut");
  }
  async updateName(name: string) {
    await wait();
    STUB_USER.name = name;
  }

  async home(): Promise<HomeScreen> {
    await wait();
    const accounts = this.myAccounts();
    const ids = new Set(accounts.map((a) => a.id));
    const s = state();
    return {
      me: STUB_USER,
      accounts,
      invites: this.pendingFor(STUB_USER.email),
      businesses: s.businesses
        .filter((b) => ids.has(b.accountId))
        .map((b) => ({
          id: b.id,
          accountId: b.accountId,
          name: b.name,
          intent: b.intent,
          plan: b.plan,
          stage: b.stage,
          repoCount: s.repos.filter((r) => r.businessId === b.id).length,
          heldCount: s.pulls.filter((p) => p.businessId === b.id && p.status === "held").length,
          onboarded: !!b.onboardedAt,
        })),
      recentPulls: s.pulls.filter((p) => ids.has(p.accountId)).map(summary),
      unassignedRepos: s.repos.filter((r) => r.accountId && ids.has(r.accountId) && !r.businessId).length,
    };
  }

  async createAccount(name: string) {
    await wait();
    if (!name.trim()) throw new UserFacingError("Give the account a name");
    const accountId = id("acc");
    state().accounts.push({ id: accountId, name: name.trim(), members: [STUB_USER.id], ndaVersions: [] });
    return accountId;
  }

  async acceptNda(accountId: string, signerName: string) {
    await wait();
    const acc = state().accounts.find((a) => a.id === accountId);
    if (!acc) throw new UserFacingError("Not your account");
    log("acceptNda", accountId, signerName);
    if (!acc.ndaVersions.includes(NDA_VERSION)) acc.ndaVersions.push(NDA_VERSION);
  }

  async business(businessId: string): Promise<BusinessScreen | null> {
    await wait();
    const s = state();
    const business = s.businesses.find((b) => b.id === businessId);
    const account = this.myAccounts().find((a) => a.id === business?.accountId);
    if (!business || !account) return null;
    return {
      business,
      account,
      knowledge: s.knowledge.filter((k) => k.businessId === businessId),
      repos: s.repos.filter((r) => r.businessId === businessId),
      availableRepos: s.repos.filter((r) => r.accountId === account.id && !r.businessId),
      pulls: s.pulls.filter((p) => p.businessId === businessId).map(summary),
    };
  }

  async createBusiness(accountId: string, profile: BusinessProfile, finished: boolean) {
    await wait();
    const businessId = id("biz");
    const now = new Date().toISOString();
    state().businesses.push({ ...profile, id: businessId, accountId, plan: "scan", onboardedAt: finished ? now : null, createdAt: now });
    return businessId;
  }

  async updateBusiness(businessId: string, profile: Partial<BusinessProfile>, finished?: boolean) {
    await wait();
    const b = state().businesses.find((x) => x.id === businessId);
    if (!b) throw new UserFacingError("No such business");
    Object.assign(b, profile);
    if (finished) b.onboardedAt = new Date().toISOString();
  }

  async deleteBusiness(businessId: string) {
    await wait();
    const s = state();
    s.businesses = s.businesses.filter((b) => b.id !== businessId);
    s.repos.forEach((r) => {
      if (r.businessId === businessId) r.businessId = null;
    });
  }

  async addKnowledge(businessId: string, _accountId: string, entry: { kind: KnowledgeKind; title: string; body: string }) {
    await wait();
    state().knowledge.unshift({ id: id("k"), businessId, ...entry, updatedAt: new Date().toISOString() });
  }

  async updateKnowledge(knowledgeId: string, entry: { kind: KnowledgeKind; title: string; body: string }) {
    await wait();
    const k = state().knowledge.find((x) => x.id === knowledgeId);
    if (k) Object.assign(k, entry, { updatedAt: new Date().toISOString() });
  }

  async deleteKnowledge(knowledgeId: string) {
    await wait();
    const s = state();
    s.knowledge = s.knowledge.filter((k) => k.id !== knowledgeId);
  }

  async assignRepo(repoId: string, businessId: string | null) {
    await wait();
    const s = state();
    const repo = s.repos.find((r) => r.id === repoId);
    const business = businessId ? s.businesses.find((b) => b.id === businessId) : null;
    if (!repo || (business && business.accountId !== repo.accountId)) throw new UserFacingError("That repository can't go there");
    repo.businessId = businessId;
  }

  async connect(): Promise<ConnectScreen> {
    await wait();
    const accounts = this.myAccounts();
    const ids = new Set(accounts.map((a) => a.id));
    const s = state();
    return {
      accounts,
      installations: s.installations.filter((i) => i.accountId && ids.has(i.accountId)),
      repos: s.repos.filter((r) => r.accountId && ids.has(r.accountId)),
      businesses: s.businesses.filter((b) => ids.has(b.accountId)).map((b) => ({ id: b.id, accountId: b.accountId, name: b.name })),
      audit: s.audit.filter((a) => ids.has(a.accountId)),
      appInstallUrl: "https://github.com/apps/rhino-gate/installations/new",
    };
  }

  async linkInstallation(accountId: string, installationId: number) {
    await wait();
    const acc = state().accounts.find((a) => a.id === accountId);
    if (!acc?.ndaVersions.includes(NDA_VERSION)) throw new UserFacingError("Accept the NDA before connecting code");
    log("linkInstallation", accountId, installationId);
    return 0;
  }

  async pull(pullId: string): Promise<PullDetail | null> {
    await wait();
    const s = state();
    const p = s.pulls.find((x) => x.id === pullId);
    if (!p) return null;
    const analysis = s.analyses.find((a) => a.pullId === pullId) ?? null;
    return {
      pull: { ...summary(p), authorLogin: p.authorLogin, headSha: p.headSha, isDraft: p.isDraft, state: p.state },
      analysis,
      findings: s.findings.filter((f) => f.pullId === pullId),
      reviews: s.reviews.filter((r) => r.pullId === pullId),
    };
  }

  async board(): Promise<BoardScreen> {
    await wait();
    const s = state();
    const held = s.pulls.filter((p) => p.status === "held");
    const now = Date.now();
    return {
      tasks: [...s.tasks].sort((a, b) => a.priority - b.priority || (a.dueAt ?? "z").localeCompare(b.dueAt ?? "z")),
      stats: {
        held: held.length,
        overdue: held.filter((p) => p.slaDueAt && Date.parse(p.slaDueAt) < now).length,
        dueToday: held.filter((p) => p.slaDueAt && Date.parse(p.slaDueAt) < now + 864e5).length,
        customers: s.accounts.length,
        businesses: s.businesses.length,
      },
      meId: STUB_USER.id,
      isLead: STUB_USER.staffRole === "lead",
      staff: s.staff
        .filter((m) => STUB_USER.staffRole === "lead" || m.profileId === STUB_USER.id)
        .map((m) => ({ profileId: m.profileId, name: personName(m.profileId), email: STUB_PEOPLE[m.profileId]?.email ?? "", role: m.role, accountIds: m.accountIds })),
    };
  }

  async reviewScreen(pullId: string): Promise<ReviewScreen | null> {
    await wait();
    const detail = await this.pull(pullId);
    if (!detail) return null;
    const s = state();
    const business = s.businesses.find((b) => b.id === detail.pull.businessId) ?? null;
    return {
      ...detail,
      business,
      knowledge: s.knowledge.filter((k) => k.businessId === business?.id),
      tasks: s.tasks.filter((t) => t.pullRequestId === pullId),
    };
  }

  async decide(pullId: string, decision: ReviewDecision, body: string, minutes: number | null, lineComments: LineComment[]) {
    await wait();
    const s = state();
    const p = s.pulls.find((x) => x.id === pullId);
    if (!p) throw new UserFacingError("No such pull request");
    log("decide", pullId, decision, minutes, `${lineComments.length} line comment(s)`);
    s.reviews.unshift({
      pullId,
      id: id("rv"),
      decision,
      body,
      reviewer: STUB_USER.name,
      headSha: p.headSha,
      createdAt: new Date().toISOString(),
      publishedAt: null,
    });
    p.status = decision === "request_changes" ? "changes_requested" : "approved";
    s.tasks.forEach((t) => {
      if (t.pullRequestId === pullId && t.status !== "done") t.status = "done";
    });
  }

  async codeSnapshot(pullId: string): Promise<CodeSnapshot | null> {
    await wait();
    log("code viewed", pullId);
    return STUB_CODE[pullId] ?? null;
  }

  async openFile(pullId: string, path: string): Promise<RepoFile> {
    await wait(400); // the worker fetches it
    const snapshot = STUB_CODE[pullId];
    if (!snapshot) throw new UserFacingError("No code captured for this pull request yet");
    if (!snapshot.tree.includes(path)) throw new UserFacingError("That file isn't in the repository at this commit");
    log("file opened", pullId, path);
    const content = STUB_REPO_FILES[path] ?? "";
    return path.endsWith(".png") ? { path, status: "binary", content: null } : { path, status: "ready", content };
  }

  async setTaskStatus(taskId: string, status: TaskStatus) {
    await wait();
    const t = state().tasks.find((x) => x.id === taskId);
    if (t) t.status = status;
  }

  async addTask(title: string, kind: TaskKind, businessId: string | null, dueAt: string | null, notes: string, assigneeId: string | null) {
    await wait();
    const s = state();
    const b = s.businesses.find((x) => x.id === businessId);
    const accountId = b?.accountId ?? null;
    let who = assigneeId;
    if (STUB_USER.staffRole !== "lead") who = STUB_USER.id;
    else if (!who) who = accountId ? pickReviewer(accountId) : STUB_USER.id;
    if (who && !canWorkOn(who, accountId)) throw new UserFacingError("Assign them to this customer first");
    s.tasks.push({
      id: id("t"),
      kind,
      status: "todo",
      priority: 3,
      title,
      notes,
      dueAt,
      effortMinutes: null,
      pullRequestId: null,
      businessId,
      businessName: b?.name ?? null,
      accountId,
      accountName: s.accounts.find((a) => a.id === accountId)?.name ?? null,
      riskTier: null,
      assigneeId: who,
      assigneeName: who ? personName(who) : null,
      createdAt: new Date().toISOString(),
    });
  }

  async assignTask(taskId: string, profileId: string | null) {
    await wait();
    const t = state().tasks.find((x) => x.id === taskId);
    if (!t) throw new UserFacingError("No such task");
    if (STUB_USER.staffRole !== "lead" && profileId !== STUB_USER.id) throw new UserFacingError("Only a lead can hand tasks to other people");
    if (profileId && !canWorkOn(profileId, t.accountId)) throw new UserFacingError("Assign them to this customer first");
    t.assigneeId = profileId;
    t.assigneeName = profileId ? personName(profileId) : null;
    log("assign task", taskId, profileId);
  }

  async customers(): Promise<CustomerRow[]> {
    await wait();
    const s = state();
    return s.accounts.map((a) => ({
      accountId: a.id,
      accountName: a.name,
      ndaAccepted: a.ndaVersions.includes(NDA_VERSION),
      reviewers: s.staff.filter((m) => m.accountIds.includes(a.id)).map((m) => personName(m.profileId)).sort(),
      businesses: s.businesses
        .filter((b) => b.accountId === a.id)
        .map((b) => ({ id: b.id, name: b.name, plan: b.plan, intent: b.intent, repoCount: s.repos.filter((r) => r.businessId === b.id).length })),
    }));
  }

  async setPlan(businessId: string, plan: Plan) {
    await wait();
    lead();
    const b = state().businesses.find((x) => x.id === businessId);
    if (b) b.plan = plan;
  }

  async dismissFinding(findingId: string) {
    await wait();
    const f = state().findings.find((x) => x.id === findingId);
    if (f) f.dismissed = true;
  }

  // leads: managing staff
  async staffScreen(): Promise<StaffScreen> {
    await wait();
    lead();
    const s = state();
    const now = Date.now();
    const mine = (pid: string) => s.tasks.filter((t) => t.assigneeId === pid);
    return {
      staff: [...s.staff]
        .sort((a, b) => a.role.localeCompare(b.role) || personName(a.profileId).localeCompare(personName(b.profileId)))
        .map((m) => ({
          profileId: m.profileId,
          name: personName(m.profileId),
          email: STUB_PEOPLE[m.profileId]?.email ?? "",
          role: m.role,
          addedAt: m.addedAt,
          customers: s.accounts.filter((a) => m.accountIds.includes(a.id)).map((a) => ({ id: a.id, name: a.name })),
          todo: mine(m.profileId).filter((t) => t.status === "todo").length,
          inProgress: mine(m.profileId).filter((t) => t.status === "in_progress").length,
          overdue: mine(m.profileId).filter((t) => t.status !== "done" && t.dueAt && Date.parse(t.dueAt) < now).length,
          doneWeek: mine(m.profileId).filter((t) => t.status === "done").length,
          isMe: m.profileId === STUB_USER.id,
        })),
      invites: s.staffInvites.filter((i) => Date.parse(i.expiresAt) > now),
      unassignedTasks: s.tasks.filter((t) => !t.assigneeId && t.status !== "done").length,
      customers: s.accounts.map((a) => ({ id: a.id, name: a.name })).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  async addStaff(email: string, role: StaffRole) {
    await wait();
    lead();
    const s = state();
    const address = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) throw new UserFacingError("That doesn't look like an email address");
    const known = Object.entries(STUB_PEOPLE).find(([, p]) => p.email === address)?.[0];
    if (known && s.staff.some((m) => m.profileId === known)) throw new UserFacingError(`${address} is already on the staff`);
    s.staffInvites = s.staffInvites.filter((i) => i.email !== address);
    log("add staff", address, role);
    if (known) {
      s.staff.push({ profileId: known, role, addedAt: new Date().toISOString(), accountIds: [] });
      return "added" as const;
    }
    const now = new Date();
    s.staffInvites.unshift({
      id: id("sinv"),
      email: address,
      role,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 14 * 864e5).toISOString(),
      emailSent: false,
    });
    return "invited" as const;
  }

  async revokeStaffInvite(inviteId: string) {
    await wait();
    lead();
    const s = state();
    s.staffInvites = s.staffInvites.filter((i) => i.id !== inviteId);
  }

  async setStaffRole(profileId: string, role: StaffRole) {
    await wait();
    lead();
    const s = state();
    const m = s.staff.find((x) => x.profileId === profileId);
    if (!m) throw new UserFacingError("That person isn't on the staff");
    if (role === "reviewer" && !s.staff.some((x) => x.role === "lead" && x.profileId !== profileId)) {
      throw new UserFacingError("Rhino Gate needs at least one lead");
    }
    m.role = role;
    if (profileId === STUB_USER.id) STUB_USER.staffRole = role;
    reassignOpenTasks(profileId);
  }

  async removeStaff(profileId: string) {
    await wait();
    lead();
    const s = state();
    const m = s.staff.find((x) => x.profileId === profileId);
    if (!m) throw new UserFacingError("That person isn't on the staff");
    if (m.role === "lead" && !s.staff.some((x) => x.role === "lead" && x.profileId !== profileId)) {
      throw new UserFacingError("Rhino Gate needs at least one lead: make someone else a lead first");
    }
    s.staff = s.staff.filter((x) => x.profileId !== profileId);
    reassignOpenTasks(profileId);
    log("remove staff", profileId);
  }

  async assignCustomer(profileId: string, accountId: string) {
    await wait();
    lead();
    const s = state();
    const m = s.staff.find((x) => x.profileId === profileId);
    if (!m) throw new UserFacingError("That person isn't on the staff");
    if (m.accountIds.includes(accountId)) return;
    m.accountIds.push(accountId);
    for (const t of s.tasks) {
      if (t.accountId === accountId && !t.assigneeId && t.status !== "done") {
        t.assigneeId = profileId;
        t.assigneeName = personName(profileId);
      }
    }
    this.stubAudit(accountId, "reviewer.assigned", { profile_id: profileId, name: personName(profileId) });
  }

  async unassignCustomer(profileId: string, accountId: string) {
    await wait();
    lead();
    const m = state().staff.find((x) => x.profileId === profileId);
    if (!m?.accountIds.includes(accountId)) throw new UserFacingError("That person isn't assigned to this customer");
    m.accountIds = m.accountIds.filter((a) => a !== accountId);
    reassignOpenTasks(profileId);
    this.stubAudit(accountId, "reviewer.unassigned", { profile_id: profileId });
  }
}
