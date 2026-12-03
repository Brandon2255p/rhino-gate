// Domain types the screens use. No logic, no IO (Together's MVVM: lib/models).

export type Plan = "scan" | "guard" | "partner";
export type RiskTier = "t0" | "t1" | "t2" | "t3" | "t4";
export type PrStatus =
  | "queued"
  | "analysing"
  | "passed"
  | "held"
  | "blocked"
  | "approved"
  | "changes_requested"
  | "overridden"
  | "released"
  | "closed";
export type Severity = "info" | "low" | "medium" | "high" | "critical";
export type ReviewDecision = "approve" | "request_changes" | "approve_with_notes";
export type TaskKind = "review" | "post_merge_review" | "critical" | "onboarding" | "follow_up";
export type TaskStatus = "todo" | "in_progress" | "done";
export type SlaFallback = "keep_holding" | "release_with_warning";
export type KnowledgeKind = "note" | "architecture" | "decision" | "link" | "contact";
export type DataSensitivity = "none" | "personal" | "financial" | "health";
export type Stage = "idea" | "building" | "live" | "scaling";

/** Rhino Gate staff: a lead sees every customer and manages staff; a reviewer sees the customers assigned to them. */
export type StaffRole = "lead" | "reviewer";

export interface Me {
  id: string;
  email: string;
  name: string;
  /** staff (lead or reviewer) */
  isAdmin: boolean;
  staffRole: StaffRole | null;
}

export type AccountRole = "owner" | "member";

export interface AccountSummary {
  id: string;
  name: string;
  role: AccountRole;
  ndaAccepted: boolean;
  businessCount: number;
}

export interface BusinessProfile {
  name: string;
  website: string;
  intent: string;
  customers: string;
  stage: Stage;
  framework: string;
  hosting: string;
  database: string;
  authProvider: string;
  paymentsProvider: string;
  aiTools: string[];
  dataHeld: string;
  dataSensitivity: DataSensitivity;
  slaHours: number;
  slaFallback: SlaFallback;
}

export interface Business extends BusinessProfile {
  id: string;
  accountId: string;
  plan: Plan;
  onboardedAt: string | null;
  createdAt: string;
}

export interface BusinessCard {
  id: string;
  accountId: string;
  name: string;
  intent: string;
  plan: Plan;
  stage: Stage;
  repoCount: number;
  heldCount: number;
  onboarded: boolean;
}

export interface KnowledgeEntry {
  id: string;
  businessId: string;
  kind: KnowledgeKind;
  title: string;
  body: string;
  updatedAt: string;
}

export interface Repository {
  id: string;
  accountId: string | null;
  businessId: string | null;
  fullName: string;
  private: boolean;
  active: boolean;
}

export interface Installation {
  installationId: number;
  accountId: string | null;
  githubLogin: string;
  linkedAt: string | null;
}

export interface PullSummary {
  id: string;
  number: number;
  title: string;
  repo: string;
  businessId: string | null;
  businessName: string | null;
  status: PrStatus;
  riskTier: RiskTier | null;
  htmlUrl: string;
  slaDueAt: string | null;
  updatedAt: string;
}

export interface Finding {
  id: string;
  tool: string;
  severity: Severity;
  tier: RiskTier;
  path: string;
  line: number | null;
  title: string;
  detail: string;
  fixPrompt: string;
  dismissed: boolean;
}

export interface TierReason {
  source: string;
  tier: RiskTier;
  reason: string;
  path: string;
}

export interface AnalysisResult {
  id: string;
  headSha: string;
  riskTier: RiskTier;
  reasons: TierReason[];
  tools: Record<string, { ok: boolean; findings: number; seconds: number; error?: string }>;
  tests: { framework?: string | null; test_files?: number; risky_changes_without_tests?: string[] };
  filesChanged: number;
  linesChanged: number;
  effortMinutes: number;
  aiDraft: string | null;
  createdAt: string;
}

export interface Review {
  id: string;
  decision: ReviewDecision;
  body: string;
  reviewer: string;
  headSha: string;
  createdAt: string;
  publishedAt: string | null;
}

export interface PullDetail {
  pull: PullSummary & { authorLogin: string; headSha: string; isDraft: boolean; state: string };
  analysis: AnalysisResult | null;
  findings: Finding[];
  reviews: Review[];
}

export interface AuditEntry {
  id: number;
  action: string;
  detail: Record<string, unknown>;
  createdAt: string;
}

export interface Task {
  id: string;
  kind: TaskKind;
  status: TaskStatus;
  priority: number;
  title: string;
  notes: string;
  dueAt: string | null;
  effortMinutes: number | null;
  pullRequestId: string | null;
  businessId: string | null;
  businessName: string | null;
  accountId: string | null;
  accountName: string | null;
  riskTier: RiskTier | null;
  /** the staff member doing it; null: unassigned, for a lead to hand out */
  assigneeId: string | null;
  assigneeName: string | null;
  createdAt: string;
}

