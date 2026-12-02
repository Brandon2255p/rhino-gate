// Database tests: loads supabase/schemas, in the order config.toml's schema_paths gives, on PGlite (real Postgres, in
// WASM) behind a minimal Supabase auth shim, then checks row-level security and the functions acting as different
// people. Same approach as Together. No Docker needed.
//   pnpm test:db
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

const supabaseDir = join(import.meta.dirname, "..");
const config = readFileSync(join(supabaseDir, "config.toml"), "utf8");
const patterns = [...config.match(/schema_paths = \[([^\]]*)\]/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const files = patterns.flatMap((p) => globSync(p, { cwd: supabaseDir }).sort());
const migration = files.map((f) => `-- ${f}\n${readFileSync(join(supabaseDir, f), "utf8")}`).join("\n");
const db = new PGlite({ extensions: { pgcrypto } });

await db.exec(readFileSync(join(import.meta.dirname, "supabase_shim.sql"), "utf8"));
await db.exec(migration);
console.log(`✓ ${files.length} schema files applied`);

const U = {
  brandon: "00000000-0000-0000-0000-00000000000b",
  cara: "00000000-0000-0000-0000-00000000000c",
  eve: "00000000-0000-0000-0000-00000000000e",
};
for (const [name, id] of Object.entries(U)) {
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [
    id,
    `${name}@example.com`,
    { full_name: name },
  ]);
}

let failures = 0;
async function as(user, sql, params = []) {
  const role = user === "service" ? "service_role" : "authenticated";
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${U[user] ?? ""}', false); set role ${role};`);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("reset role");
  }
}
function check(label, cond, extra = "") {
  console.log(`${cond ? "✓" : "✗"} ${label}${extra ? ` (${extra})` : ""}`);
  if (!cond) failures++;
}
async function fails(label, user, sql, params, pattern) {
  try {
    await as(user, sql, params);
    check(label, false, "expected an error");
  } catch (e) {
    check(label, pattern.test(e.message), e.message);
  }
}
const one = async (user, sql, params) => (await as(user, sql, params)).rows[0];
const rows = async (user, sql, params) => (await as(user, sql, params)).rows;
const admin = (sql, params = []) => db.query(sql, params);

// profiles and staff
check("profiles made from auth.users", (await admin("select count(*)::int n from public.profiles")).rows[0].n === 3);
check("profile takes the sign-up name", (await one("cara", "select full_name from public.profiles where id = auth.uid()")).full_name === "cara");
await admin("insert into public.admins (profile_id) values ($1)", [U.brandon]);
check("Brandon is staff", (await one("brandon", "select public.is_admin() a")).a === true);
check("Cara is not staff", (await one("cara", "select public.is_admin() a")).a === false);
check("Cara can't read the admins table", (await rows("cara", "select * from public.admins")).length === 0);

// accounts
const accC = (await one("cara", "select public.v1_create_account('Cara Ventures') id")).id;
const accE = (await one("eve", "select public.v1_create_account('Eve Co') id")).id;
check("Cara owns her account", (await one("cara", "select role from public.account_members where account_id = $1", [accC])).role === "owner");
check("Eve can't see Cara's account", (await rows("eve", "select * from public.accounts where id = $1", [accC])).length === 0);
check("staff see every account", (await rows("brandon", "select * from public.accounts")).length === 2);
await fails("an account needs a name", "cara", "select public.v1_create_account('  ')", [], /name/);

