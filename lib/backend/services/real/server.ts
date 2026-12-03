import "server-only";
import { createClient } from "@/lib/supabase/server";
import { appInstallUrl } from "@/lib/github";
import { NDA_VERSION } from "@/lib/nda";
import { UserFacingError, type ServerBackendService } from "@/lib/backend/interfaces/server";
import type {
  AccountRole,
  AccountSummary,
  AnalysisResult,
  AuditEntry,
  BoardScreen,
  Business,
  BusinessCard,
  BusinessProfile,
  BusinessScreen,
  CodeFile,
  CodeSnapshot,
  ConnectScreen,
  CustomerRow,
  Finding,
  HomeScreen,
  KnowledgeEntry,
  LineComment,
  Me,
  PendingInvite,
  PullDetail,
  PullSummary,
  RepoFile,
  Repository,
  Review,
  ReviewScreen,
  Task,
  TeamScreen,
  StaffMember,
  StaffRole,
  StaffScreen,
} from "@/lib/models";

// Row shapes as PostgREST returns them. Hand-written until `just gen-types` generates lib/supabase/database.types.ts
// from a running database; then these can come from the generated Database type instead.
type Json = Record<string, unknown>;
interface DbError {
  message: string;
  code?: string;
}
interface BusinessRow {
  id: string;
  account_id: string;
  name: string;
  website: string;
  intent: string;
  customers: string;
  stage: Business["stage"];
  framework: string;
  hosting: string;
  database: string;
  auth_provider: string;
  payments_provider: string;
  ai_tools: string[] | null;
  data_held: string;
  data_sensitivity: Business["dataSensitivity"];
  sla_hours: number;
  sla_fallback: Business["slaFallback"];
  plan: Business["plan"];
  onboarded_at: string | null;
  created_at: string;
}
interface RepoRow {
  id: string;
  account_id: string | null;
  business_id: string | null;
  full_name: string;
  private: boolean;
  active: boolean;
}
interface PullRow {
  id: string;
  number: number;
  title: string;
  html_url: string;
  status: PullSummary["status"];
  risk_tier: PullSummary["riskTier"];
  sla_due_at: string | null;
  updated_at: string;
  business_id: string | null;
  author_login: string;
  head_sha: string;
  is_draft: boolean;
  state: string;
  repositories: { full_name: string } | null;
  businesses: { name: string } | null;
}
interface KnowledgeRow {
  id: string;
  business_id: string;
  kind: KnowledgeEntry["kind"];
  title: string;
  body: string;
  updated_at: string;
}
interface FindingRow {
  id: string;
  tool: string;
  severity: Finding["severity"];
  tier: Finding["tier"];
  path: string;
  line: number | null;
  title: string;
  detail: string;
  fix_prompt: string;
  dismissed_at: string | null;
}
interface AnalysisRow {
  id: string;
  head_sha: string;
  risk_tier: AnalysisResult["riskTier"];
  tier_reasons: AnalysisResult["reasons"] | null;
  tools: AnalysisResult["tools"] | null;
  tests: AnalysisResult["tests"] | null;
  files_changed: number;
  lines_changed: number;
  effort_minutes: number;
  ai_draft: string | null;
  created_at: string;
}
interface ReviewRow {
  id: string;
  decision: Review["decision"];
  body: string;
  head_sha: string;
  created_at: string;
  published_at: string | null;
  profiles: { full_name: string; email: string | null } | null;
}
interface TaskRow {
  id: string;
  kind: Task["kind"];
  status: Task["status"];
  priority: number;
  title: string;
  notes: string;
  due_at: string | null;
  effort_minutes: number | null;
  pull_request_id: string | null;
  business_id: string | null;
  account_id: string | null;
  assignee_id: string | null;
  created_at: string;
  businesses: { name: string } | null;
  accounts: { name: string } | null;
  pull_requests: { risk_tier: Task["riskTier"] } | null;
  assignee: { full_name: string; email: string | null } | null;
}
interface StaffJson {
  profile_id: string;
  name: string;
  email: string | null;
  role: StaffRole;
  account_ids: string[];
}
interface StaffOverviewJson {
  staff: {
    profile_id: string;
    name: string;
    email: string | null;
    role: StaffRole;
    added_at: string;
    customers: { id: string; name: string }[];
    todo: number;
    in_progress: number;
    overdue: number;
    done_week: number;
  }[];
  invites: { id: string; email: string; role: StaffRole; created_at: string; expires_at: string; email_sent: boolean }[];
  unassigned_tasks: number;
  customers: { id: string; name: string }[];
}
interface MemberRow {
  role: AccountSummary["role"];
  accounts: { id: string; name: string; businesses: { count: number }[] | null } | null;
}
interface InstallationRow {
  installation_id: number | string;
  account_id: string | null;
  github_login: string;
  linked_at: string | null;
}
interface AuditRow {
  id: number;
  action: string;
  detail: Json;
  created_at: string;
}
interface CustomerAccountRow {
  id: string;
  name: string;
  nda_acceptances: { nda_version: string }[] | null;
  businesses: { id: string; name: string; plan: Business["plan"]; intent: string; repositories: { count: number }[] | null }[] | null;
}

