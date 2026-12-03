import type {
  AccountRole,
  AnalysisResult,
  AuditEntry,
  Business,
  Finding,
  Installation,
  KnowledgeEntry,
  PrStatus,
  Repository,
  Review,
  RiskTier,
  StaffRole,
  Task,
} from "@/lib/models";

// Seed data for the stub backend: Brandon's own businesses (InboxForge with two repos, Together with one) and a
// sample customer with a held pull request, so every screen has something real-looking to show.

export const STUB_USER = {
  id: "u-brandon",
  email: "brandon@rhino-gate.com",
  name: "Brandon Piner",
  isAdmin: true,
  staffRole: "lead" as StaffRole | null,
};

const hoursFromNow = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
const daysAgo = (d: number) => new Date(Date.now() - d * 864e5).toISOString();

export interface StubAccount {
  id: string;
  name: string;
  members: string[];
  /** members' roles; anyone not listed is an owner */
  roles?: Record<string, AccountRole>;
  ndaVersions: string[];
}

export interface StubInvite {
  id: string;
  accountId: string;
  email: string;
  role: AccountRole;
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
  emailSent: boolean;
  acceptedAt?: string;
  revokedAt?: string;
}

/** Everyone the stub knows, by profile id. */
export const STUB_PEOPLE: Record<string, { name: string; email: string; joinedAt: string }> = {
  "u-brandon": { name: "Brandon Piner", email: "brandon@rhino-gate.com", joinedAt: "2026-11-20T09:00:00.000Z" },
  "u-thandi": { name: "Thandi Mokoena", email: "thandi@inboxforge.co.za", joinedAt: "2026-11-28T09:00:00.000Z" },
  "u-lerato": { name: "Lerato Dlamini", email: "lerato@emberandwick.co.za", joinedAt: "2026-11-25T09:00:00.000Z" },
  "u-zanele": { name: "Zanele Khumalo", email: "zanele@kasicuts.co.za", joinedAt: "2026-11-30T09:00:00.000Z" },
  "u-nomsa": { name: "Nomsa Ndlovu", email: "nomsa@rhino-gate.com", joinedAt: "2026-12-01T09:00:00.000Z" },
};

export interface StubStaff {
  profileId: string;
  role: StaffRole;
  addedAt: string;
  accountIds: string[];
}

export interface StubStaffInvite {
  id: string;
  email: string;
  role: StaffRole;
  createdAt: string;
  expiresAt: string;
  emailSent: boolean;
}

export interface StubPull {
  id: string;
  repositoryId: string;
  accountId: string;
  businessId: string | null;
  number: number;
  title: string;
  authorLogin: string;
  htmlUrl: string;
  headSha: string;
  isDraft: boolean;
  state: string;
  status: PrStatus;
  riskTier: RiskTier | null;
  slaDueAt: string | null;
  updatedAt: string;
}

export interface StubState {
  accounts: StubAccount[];
  businesses: Business[];
  knowledge: KnowledgeEntry[];
  installations: Installation[];
  repos: Repository[];
  pulls: StubPull[];
  analyses: (AnalysisResult & { pullId: string })[];
  findings: (Finding & { pullId: string })[];
  reviews: (Review & { pullId: string })[];
  tasks: Task[];
  audit: (AuditEntry & { accountId: string })[];
  invites: StubInvite[];
  staff: StubStaff[];
  staffInvites: StubStaffInvite[];
}

const profile = {
  website: "",
  customers: "",
  stage: "live" as const,
  framework: "",
  hosting: "",
  database: "",
  authProvider: "",
  paymentsProvider: "",
  aiTools: [] as string[],
  dataHeld: "",
  dataSensitivity: "personal" as const,
  slaHours: 8,
  slaFallback: "release_with_warning" as const,
};