// businesses
const bizC = (await one("cara", `insert into public.businesses (account_id, name, intent) values ($1, 'InboxForge', 'Email triage for founders') returning id`, [accC])).id;
const bizC2 = (await one("cara", `insert into public.businesses (account_id, name) values ($1, 'Together') returning id`, [accC])).id;
const bizE = (await one("eve", `insert into public.businesses (account_id, name) values ($1, 'Eve App') returning id`, [accE])).id;
check("Cara sees her two businesses", (await rows("cara", "select * from public.businesses")).length === 2);
check("Eve sees only hers", (await rows("eve", "select * from public.businesses")).length === 1);
await fails("Eve can't add a business to Cara's account", "eve", "insert into public.businesses (account_id, name) values ($1, 'x')", [accC], /row-level security/);
await fails("customers can't set their own plan", "cara", "update public.businesses set plan = 'partner' where id = $1", [bizC], /permission denied/);
await as("cara", "update public.businesses set intent = 'Inbox triage', sla_fallback = 'keep_holding' where id = $1", [bizC]);
check("customers edit intent and SLA fallback", (await admin("select intent, sla_fallback from public.businesses where id = $1", [bizC])).rows[0].sla_fallback === "keep_holding");
await as("eve", "update public.businesses set name = 'hacked' where id = $1", [bizC]);
check("Eve can't rename Cara's business", (await admin("select name from public.businesses where id = $1", [bizC])).rows[0].name === "InboxForge");
await fails("customers can't call admin functions", "cara", "select public.v1_admin_set_plan($1, 'partner')", [bizC], /staff/);
await as("brandon", "select public.v1_admin_set_plan($1, 'guard')", [bizC]);
check("staff set the plan", (await admin("select plan from public.businesses where id = $1", [bizC])).rows[0].plan === "guard");

// knowledge base
await as("cara", "insert into public.business_knowledge (business_id, account_id, kind, title, body) values ($1, $2, 'architecture', 'Stack', 'Next.js on Vercel')", [bizC, accC]);
check("Cara reads her notes", (await rows("cara", "select * from public.business_knowledge")).length === 1);
check("Eve can't", (await rows("eve", "select * from public.business_knowledge")).length === 0);
await fails("a note can't point at another account's business", "eve", "insert into public.business_knowledge (business_id, account_id, title) values ($1, $2, 'x')", [bizC, accE], /foreign key/);
check("staff read notes too", (await rows("brandon", "select * from public.business_knowledge")).length === 1);

// webhooks: only the server (secret key) records deliveries
await fails("customers can't record webhooks", "cara", "select public.v1_record_github_delivery('d1', 'ping', '{}')", [], /permission denied/);
check("the server records a delivery", (await one("service", "select public.v1_record_github_delivery('d1', 'installation', '{\"a\":1}') ok")).ok === true);
check("a repeat delivery is ignored", (await one("service", "select public.v1_record_github_delivery('d1', 'installation', '{}') ok")).ok === false);
await fails("customers can't see the private schema", "cara", "select * from private.jobs", [], /permission denied/);

// the worker's queue
const claimed = (await admin("select * from private.claim_jobs(10, 60)")).rows;
check("worker claims the webhook job", claimed.length === 1 && claimed[0].kind === "webhook" && claimed[0].payload.body.a === 1);
check("a claimed job isn't claimed twice", (await admin("select * from private.claim_jobs(10, 60)")).rows.length === 0);
await admin("select private.job_retry($1, 0, 'boom')", [claimed[0].id]);
check("a retried job comes back", (await admin("select * from private.claim_jobs(10, 60)")).rows.length === 1);
await admin("select private.job_done($1)", [claimed[0].id]);
check("a done job is gone", (await admin("select * from private.claim_jobs(10, 0)")).rows.length === 0);

// alert emails: private, queued once per key, claimed once
await fails("customers can't read queued emails", "cara", "select * from private.email_outbox", [], /permission denied/);
const queueEmail = (key) =>
  admin(
    `insert into private.email_outbox (dedupe_key, kind, to_addresses, subject, html, body_text)
     values ($1, 'staff_held', array['brandon@rhino-gate.com'], 's', 'h', 't') on conflict (dedupe_key) do nothing returning id`,
    [key],
  );
check("an email is queued", (await queueEmail("held:1")).rows.length === 1);
check("the same alert isn't queued twice", (await queueEmail("held:1")).rows.length === 0);
check("an email is claimed", (await admin("select * from private.claim_emails(10)")).rows.length === 1);
check("a claimed email isn't claimed twice", (await admin("select * from private.claim_emails(10)")).rows.length === 0);
try {
  await admin(
    "insert into private.email_outbox (dedupe_key, kind, to_addresses, subject, html, body_text) values ('x', 'k', '{}', 's', 'h', 't')",
  );
  check("an email needs a recipient", false, "expected an error");
} catch (e) {
  check("an email needs a recipient", /check constraint/.test(e.message), e.message);
}