/** The query's data as the row type the select asked for. Errors the database raises on purpose are for people. */
interface MemberListRow {
  account_id: string;
  role: AccountRole;
  created_at: string;
  profiles: { id: string; full_name: string; email: string | null } | null;
}

interface InviteRow {
  id: string;
  account_id: string;
  email: string;
  role: AccountRole;
  created_at: string;
  expires_at: string;
  email_sent_at: string | null;
  profiles: { full_name: string; email: string | null } | null;
}

interface MyInviteRow {
  id: string;
  account_id: string;
  account_name: string;
  role: AccountRole;
  invited_by: string;
  expires_at: string;
}

/** v1_admin_review_snapshot's result, as the worker wrote it (worker/src/rhino_gate_worker/snapshot.py). */
interface SnapshotRow {
  head_sha: string;
  captured_at: string;
  tree: string[];
  tree_truncated: boolean;
  files: {
    path: string;
    previous_path?: string | null;
    status: string;
    additions?: number;
    deletions?: number;
    patch?: string;
    risk: CodeFile["risk"];
    reasons?: string[];
    content?: string | null;
    content_status?: CodeFile["contentStatus"];
  }[];
}

function check<T>(res: { data: unknown; error: DbError | null }): T {
  if (res.error) {
    const { code, message } = res.error;
    // the codes our functions raise on purpose; 23505 only for our own messages, not Postgres' "duplicate key ..."
    const ours = ["42501", "22023", "P0002", "54000"].includes(code ?? "") || (code === "23505" && !message.startsWith("duplicate key"));
    if (ours) throw new UserFacingError(message);
    throw new Error(res.error.message);
  }
  return res.data as T;
}

const toBusiness = (r: BusinessRow): Business => ({
  id: r.id,
  accountId: r.account_id,
  name: r.name,
  website: r.website,
  intent: r.intent,
  customers: r.customers,
  stage: r.stage,
  framework: r.framework,
  hosting: r.hosting,
  database: r.database,
  authProvider: r.auth_provider,
  paymentsProvider: r.payments_provider,
  aiTools: r.ai_tools ?? [],
  dataHeld: r.data_held,
  dataSensitivity: r.data_sensitivity,
  slaHours: r.sla_hours,
  slaFallback: r.sla_fallback,
  plan: r.plan,
  onboardedAt: r.onboarded_at,
  createdAt: r.created_at,
});

const profileColumns = (p: Partial<BusinessProfile>): Json => {
  const map: Record<keyof BusinessProfile, string> = {
    name: "name",
    website: "website",
    intent: "intent",
    customers: "customers",
    stage: "stage",
    framework: "framework",
    hosting: "hosting",
    database: "database",
    authProvider: "auth_provider",
    paymentsProvider: "payments_provider",
    aiTools: "ai_tools",
    dataHeld: "data_held",
    dataSensitivity: "data_sensitivity",
    slaHours: "sla_hours",
    slaFallback: "sla_fallback",
  };
  const out: Json = {};
  for (const [k, v] of Object.entries(p)) if (v !== undefined) out[map[k as keyof BusinessProfile]] = v;
  return out;
};

const toRepo = (r: RepoRow): Repository => ({
  id: r.id,
  accountId: r.account_id,
  businessId: r.business_id,
  fullName: r.full_name,
  private: r.private,
  active: r.active,
});

