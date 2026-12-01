import type { Plan, PrStatus, RiskTier, Severity, TaskKind } from "@/lib/models";

export const TIERS: Record<RiskTier, { label: string; tone: Tone; blurb: string }> = {
  t0: { label: "Trivial", tone: "neutral", blurb: "Docs, styling, tests" },
  t1: { label: "Low", tone: "good", blurb: "Ordinary app code" },
  t2: { label: "Medium", tone: "warn", blurb: "Endpoints, queries, dependencies, config" },
  t3: { label: "High", tone: "bad", blurb: "Auth, payments, personal data, infra, CI" },
  t4: { label: "Critical", tone: "critical", blurb: "Leaked secret, removed check, data exposed" },
};

export type Tone = "neutral" | "good" | "warn" | "bad" | "critical" | "info";

export const STATUS: Record<PrStatus, { label: string; tone: Tone }> = {
  queued: { label: "Queued", tone: "neutral" },
  analysing: { label: "Analysing", tone: "info" },
  passed: { label: "Passed", tone: "good" },
  held: { label: "Held for review", tone: "warn" },
  blocked: { label: "Blocked", tone: "critical" },
  approved: { label: "Approved", tone: "good" },
  changes_requested: { label: "Changes requested", tone: "bad" },
  overridden: { label: "Overridden", tone: "warn" },
  released: { label: "Released after window", tone: "warn" },
  closed: { label: "Closed", tone: "neutral" },
};

export const SEVERITY_TONE: Record<Severity, Tone> = {
  info: "neutral",
  low: "good",
  medium: "warn",
  high: "bad",
  critical: "critical",
};

export const PLANS: Record<Plan, { label: string; blurb: string }> = {
  scan: { label: "Scan", blurb: "Advisory: every PR is scanned and commented on, nothing is held" },
  guard: { label: "Guard", blurb: "High-risk changes are held for senior review before merging" },
  partner: { label: "Partner", blurb: "Guard, plus a shorter review window and a monthly architecture call" },
};

export const TASK_KINDS: Record<TaskKind, string> = {
  review: "Review",
  post_merge_review: "Post-merge",
  critical: "Critical",
  onboarding: "Onboarding",
  follow_up: "Follow-up",
};

const TZ = "Africa/Johannesburg";

export function dateTime(iso: string | null): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-ZA", { dateStyle: "medium", timeStyle: "short", timeZone: TZ }).format(new Date(iso));
}

/** "in 3 h", "2 d ago": short, for boards and lists */
export function relative(iso: string | null, now = Date.now()): string {
  if (!iso) return "";
  const diff = Date.parse(iso) - now;
  const abs = Math.abs(diff);
  const unit = abs < 3600_000 ? [Math.max(1, Math.round(abs / 60_000)), "min"] : abs < 864e5 ? [Math.round(abs / 3600_000), "h"] : [Math.round(abs / 864e5), "d"];
  return diff >= 0 ? `in ${unit[0]} ${unit[1]}` : `${unit[0]} ${unit[1]} ago`;
}

export function isOverdue(iso: string | null, now = Date.now()): boolean {
  return !!iso && Date.parse(iso) < now;
}