export function seed(ndaVersion: string): StubState {
  return {
    accounts: [
      {
        id: "acc-brandon",
        name: "Brandon's businesses",
        members: [STUB_USER.id, "u-thandi"],
        roles: { "u-thandi": "member" },
        ndaVersions: [ndaVersion],
      },
      { id: "acc-lerato", name: "Lerato Ventures", members: ["u-lerato"], ndaVersions: [ndaVersion] },
      // invites Brandon, so the stub shows the invitee's side too
      { id: "acc-kasi", name: "Kasi Cuts", members: ["u-zanele"], ndaVersions: [ndaVersion] },
    ],
    businesses: [
      {
        ...profile,
        id: "biz-inboxforge",
        accountId: "acc-brandon",
        name: "InboxForge",
        website: "https://inboxforge.app",
        intent: "AI email triage for busy founders: summarises the inbox and suggests replies.",
        customers: "Founders and small teams with overflowing inboxes",
        framework: "Next.js + Python workers",
        hosting: "Vercel + Coolify",
        database: "Supabase Postgres",
        authProvider: "Supabase Auth",
        paymentsProvider: "Paystack",
        aiTools: ["Claude Code", "Cursor"],
        dataHeld: "Email content, names, email addresses, OAuth tokens",
        dataSensitivity: "personal",
        plan: "partner",
        slaHours: 4,
        onboardedAt: daysAgo(20),
        createdAt: daysAgo(20),
      },
      {
        ...profile,
        id: "biz-together",
        accountId: "acc-brandon",
        name: "Together",
        website: "",
        intent: "A shared home app for couples: shopping, chores, plans, wishes and files.",
        customers: "Couples and households",
        framework: "Next.js 16 (MVVM)",
        hosting: "Vercel (fra1)",
        database: "Supabase Postgres",
        authProvider: "Supabase Auth (email OTP)",
        aiTools: ["Claude Code"],
        dataHeld: "Names, plans, shared photos and documents (encrypted)",
        plan: "guard",
        onboardedAt: daysAgo(12),
        createdAt: daysAgo(12),
      },
      {
        ...profile,
        id: "biz-candles",
        accountId: "acc-lerato",
        name: "Ember & Wick",
        website: "https://emberandwick.co.za",
        intent: "Online candle shop with subscriptions.",
        customers: "Shoppers in South Africa",
        framework: "Next.js (built in Lovable)",
        hosting: "Vercel",
        database: "Supabase",
        authProvider: "Supabase Auth",
        paymentsProvider: "PayFast",
        aiTools: ["Lovable"],
        dataHeld: "Names, addresses, order history",
        plan: "guard",
        onboardedAt: daysAgo(3),
        createdAt: daysAgo(3),
      },
    ],
    knowledge: [
      {
        id: "k-1",
        businessId: "biz-inboxforge",
        kind: "architecture",
        title: "How mail flows",
        body: "Inbox workers fetch over IMAP, encrypt each email with the user's data key and queue it in private.mail_jobs. Processors summarise with an LLM and delete the cache entry.",
        updatedAt: daysAgo(5),
      },
      {
        id: "k-2",
        businessId: "biz-inboxforge",
        kind: "decision",
        title: "Never store plaintext email",
        body: "Everything at rest is encrypted per user. Any change that writes email text unencrypted is a hard no.",
        updatedAt: daysAgo(9),
      },
      {
        id: "k-3",
        businessId: "biz-together",
        kind: "architecture",
        title: "Local first",
        body: "Screens open from the device's IndexedDB cache, then sync. Pages load no data.",
        updatedAt: daysAgo(2),
      },
    ],
    installations: [
      { installationId: 501, accountId: "acc-brandon", githubLogin: "Brandon2255p", linkedAt: daysAgo(20) },
      { installationId: 502, accountId: "acc-lerato", githubLogin: "lerato-dev", linkedAt: daysAgo(3) },
    ],
    repos: [
      { id: "r-1", accountId: "acc-brandon", businessId: "biz-inboxforge", fullName: "Brandon2255p/inboxforge", private: true, active: true },
      { id: "r-2", accountId: "acc-brandon", businessId: "biz-inboxforge", fullName: "Brandon2255p/inboxforge-ui", private: true, active: true },
      { id: "r-3", accountId: "acc-brandon", businessId: "biz-together", fullName: "Brandon2255p/together", private: false, active: true },
      { id: "r-4", accountId: "acc-brandon", businessId: null, fullName: "Brandon2255p/vending-os", private: true, active: true },
      { id: "r-5", accountId: "acc-lerato", businessId: "biz-candles", fullName: "lerato-dev/ember-and-wick", private: true, active: true },
    ],
    pulls: [
      {
        id: "pr-1",
        repositoryId: "r-5",
        accountId: "acc-lerato",
        businessId: "biz-candles",
        number: 42,
        title: "Add PayFast checkout and order webhook",
        authorLogin: "lovable-dev[bot]",
        htmlUrl: "https://github.com/lerato-dev/ember-and-wick/pull/42",
        headSha: "9f2c1ab",
        isDraft: false,
        state: "open",
        status: "held",
        riskTier: "t3",
        slaDueAt: hoursFromNow(5),
        updatedAt: daysAgo(0.1),
      },
      {
        id: "pr-2",
        repositoryId: "r-1",
        accountId: "acc-brandon",
        businessId: "biz-inboxforge",
        number: 318,
        title: "Store OAuth refresh token for Outlook",
        authorLogin: "Brandon2255p",
        htmlUrl: "https://github.com/Brandon2255p/inboxforge/pull/318",
        headSha: "c41d9e0",
        isDraft: false,
        state: "open",
        status: "blocked",
        riskTier: "t4",
        slaDueAt: null,
        updatedAt: daysAgo(0.3),
      },
      {
        id: "pr-3",
        repositoryId: "r-3",
        accountId: "acc-brandon",
        businessId: "biz-together",
        number: 77,
        title: "Chore reminders at the Together's local time",
        authorLogin: "Brandon2255p",
        htmlUrl: "https://github.com/Brandon2255p/together/pull/77",
        headSha: "a7e3f10",
        isDraft: false,
        state: "merged",
        status: "passed",
        riskTier: "t2",
        slaDueAt: null,
        updatedAt: daysAgo(1),
      },
    ],
    analyses: [
      {
        pullId: "pr-1",
        id: "an-1",
        headSha: "9f2c1ab",
        riskTier: "t3",
        reasons: [
          { source: "path", tier: "t3", reason: "payments", path: "app/api/payfast/notify/route.ts" },
          { source: "path", tier: "t3", reason: "database migration (Supabase)", path: "supabase/migrations/20261201_orders.sql" },
        ],
        tools: {
          rules: { ok: true, findings: 1, seconds: 0.01 },
          gitleaks: { ok: true, findings: 0, seconds: 1.4 },
          "osv-scanner": { ok: true, findings: 0, seconds: 2.1 },
          opengrep: { ok: true, findings: 1, seconds: 3.8 },
          tests: { ok: true, findings: 1, seconds: 0 },
          ai: { ok: true, findings: 2, seconds: 0 },
        },
        tests: { framework: null, test_files: 0, risky_changes_without_tests: ["app/api/payfast/notify/route.ts"] },
        filesChanged: 7,
        linesChanged: 214,
        effortMinutes: 35,
        aiDraft:
          "### Summary\nThis adds PayFast checkout and the ITN (payment notification) webhook. The flow works, but the webhook trusts whatever it receives.\n\n### Must fix before merging\n1. **The notification isn't verified.** PayFast notifications must be checked against the signature *and* confirmed with PayFast's validate endpoint, or anyone can mark an order as paid.\n2. **Orders table is readable by every signed-in user.** The new policy uses `using (true)`.\n\n### Worth doing\n- Add a test that a forged notification is rejected.",
        createdAt: daysAgo(0.1),
      },
    ],
    findings: [
      {
        pullId: "pr-1",
        id: "f-1",
        tool: "ai",
        severity: "high",
        tier: "t3",
        path: "app/api/payfast/notify/route.ts",
        line: 14,
        title: "Payment notification isn't verified",
        detail: "The handler marks the order paid without checking PayFast's signature or calling the validate endpoint.",
        fixPrompt:
          "In app/api/payfast/notify/route.ts, verify the PayFast ITN before trusting it: check the signature with our passphrase, confirm the source IP is PayFast's, and POST the data back to PayFast's validate endpoint. Only mark the order paid when all three pass.",
        dismissed: false,
      },
      {
        pullId: "pr-1",
        id: "f-2",
        tool: "rules",
        severity: "high",
        tier: "t3",
        path: "supabase/migrations/20261201_orders.sql",
        line: 22,
        title: "A row-level security policy allows everyone",
        detail: "using (true) lets every user see every row this policy covers.",
        fixPrompt: "Narrow this policy so users only see their own rows, for example using (user_id = auth.uid()).",
        dismissed: false,
      },
      {
        pullId: "pr-1",
        id: "f-3",
        tool: "tests",
        severity: "medium",
        tier: "t0",
        path: "",
        line: null,
        title: "No automated tests in this repository",
        detail: "Nothing checks that a change didn't break login, payments or data access.",
        fixPrompt: "Set up Vitest and write tests for checkout and the payment notification.",
        dismissed: false,
      },
    ],
    reviews: [
      {
        pullId: "pr-3",
        id: "rv-1",
        decision: "approve_with_notes",
        body: "Fine to ship. Consider caching the time zone lookup.",
        reviewer: "Brandon Piner",
        headSha: "a7e3f10",
        createdAt: daysAgo(1),
        publishedAt: daysAgo(1),
      },
    ],
    tasks: [
      {
        id: "t-1",
        kind: "review",
        status: "todo",
        priority: 1,
        title: "Review lerato-dev/ember-and-wick#42",
        notes: "PayFast ITN not verified; open RLS policy on orders.",
        dueAt: hoursFromNow(5),
        effortMinutes: 35,
        pullRequestId: "pr-1",
        businessId: "biz-candles",
        businessName: "Ember & Wick",
        accountId: "acc-lerato",
        accountName: "Lerato Ventures",
        riskTier: "t3",
        assigneeId: "u-nomsa",
        assigneeName: "Nomsa Ndlovu",
        createdAt: daysAgo(0.1),
      },
      {
        id: "t-2",
        kind: "critical",
        status: "in_progress",
        priority: 0,
        title: "Critical: Brandon2255p/inboxforge#318 Secret in code",
        notes: "",
        dueAt: hoursFromNow(1),
        effortMinutes: 15,
        pullRequestId: "pr-2",
        businessId: "biz-inboxforge",
        businessName: "InboxForge",
        accountId: "acc-brandon",
        accountName: "Brandon's businesses",
        riskTier: "t4",
        assigneeId: "u-brandon",
        assigneeName: "Brandon Piner",
        createdAt: daysAgo(0.3),
      },
      {
        id: "t-3",
        kind: "onboarding",
        status: "todo",
        priority: 3,
        title: "Onboarding call with Lerato",
        notes: "Walk through the soft gate: their repo is private on GitHub Free.",
        dueAt: hoursFromNow(48),
        effortMinutes: null,
        pullRequestId: null,
        businessId: "biz-candles",
        businessName: "Ember & Wick",
        accountId: "acc-lerato",
        accountName: "Lerato Ventures",
        riskTier: null,
        assigneeId: null,
        assigneeName: null,
        createdAt: daysAgo(1),
      },
      {
        id: "t-4",
        kind: "post_merge_review",
        status: "done",
        priority: 2,
        title: "Post-merge review Brandon2255p/together#77",
        notes: "",
        dueAt: null,
        effortMinutes: 10,
        pullRequestId: "pr-3",
        businessId: "biz-together",
        businessName: "Together",
        accountId: "acc-brandon",
        accountName: "Brandon's businesses",
        riskTier: "t2",
        assigneeId: "u-brandon",
        assigneeName: "Brandon Piner",
        createdAt: daysAgo(1),
      },
    ],
    audit: [
      { accountId: "acc-brandon", id: 1, action: "installation.linked", detail: { github_login: "Brandon2255p" }, createdAt: daysAgo(20) },
      { accountId: "acc-brandon", id: 2, action: "analysis.completed", detail: { number: 318, tier: "t4" }, createdAt: daysAgo(0.3) },
    ],
    invites: [
      {
        id: "inv-sipho",
        accountId: "acc-brandon",
        email: "sipho@together.app",
        role: "member",
        invitedBy: STUB_USER.id,
        createdAt: daysAgo(1),
        expiresAt: hoursFromNow(6 * 24),
        emailSent: true,
      },
      {
        id: "inv-kasi",
        accountId: "acc-kasi",
        email: STUB_USER.email,
        role: "member",
        invitedBy: "u-zanele",
        createdAt: daysAgo(0.2),
        expiresAt: hoursFromNow(7 * 24 - 5),
        emailSent: true,
      },
    ],
    staff: [
      { profileId: "u-brandon", role: "lead", addedAt: "2026-11-20T09:00:00.000Z", accountIds: ["acc-brandon"] },
      { profileId: "u-nomsa", role: "reviewer", addedAt: "2026-12-01T09:00:00.000Z", accountIds: ["acc-lerato"] },
    ],
    staffInvites: [
      {
        id: "sinv-1",
        email: "pieter@devreview.co.za",
        role: "reviewer",
        createdAt: daysAgo(0.5),
        expiresAt: hoursFromNow(13 * 24),
        emailSent: true,
      },
    ],
  };
}