const TASK_SELECT = "*, businesses(name), accounts(name), pull_requests(risk_tier), assignee:profiles!tasks_assignee_id_fkey(full_name, email)";

const PULL_SELECT =
  "id, number, title, html_url, status, risk_tier, sla_due_at, updated_at, business_id, author_login, head_sha, is_draft, state, repositories(full_name), businesses(name)";

const toPull = (r: PullRow): PullSummary => ({
  id: r.id,
  number: r.number,
  title: r.title,
  repo: r.repositories?.full_name ?? "",
  businessId: r.business_id,
  businessName: r.businesses?.name ?? null,
  status: r.status,
  riskTier: r.risk_tier,
  htmlUrl: r.html_url,
  slaDueAt: r.sla_due_at,
  updatedAt: r.updated_at,
});

const toKnowledge = (r: KnowledgeRow): KnowledgeEntry => ({
  id: r.id,
  businessId: r.business_id,
  kind: r.kind,
  title: r.title,
  body: r.body,
  updatedAt: r.updated_at,
});

const toFinding = (r: FindingRow): Finding => ({
  id: r.id,
  tool: r.tool,
  severity: r.severity,
  tier: r.tier,
  path: r.path,
  line: r.line,
  title: r.title,
  detail: r.detail,
  fixPrompt: r.fix_prompt,
  dismissed: !!r.dismissed_at,
});

const toAnalysis = (r: AnalysisRow): AnalysisResult => ({
  id: r.id,
  headSha: r.head_sha,
  riskTier: r.risk_tier,
  reasons: r.tier_reasons ?? [],
  tools: r.tools ?? {},
  tests: r.tests ?? {},
  filesChanged: r.files_changed,
  linesChanged: r.lines_changed,
  effortMinutes: r.effort_minutes,
  aiDraft: r.ai_draft,
  createdAt: r.created_at,
});

const toReview = (r: ReviewRow): Review => ({
  id: r.id,
  decision: r.decision,
  body: r.body,
  reviewer: r.profiles?.full_name || r.profiles?.email || "Rhino Gate",
  headSha: r.head_sha,
  createdAt: r.created_at,
  publishedAt: r.published_at,
});

const toTask = (r: TaskRow): Task => ({
  id: r.id,
  kind: r.kind,
  status: r.status,
  priority: r.priority,
  title: r.title,
  notes: r.notes,
  dueAt: r.due_at,
  effortMinutes: r.effort_minutes,
  pullRequestId: r.pull_request_id,
  businessId: r.business_id,
  businessName: r.businesses?.name ?? null,
  accountId: r.account_id,
  accountName: r.accounts?.name ?? null,
  riskTier: r.pull_requests?.risk_tier ?? null,
  assigneeId: r.assignee_id,
  assigneeName: r.assignee ? r.assignee.full_name || r.assignee.email || "Staff" : null,
  createdAt: r.created_at,
});

const toStaffMember = (r: StaffJson): StaffMember => ({
  profileId: r.profile_id,
  name: r.name || r.email || "Staff",
  email: r.email ?? "",
  role: r.role,
  accountIds: r.account_ids ?? [],
});

export class SupabaseServerBackend implements ServerBackendService {
  private async db() {
    return createClient();
  }

  private async uid(): Promise<string> {
    const db = await this.db();
    const { data } = await db.auth.getClaims();
    const id = data?.claims?.sub;
    if (!id) throw new UserFacingError("Sign in first");
    return id;
  }

  // auth
  async me(): Promise<Me | null> {
    const db = await this.db();
    const { data } = await db.auth.getClaims();
    const id = data?.claims?.sub;
    if (!id) return null;
    const profile = check<{ email: string | null; full_name: string } | null>(
      await db.from("profiles").select("email, full_name").eq("id", id).maybeSingle(),
    );
    const staffRole = check<StaffRole | null>(await db.rpc("my_staff_role")) ?? null;
    return { id, email: profile?.email ?? "", name: profile?.full_name ?? "", isAdmin: staffRole !== null, staffRole };
  }

  async sendCode(email: string) {
    const db = await this.db();
    check<unknown>(await db.auth.signInWithOtp({ email, options: { shouldCreateUser: true } }));
  }