// installations: the worker records it, the customer links it
await admin(`insert into public.github_installations (installation_id, github_login) values (101, 'cara-gh')`);
await admin(`insert into public.github_installations (installation_id, github_login, created_at) values (102, 'old', now() - interval '3 days')`);
await admin(`insert into public.repositories (github_repo_id, installation_id, full_name) values (1001, 101, 'cara/inboxforge'), (1002, 101, 'cara/inboxforge-ui'), (1003, 101, 'cara/together')`);
check("nobody sees an unlinked installation's repos", (await rows("cara", "select * from public.repositories")).length === 0);
await fails("no linking before the NDA", "cara", "select public.v1_link_installation($1, 101, 'v1')", [accC], /NDA/);
await fails("only your own accounts' NDA", "eve", "select public.v1_accept_nda($1, 'v1', 'Eve')", [accC], /Not your account/);
await as("cara", "select public.v1_accept_nda($1, 'v1', 'Cara Smith')", [accC]);
await as("eve", "select public.v1_accept_nda($1, 'v1', 'Eve Jones')", [accE]);
check("the NDA is recorded", (await rows("cara", "select * from public.nda_acceptances")).length === 1);
check("linking returns the repo count", (await one("cara", "select public.v1_link_installation($1, 101, 'v1') n", [accC])).n === 3);
check("Cara sees her three repos", (await rows("cara", "select * from public.repositories")).length === 3);
await fails("Eve can't take Cara's installation", "eve", "select public.v1_link_installation($1, 101, 'v1')", [accE], /another account/);
await fails("an old unlinked installation can't be claimed", "eve", "select public.v1_link_installation($1, 102, 'v1')", [accE], /too old/);
await fails("an unknown installation waits for its webhook", "eve", "select public.v1_link_installation($1, 999, 'v1')", [accE], /not seen yet/);

// grouping repositories into businesses
await as("cara", "update public.repositories set business_id = $1 where full_name like 'cara/inboxforge%'", [bizC]);
await as("cara", "update public.repositories set business_id = $1 where full_name = 'cara/together'", [bizC2]);
check("repos grouped by business", (await rows("cara", "select * from public.repositories where business_id = $1", [bizC])).length === 2);
await fails("a repo can't go into another account's business", "cara", "update public.repositories set business_id = $1 where full_name = 'cara/together'", [bizE], /foreign key/);
await fails("customers can't change a repo's account", "cara", "update public.repositories set account_id = $1", [accE], /permission denied/);

// pull requests, tasks, decisions
const repoId = (await admin("select id from public.repositories where full_name = 'cara/inboxforge'")).rows[0].id;
const prId = (await admin(`insert into public.pull_requests (repository_id, account_id, business_id, number, title, head_sha, status, risk_tier, held_at)
  values ($1, $2, $3, 7, 'Add Stripe checkout', 'abc123', 'held', 't3', now()) returning id`, [repoId, accC, bizC])).rows[0].id;
await admin(`insert into public.tasks (kind, priority, title, account_id, business_id, pull_request_id) values ('review', 1, 'Review #7', $1, $2, $3)`, [accC, bizC, prId]);
check("Cara sees her pull request", (await rows("cara", "select * from public.pull_requests")).length === 1);
check("Eve doesn't", (await rows("eve", "select * from public.pull_requests")).length === 0);
check("customers never see tasks", (await rows("cara", "select * from public.tasks")).length === 0);
check("staff see the task board", (await rows("brandon", "select * from public.tasks")).length === 1);
await fails("customers can't approve their own PR", "cara", "select public.v1_admin_decide($1, 'approve', 'lgtm')", [prId], /staff/);
const reviewId = (await one("brandon", "select public.v1_admin_decide($1, 'approve', 'Signature check restored. Good to go.', 12) id", [prId])).id;
check("decision recorded", !!reviewId);
check("PR approved", (await admin("select status from public.pull_requests where id = $1", [prId])).rows[0].status === "approved");
check("review task closed", (await admin("select status from public.tasks where pull_request_id = $1", [prId])).rows[0].status === "done");
const publish = (await admin("select * from private.claim_jobs(10, 60)")).rows;
check("publish job queued", publish.length === 1 && publish[0].kind === "publish_decision" && publish[0].payload.review_id === reviewId);
check("Cara can read the decision", (await rows("cara", "select * from public.reviews")).length === 1);
check("audit log shows it to Cara", (await rows("cara", "select action from public.audit_log where action = 'review.decided'")).length === 1);
check("Eve's audit log has none of it", (await rows("eve", "select * from public.audit_log where account_id = $1", [accC])).length === 0);