// screens
export interface HomeScreen {
  me: Me;
  accounts: AccountSummary[];
  /** Invitations to other accounts waiting for the signed-in person */
  invites: PendingInvite[];
  businesses: BusinessCard[];
  recentPulls: PullSummary[];
  unassignedRepos: number;
}

/** Someone in a customer account. */
export interface TeamMember {
  profileId: string;
  name: string;
  email: string;
  role: AccountRole;
  joinedAt: string;
  isMe: boolean;
}

/** An invitation to an account that hasn't been accepted or withdrawn. */
export interface TeamInvite {
  id: string;
  email: string;
  role: AccountRole;
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
  expired: boolean;
  emailSent: boolean;
}

export interface AccountTeam {
  account: AccountSummary;
  members: TeamMember[];
  invites: TeamInvite[];
}

export interface TeamScreen {
  me: Me;
  teams: AccountTeam[];
}

/** An invitation waiting for the signed-in person (matched by their email address). */
export interface PendingInvite {
  id: string;
  accountId: string;
  accountName: string;
  role: AccountRole;
  invitedBy: string;
  expiresAt: string;
}

export interface BusinessScreen {
  business: Business;
  account: AccountSummary;
  knowledge: KnowledgeEntry[];
  repos: Repository[];
  availableRepos: Repository[];
  pulls: PullSummary[];
}

export interface ConnectScreen {
  accounts: AccountSummary[];
  installations: Installation[];
  repos: Repository[];
  businesses: { id: string; accountId: string; name: string }[];
  audit: AuditEntry[];
  appInstallUrl: string | null;
}

/** Someone on Rhino Gate's staff, as the board's filter and hand-out menu need them. */
export interface StaffMember {
  profileId: string;
  name: string;
  email: string;
  role: StaffRole;
  /** the customers assigned to them (leads work on every customer anyway) */
  accountIds: string[];
}

export interface BoardScreen {
  tasks: Task[];
  stats: { held: number; overdue: number; dueToday: number; customers: number; businesses: number };
  meId: string;
  isLead: boolean;
  /** leads: all staff; reviewers: themselves */
  staff: StaffMember[];
}

/** Whose tasks the board shows: "all", "mine", "unassigned", or one staff member's profile id. */
export type BoardFilter = string;

/** A staff member on the leads' Staff page, with their customers and workload. */
export interface StaffRow {
  profileId: string;
  name: string;
  email: string;
  role: StaffRole;
  addedAt: string;
  customers: { id: string; name: string }[];
  todo: number;
  inProgress: number;
  overdue: number;
  doneWeek: number;
  isMe: boolean;
}

/** A lead's invitation to join the staff, waiting for the person's first sign-in. */
export interface StaffInvite {
  id: string;
  email: string;
  role: StaffRole;
  createdAt: string;
  expiresAt: string;
  emailSent: boolean;
}

export interface StaffScreen {
  staff: StaffRow[];
  invites: StaffInvite[];
  unassignedTasks: number;
  customers: { id: string; name: string }[];
}

export interface ReviewScreen extends PullDetail {
  business: Business | null;
  knowledge: KnowledgeEntry[];
  tasks: Task[];
}

/** How far a reviewer's file fetch got (private.file_snapshots). */
export type FileStatus = "pending" | "ready" | "missing" | "binary" | "too_large" | "failed";

/** One changed file as the reviewer sees it: its diff, and its full text when it is risky. Secrets are masked. */
export interface CodeFile {
  path: string;
  previousPath: string | null;
  status: string;
  additions: number;
  deletions: number;
  patch: string;
  risk: RiskTier;
  reasons: string[];
  content: string | null;
  contentStatus: FileStatus | null;
}

/** What the worker saved of a pull request at the analysed commit, for staff only. */
export interface CodeSnapshot {
  headSha: string;
  capturedAt: string;
  files: CodeFile[];
  tree: string[];
  treeTruncated: boolean;
}

/** Any file in the repository at the snapshot's commit, opened for context. */
export interface RepoFile {
  path: string;
  status: FileStatus;
  content: string | null;
}

/** A reviewer's comment on a line of the new version of a file; posted on GitHub as a review. */
export interface LineComment {
  path: string;
  line: number;
  body: string;
}

export interface CustomerRow {
  accountId: string;
  accountName: string;
  ndaAccepted: boolean;
  /** names of the staff assigned to this customer */
  reviewers: string[];
  businesses: { id: string; name: string; plan: Plan; repoCount: number; intent: string }[];
}
