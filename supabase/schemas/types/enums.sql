-- Enums shared by the tables. Adding a value is a migration; removing one is not supported by Postgres, so think twice.

-- A person's place in a customer account
create type public.account_role as enum ('owner', 'member');

-- Rhino Gate staff: a lead sees every customer and manages staff; a reviewer sees only the customers assigned to them
create type public.staff_role as enum ('lead', 'reviewer');

-- What a business pays for (docs/plan.md: Scan is advisory only; Guard and Partner can hold a merge)
create type public.plan_tier as enum ('scan', 'guard', 'partner');

-- Risk of a pull request: the tier of its riskiest change. t0 trivial, t1 low, t2 medium, t3 high, t4 critical.
create type public.risk_tier as enum ('t0', 't1', 't2', 't3', 't4');

-- Where a pull request is in the review flow
create type public.pr_status as enum (
  'queued',             -- seen, waiting for the worker
  'analysing',          -- the worker is on it
  'passed',             -- t0-t2 (or Scan plan): check passed, notes posted
  'held',               -- t3 on Guard/Partner: waiting for a human
  'blocked',            -- t4: check failed, alert sent
  'approved',           -- a reviewer approved it
  'changes_requested',  -- a reviewer asked for changes
  'overridden',         -- a repo admin used the override label
  'released',           -- the SLA ran out and the business chose release_with_warning
  'closed'              -- closed or merged before a decision
);

create type public.finding_severity as enum ('info', 'low', 'medium', 'high', 'critical');

create type public.review_decision as enum ('approve', 'request_changes', 'approve_with_notes');

create type public.task_kind as enum ('review', 'post_merge_review', 'critical', 'onboarding', 'follow_up');

create type public.task_status as enum ('todo', 'in_progress', 'done');

-- What happens when a held pull request passes its SLA
create type public.sla_fallback as enum ('keep_holding', 'release_with_warning');

create type public.knowledge_kind as enum ('note', 'architecture', 'decision', 'link', 'contact');

-- The most sensitive data a business holds; it raises the stakes of every review
create type public.data_sensitivity as enum ('none', 'personal', 'financial', 'health');