// the code view: staff only, every read audited, files only from the snapshot's commit
await admin(
  `insert into private.review_snapshots (pull_request_id, head_sha, files, tree)
   values ($1, 'abc123', '[{"path": "app/pay.ts", "patch": "@@ -0,0 +1 @@\\n+pay()"}]', array['app/pay.ts', 'lib/db.ts'])`,
  [prId],
);
await fails("customers can't read the snapshot tables", "cara", "select * from private.review_snapshots", [], /permission denied/);
await fails("customers can't read code through the staff function", "cara", "select public.v1_admin_review_snapshot($1)", [prId], /staff/);
const snap = (await one("brandon", "select public.v1_admin_review_snapshot($1) s", [prId])).s;
check("staff read the snapshot", snap.head_sha === "abc123" && snap.files[0].path === "app/pay.ts" && snap.tree.length === 2);
check("the read is in Cara's audit log", (await rows("cara", "select 1 from public.audit_log where action = 'code.viewed'")).length === 1);
const req = (await one("brandon", "select public.v1_admin_request_file($1, 'lib/db.ts') f", [prId])).f;
check("a file request is queued for the worker", req.status === "pending");
check("the worker can claim it", (await admin("select * from private.claim_file_requests(5)")).rows.length === 1);
await fails("only files in the repository", "brandon", "select public.v1_admin_request_file($1, 'secrets.txt')", [prId], /isn't in the repository/);
await fails("no path tricks", "brandon", "select public.v1_admin_request_file($1, '../x')", [prId], /Not a file path/);
await fails("customers can't open files either", "cara", "select public.v1_admin_request_file($1, 'lib/db.ts')", [prId], /staff/);
await fails(
  "line comments need a path, a line and text",
  "brandon",
  `select public.v2_admin_decide($1, 'approve', '', null, '[{"path": "app/pay.ts", "body": "no line"}]')`,
  [prId],
  /needs a path, a line number/,
);

// task board moves
const taskId = (await one("brandon", "select public.v1_admin_add_task('Onboarding call with Cara', 'onboarding', $1) id", [bizC])).id;
await as("brandon", "select public.v1_admin_set_task_status($1, 'in_progress')", [taskId]);
check("task in progress, start time set", (await admin("select status, started_at from public.tasks where id = $1", [taskId])).rows[0].started_at !== null);
await fails("customers can't move tasks", "cara", "select public.v1_admin_set_task_status($1, 'done')", [taskId], /staff/);

// findings can only be dismissed by staff
const analysisId = (await admin(`insert into public.analyses (pull_request_id, account_id, head_sha, risk_tier) values ($1, $2, 'abc123', 't3') returning id`, [prId, accC])).rows[0].id;
const findingId = (await admin(`insert into public.findings (analysis_id, pull_request_id, account_id, tool, severity, tier, title) values ($1, $2, $3, 'rules', 'high', 't3', 'x') returning id`, [analysisId, prId, accC])).rows[0].id;
await as("cara", "update public.findings set dismissed_at = now() where id = $1", [findingId]);
check("customers can't dismiss findings", (await admin("select dismissed_at from public.findings where id = $1", [findingId])).rows[0].dismissed_at === null);
await as("brandon", "update public.findings set dismissed_at = now() where id = $1", [findingId]);
check("staff can", (await admin("select dismissed_at from public.findings where id = $1", [findingId])).rows[0].dismissed_at !== null);

console.log(failures ? `\n✗ ${failures} failed` : "\n✓ all database checks passed");
process.exit(failures ? 1 : 0);