  async verifyCode(email: string, code: string) {
    const db = await this.db();
    const { error } = await db.auth.verifyOtp({ email, token: code, type: "email" });
    if (error) throw new UserFacingError("That code didn't work. Check it, or send a new one.");
  }

  async signOut() {
    const db = await this.db();
    await db.auth.signOut();
  }

  async updateName(name: string) {
    const db = await this.db();
    check<unknown>(await db.from("profiles").update({ full_name: name.trim() }).eq("id", await this.uid()));
  }

  // customer
  private async accountSummaries(): Promise<AccountSummary[]> {
    const db = await this.db();
    const uid = await this.uid();
    const members = check<MemberRow[]>(
      await db.from("account_members").select("role, accounts(id, name, businesses(count))").eq("profile_id", uid),
    );
    const ndas = check<{ account_id: string }[]>(await db.from("nda_acceptances").select("account_id").eq("nda_version", NDA_VERSION));
    const accepted = new Set(ndas.map((n) => n.account_id));
    return members
      .flatMap((m) => (m.accounts ? [{ ...m.accounts, role: m.role }] : []))
      .map((a) => ({
        id: a.id,
        name: a.name,
        role: a.role,
        ndaAccepted: accepted.has(a.id),
        businessCount: a.businesses?.[0]?.count ?? 0,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async home(): Promise<HomeScreen> {
    const me = await this.me();
    if (!me) throw new UserFacingError("Sign in first");
    const [accounts, invites] = await Promise.all([this.accountSummaries(), this.myInvites()]);
    const ids = accounts.map((a) => a.id);
    if (!ids.length) return { me, accounts, invites, businesses: [], recentPulls: [], unassignedRepos: 0 };
    const db = await this.db();
    const [businesses, pulls, held, unassigned] = await Promise.all([
      db
        .from("businesses")
        .select("id, account_id, name, intent, plan, stage, onboarded_at, repositories(count)")
        .in("account_id", ids)
        .order("name"),
      db.from("pull_requests").select(PULL_SELECT).in("account_id", ids).order("updated_at", { ascending: false }).limit(10),
      db.from("pull_requests").select("business_id").in("account_id", ids).eq("status", "held"),
      db.from("repositories").select("id").in("account_id", ids).is("business_id", null).eq("active", true),
    ]);
    const heldRows = check<{ business_id: string | null }[]>(held);
    type CardRow = Pick<BusinessRow, "id" | "account_id" | "name" | "intent" | "plan" | "stage" | "onboarded_at"> & {
      repositories: { count: number }[] | null;
    };
    const cards: BusinessCard[] = check<CardRow[]>(businesses).map((b) => ({
      id: b.id,
      accountId: b.account_id,
      name: b.name,
      intent: b.intent,
      plan: b.plan,
      stage: b.stage,
      repoCount: b.repositories?.[0]?.count ?? 0,
      heldCount: heldRows.filter((h) => h.business_id === b.id).length,
      onboarded: !!b.onboarded_at,
    }));
    return {
      me,
      accounts,
      invites,
      businesses: cards,
      recentPulls: check<PullRow[]>(pulls).map(toPull),
      unassignedRepos: check<{ id: string }[]>(unassigned).length,
    };
  }

  async createAccount(name: string) {
    const db = await this.db();
    return check<string>(await db.rpc("v1_create_account", { p_name: name }));
  }

  async acceptNda(accountId: string, signerName: string) {
    const db = await this.db();
    check<unknown>(await db.rpc("v1_accept_nda", { p_account_id: accountId, p_nda_version: NDA_VERSION, p_signer_name: signerName }));
  }

  async teamScreen(): Promise<TeamScreen> {
    const me = await this.me();
    if (!me) throw new UserFacingError("Sign in first");
    const accounts = await this.accountSummaries();
    const ids = accounts.map((a) => a.id);
    if (!ids.length) return { me, teams: [] };
    const db = await this.db();
    const [members, invites] = await Promise.all([
      db.from("account_members").select("account_id, role, created_at, profiles(id, full_name, email)").in("account_id", ids),
      db
        .from("account_invites")
        .select("id, account_id, email, role, created_at, expires_at, email_sent_at, profiles!account_invites_invited_by_fkey(full_name, email)")
        .in("account_id", ids)
        .is("accepted_at", null)
        .is("revoked_at", null)
        .order("created_at", { ascending: false }),
    ]);
    const memberRows = check<MemberListRow[]>(members);
    const inviteRows = check<InviteRow[]>(invites);
    const now = Date.now();
    return {
      me,
      teams: accounts.map((account) => ({
        account,
        members: memberRows
          .filter((m) => m.account_id === account.id && m.profiles)
          .map((m) => ({
            profileId: m.profiles!.id,
            name: m.profiles!.full_name || m.profiles!.email || "",
            email: m.profiles!.email ?? "",
            role: m.role,
            joinedAt: m.created_at,
            isMe: m.profiles!.id === me.id,
          }))
          .sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === "owner" ? -1 : 1)),
        invites: inviteRows
          .filter((i) => i.account_id === account.id)
          .map((i) => ({
            id: i.id,
            email: i.email,
            role: i.role,
            invitedBy: i.profiles?.full_name || i.profiles?.email || "Someone",
            createdAt: i.created_at,
            expiresAt: i.expires_at,
            expired: new Date(i.expires_at).getTime() <= now,
            emailSent: i.email_sent_at !== null,
          })),
      })),
    };
  }

  async inviteMember(accountId: string, email: string, role: AccountRole) {
    const db = await this.db();
    return check<string>(await db.rpc("v1_invite_member", { p_account_id: accountId, p_email: email, p_role: role }));
  }

  async revokeInvite(inviteId: string) {
    const db = await this.db();
    check<unknown>(await db.rpc("v1_revoke_invite", { p_invite_id: inviteId }));
  }

  async setMemberRole(accountId: string, profileId: string, role: AccountRole) {
    const db = await this.db();
    check<unknown>(await db.rpc("v1_set_member_role", { p_account_id: accountId, p_profile_id: profileId, p_role: role }));
  }

  async removeMember(accountId: string, profileId: string) {
    const db = await this.db();
    check<unknown>(await db.rpc("v1_remove_member", { p_account_id: accountId, p_profile_id: profileId }));
  }

  async myInvites(): Promise<PendingInvite[]> {
    const db = await this.db();
    const rows = check<MyInviteRow[]>(await db.rpc("v1_my_invites"));
    return rows.map((r) => ({
      id: r.id,
      accountId: r.account_id,
      accountName: r.account_name,
      role: r.role,
      invitedBy: r.invited_by,
      expiresAt: r.expires_at,
    }));
  }

  async acceptInvite(inviteId: string) {
    const db = await this.db();
    return check<string>(await db.rpc("v1_accept_invite", { p_invite_id: inviteId }));
  }

  async business(id: string): Promise<BusinessScreen | null> {
    const db = await this.db();
    const row = check<BusinessRow | null>(await db.from("businesses").select("*").eq("id", id).maybeSingle());
    if (!row) return null;
    const account = (await this.accountSummaries()).find((a) => a.id === row.account_id);
    if (!account) return null;
    const [knowledge, repos, pulls] = await Promise.all([
      db.from("business_knowledge").select("*").eq("business_id", id).order("updated_at", { ascending: false }),
      db.from("repositories").select("*").eq("account_id", row.account_id).eq("active", true).order("full_name"),
      db.from("pull_requests").select(PULL_SELECT).eq("business_id", id).order("updated_at", { ascending: false }).limit(25),
    ]);
    const allRepos = check<RepoRow[]>(repos).map(toRepo);
    return {
      business: toBusiness(row),
      account,
      knowledge: check<KnowledgeRow[]>(knowledge).map(toKnowledge),
      repos: allRepos.filter((r) => r.businessId === id),
      availableRepos: allRepos.filter((r) => r.businessId === null),
      pulls: check<PullRow[]>(pulls).map(toPull),
    };
  }

  async createBusiness(accountId: string, profile: BusinessProfile, finished: boolean) {
    const db = await this.db();
    const row = check<{ id: string }>(
      await db
        .from("businesses")
        .insert({ account_id: accountId, ...profileColumns(profile), onboarded_at: finished ? new Date().toISOString() : null })
        .select("id")
        .single(),
    );
    return row.id;
  }

  async updateBusiness(id: string, profile: Partial<BusinessProfile>, finished?: boolean) {
    const db = await this.db();
    const cols = profileColumns(profile);
    if (finished) cols.onboarded_at = new Date().toISOString();
    check<unknown>(await db.from("businesses").update(cols).eq("id", id));
  }

  async deleteBusiness(id: string) {
    const db = await this.db();
    check<unknown>(await db.from("businesses").delete().eq("id", id));
  }

  async addKnowledge(businessId: string, accountId: string, entry: { kind: KnowledgeEntry["kind"]; title: string; body: string }) {
    const db = await this.db();
    check<unknown>(await db.from("business_knowledge").insert({ business_id: businessId, account_id: accountId, ...entry }));
  }

  async updateKnowledge(id: string, entry: { kind: KnowledgeEntry["kind"]; title: string; body: string }) {
    const db = await this.db();
    check<unknown>(await db.from("business_knowledge").update(entry).eq("id", id));
  }

  async deleteKnowledge(id: string) {
    const db = await this.db();
    check<unknown>(await db.from("business_knowledge").delete().eq("id", id));
  }

  async assignRepo(repoId: string, businessId: string | null) {
    const db = await this.db();
    check<unknown>(await db.from("repositories").update({ business_id: businessId }).eq("id", repoId));
  }

  async connect(): Promise<ConnectScreen> {
    const accounts = await this.accountSummaries();
    const ids = accounts.map((a) => a.id);
    if (!ids.length) return { accounts, installations: [], repos: [], businesses: [], audit: [], appInstallUrl: appInstallUrl() };
    const db = await this.db();
    const [inst, repos, businesses, audit] = await Promise.all([
      db.from("github_installations").select("*").in("account_id", ids).is("deleted_at", null),
      db.from("repositories").select("*").in("account_id", ids).eq("active", true).order("full_name"),
      db.from("businesses").select("id, account_id, name").in("account_id", ids).order("name"),
      db.from("audit_log").select("id, action, detail, created_at").in("account_id", ids).order("created_at", { ascending: false }).limit(25),
    ]);
    return {
      accounts,
      installations: check<InstallationRow[]>(inst).map((i) => ({
        installationId: Number(i.installation_id),
        accountId: i.account_id,
        githubLogin: i.github_login,
        linkedAt: i.linked_at,
      })),
      repos: check<RepoRow[]>(repos).map(toRepo),
      businesses: check<{ id: string; account_id: string; name: string }[]>(businesses).map((b) => ({ id: b.id, accountId: b.account_id, name: b.name })),
      audit: check<AuditRow[]>(audit).map((a): AuditEntry => ({ id: a.id, action: a.action, detail: a.detail, createdAt: a.created_at })),
      appInstallUrl: appInstallUrl(),
    };
  }

  async linkInstallation(accountId: string, installationId: number) {
    const db = await this.db();
    return check<number>(
      await db.rpc("v1_link_installation", { p_account_id: accountId, p_installation_id: installationId, p_nda_version: NDA_VERSION }),
    );
  }

  async pull(id: string): Promise<PullDetail | null> {
    const db = await this.db();
    const row = check<PullRow | null>(await db.from("pull_requests").select(PULL_SELECT).eq("id", id).maybeSingle());
    if (!row) return null;
    const [analysis, reviews] = await Promise.all([
      db.from("analyses").select("*").eq("pull_request_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      db.from("reviews").select("*, profiles(full_name, email)").eq("pull_request_id", id).order("created_at", { ascending: false }),
    ]);
    const a = check<AnalysisRow | null>(analysis);
    const findings = a ? check<FindingRow[]>(await db.from("findings").select("*").eq("analysis_id", a.id)) : [];
    return {
      pull: { ...toPull(row), authorLogin: row.author_login, headSha: row.head_sha, isDraft: row.is_draft, state: row.state },
      analysis: a ? toAnalysis(a) : null,
      findings: findings.map(toFinding),
      reviews: check<ReviewRow[]>(reviews).map(toReview),
    };
  }

  // staff
  async board(): Promise<BoardScreen> {
    const db = await this.db();
    const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
    const [me, staff] = await Promise.all([this.me(), db.rpc("v1_admin_staff")]);
    const [tasks, held, accounts, businesses] = await Promise.all([
      db
        .from("tasks")
        .select(TASK_SELECT)
        .or(`status.neq.done,done_at.gte.${weekAgo}`)
        .order("priority")
        .order("due_at", { nullsFirst: false }),
      db.from("pull_requests").select("sla_due_at").eq("status", "held"),
      db.from("accounts").select("id", { count: "exact", head: true }),
      db.from("businesses").select("id", { count: "exact", head: true }),
    ]);
    const now = Date.now();
    const endOfDay = new Date();
    endOfDay.setHours(23, 59, 59, 999);
    const heldRows = check<{ sla_due_at: string | null }[]>(held);
    const due = (h: { sla_due_at: string | null }) => (h.sla_due_at ? Date.parse(h.sla_due_at) : Infinity);
    return {
      tasks: check<TaskRow[]>(tasks).map(toTask),
      stats: {
        held: heldRows.length,
        overdue: heldRows.filter((h) => due(h) < now).length,
        dueToday: heldRows.filter((h) => due(h) <= endOfDay.getTime()).length,
        customers: accounts.count ?? 0,
        businesses: businesses.count ?? 0,
      },
      meId: me?.id ?? "",
      isLead: me?.staffRole === "lead",
      staff: check<StaffJson[]>(staff).map(toStaffMember),
    };
  }

  async reviewScreen(pullId: string): Promise<ReviewScreen | null> {
    const detail = await this.pull(pullId);
    if (!detail) return null;
    const db = await this.db();
    const businessId = detail.pull.businessId;
    const tasks = check<TaskRow[]>(await db.from("tasks").select(TASK_SELECT).eq("pull_request_id", pullId).order("created_at"));
    let business: BusinessRow | null = null;
    let knowledge: KnowledgeRow[] = [];
    if (businessId) {
      const [b, k] = await Promise.all([
        db.from("businesses").select("*").eq("id", businessId).maybeSingle(),
        db.from("business_knowledge").select("*").eq("business_id", businessId).order("updated_at", { ascending: false }),
      ]);
      business = check<BusinessRow | null>(b);
      knowledge = check<KnowledgeRow[]>(k);
    }
    return { ...detail, business: business ? toBusiness(business) : null, knowledge: knowledge.map(toKnowledge), tasks: tasks.map(toTask) };
  }

  async decide(pullId: string, decision: Review["decision"], body: string, minutes: number | null, lineComments: LineComment[]) {
    const db = await this.db();
    check<unknown>(
      await db.rpc("v2_admin_decide", {
        p_pull_request_id: pullId,
        p_decision: decision,
        p_body: body,
        p_minutes_spent: minutes,
        p_line_comments: lineComments,
      }),
    );
  }

  async codeSnapshot(pullId: string): Promise<CodeSnapshot | null> {
    const db = await this.db();
    const row = check<SnapshotRow | null>(await db.rpc("v1_admin_review_snapshot", { p_pull_request_id: pullId }));
    if (!row) return null;
    return {
      headSha: row.head_sha,
      capturedAt: row.captured_at,
      tree: row.tree,
      treeTruncated: row.tree_truncated,
      files: row.files.map((f) => ({
        path: f.path,
        previousPath: f.previous_path ?? null,
        status: f.status,
        additions: f.additions ?? 0,
        deletions: f.deletions ?? 0,
        patch: f.patch ?? "",
        risk: f.risk,
        reasons: f.reasons ?? [],
        content: f.content ?? null,
        contentStatus: f.content_status ?? null,
      })),
    };
  }

  async openFile(pullId: string, path: string): Promise<RepoFile> {
    const db = await this.db();
    return check<RepoFile>(await db.rpc("v1_admin_request_file", { p_pull_request_id: pullId, p_path: path }));
  }

  async setTaskStatus(taskId: string, status: Task["status"]) {
    const db = await this.db();
    check<unknown>(await db.rpc("v1_admin_set_task_status", { p_task_id: taskId, p_status: status }));
  }

  async addTask(title: string, kind: Task["kind"], businessId: string | null, dueAt: string | null, notes: string, assigneeId: string | null) {
    const db = await this.db();
    check<unknown>(
      await db.rpc("v2_admin_add_task", {
        p_title: title,
        p_kind: kind,
        p_business_id: businessId,
        p_due_at: dueAt,
        p_notes: notes,
        p_assignee_id: assigneeId,
      }),
    );
  }

  async assignTask(taskId: string, profileId: string | null) {
    const db = await this.db();
    check<unknown>(await db.rpc("v1_admin_assign_task", { p_task_id: taskId, p_profile_id: profileId }));
  }

  async customers(): Promise<CustomerRow[]> {
    const db = await this.db();
    const [rows, assigned] = await Promise.all([
      db.from("accounts").select("id, name, nda_acceptances(nda_version), businesses(id, name, plan, intent, repositories(count))").order("name"),
      db.from("staff_assignments").select("profile_id, account_id"),
    ]);
    const accounts = check<CustomerAccountRow[]>(rows);
    const assignments = check<{ profile_id: string; account_id: string }[]>(assigned);
    const ids = [...new Set(assignments.map((x) => x.profile_id))];
    const people = ids.length
      ? check<{ id: string; full_name: string; email: string | null }[]>(await db.from("profiles").select("id, full_name, email").in("id", ids))
      : [];
    const nameOf = new Map(people.map((p) => [p.id, p.full_name || p.email || "Staff"]));
    return accounts.map((a) => ({
      accountId: a.id,
      accountName: a.name,
      reviewers: assignments.filter((x) => x.account_id === a.id).map((x) => nameOf.get(x.profile_id) ?? "Staff").sort(),
      ndaAccepted: (a.nda_acceptances ?? []).some((n) => n.nda_version === NDA_VERSION),
      businesses: (a.businesses ?? []).map((b) => ({
        id: b.id,
        name: b.name,
        plan: b.plan,
        intent: b.intent,
        repoCount: b.repositories?.[0]?.count ?? 0,
      })),
    }));
  }

  async setPlan(businessId: string, plan: Business["plan"]) {
    const db = await this.db();
    check<unknown>(await db.rpc("v1_admin_set_plan", { p_business_id: businessId, p_plan: plan }));
  }

  async dismissFinding(findingId: string) {
    const db = await this.db();
    check<unknown>(await db.from("findings").update({ dismissed_at: new Date().toISOString() }).eq("id", findingId));
  }

  // leads: managing staff
  async staffScreen(): Promise<StaffScreen> {
    const db = await this.db();
    const [me, overview] = await Promise.all([this.me(), db.rpc("v1_lead_staff")]);
    const o = check<StaffOverviewJson>(overview);
    return {
      staff: o.staff.map((x) => ({
        profileId: x.profile_id,
        name: x.name || x.email || "Staff",
        email: x.email ?? "",
        role: x.role,
        addedAt: x.added_at,
        customers: x.customers,
        todo: x.todo,
        inProgress: x.in_progress,
        overdue: x.overdue,
        doneWeek: x.done_week,
        isMe: x.profile_id === me?.id,
      })),
      invites: o.invites.map((i) => ({
        id: i.id,
        email: i.email,
        role: i.role,
        createdAt: i.created_at,
        expiresAt: i.expires_at,
        emailSent: i.email_sent,
      })),
      unassignedTasks: o.unassigned_tasks,
      customers: o.customers,
    };
  }

  async addStaff(email: string, role: StaffRole) {
    const db = await this.db();
    return check<"added" | "invited">(await db.rpc("v1_lead_add_staff", { p_email: email, p_role: role }));
  }

  async revokeStaffInvite(inviteId: string) {
    const db = await this.db();
    check<unknown>(await db.rpc("v1_lead_revoke_staff_invite", { p_invite_id: inviteId }));
  }

  async setStaffRole(profileId: string, role: StaffRole) {
    const db = await this.db();
    check<unknown>(await db.rpc("v1_lead_set_staff_role", { p_profile_id: profileId, p_role: role }));
  }

  async removeStaff(profileId: string) {
    const db = await this.db();
    check<unknown>(await db.rpc("v1_lead_remove_staff", { p_profile_id: profileId }));
  }

  async assignCustomer(profileId: string, accountId: string) {
    const db = await this.db();
    check<unknown>(await db.rpc("v1_lead_assign_customer", { p_profile_id: profileId, p_account_id: accountId }));
  }

  async unassignCustomer(profileId: string, accountId: string) {
    const db = await this.db();
    check<unknown>(await db.rpc("v1_lead_unassign_customer", { p_profile_id: profileId, p_account_id: accountId }));
  }
}
