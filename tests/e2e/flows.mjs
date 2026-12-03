// Browser walk-through of the main flows on the stub backend (USE_STUB_DATABASE=true), against a running server:
//   pnpm build && pnpm start &   then   pnpm test:e2e
// The stub keeps data for the life of the server, so run it against a fresh start.
import { chromium } from "playwright";

const base = process.env.E2E_BASE_URL ?? "http://localhost:3000";
let failures = 0;
await (async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const ok = (label, cond) => {
    console.log(cond ? '✓' : '✗', label);
    if (!cond) failures++;
  };
  p.on('dialog', d => d.accept());
  // sign in: bad code then good code
  await p.goto(base + '/sign-in?next=/app/connect');
  await p.fill('#email', 'founder@example.com'); await p.click('button[type=submit]');
  await p.waitForSelector('#code');
  await p.fill('#code', '000000'); await p.click('button[type=submit]');
  await p.waitForSelector("text=That code didn't work"); ok('wrong code shows an error', true);
  await p.fill('#code', '123456'); await p.click('button[type=submit]');
  await p.waitForURL('**/app/connect'); ok('sign-in returns to ?next', p.url().endsWith('/app/connect'));
  // wizard
  await p.goto(base + '/app/businesses/new?account=acc-brandon');
  await p.fill('#name', 'Vending OS'); await p.click('button[type=submit]');
  await p.fill('#intent', 'Software for my smart vending machine.'); await p.click('button[type=submit]');
  await p.fill('#framework', 'Python'); await p.click('button:has-text("Claude Code")'); await p.click('button[type=submit]');
  await p.fill('#sla', '6'); await p.click('button[type=submit]:has-text("Finish")');
  await p.waitForURL(/\/app\/businesses\/biz-.*welcome=1/);
  ok('wizard creates the business', (await p.textContent('h1')).includes('Vending OS'));
  ok('welcome notice shown', (await p.textContent('body')).includes('is set up'));
  ok('profile saved (AI tools, window)', (await p.textContent('body')).includes('Claude Code') && (await p.textContent('body')).includes('6 hours'));
  // knowledge
  await p.click('button:has-text("Add a note")');
  await p.fill('#k-title', 'Never trust machine IDs'); await p.fill('#k-body', 'Machines authenticate with mTLS.');
  await p.click('button:has-text("Save note")');
  await p.waitForSelector('text=Never trust machine IDs'); ok('knowledge note added', true);
  // assign repo
  await p.selectOption('#repo-add', { label: 'Brandon2255p/vending-os' }); await p.click('form:has(#repo-add) button[type=submit]');
  await p.waitForSelector('li:has-text("Brandon2255p/vending-os")'); ok('repo grouped into business', true);
  // edit section
  await p.click('section[aria-labelledby="g-intent"] button:has-text("Edit")');
  await p.fill('#customers', 'Office workers'); await p.click('section[aria-labelledby="g-intent"] button:has-text("Save")');
  await p.waitForSelector('text=Office workers'); ok('inline edit saves', true);
  // home shows it
  await p.goto(base + '/app'); ok('home lists the new business', (await p.textContent('body')).includes('Vending OS'));
  // staff decision
  await p.goto(base + '/admin/reviews/pr-1');
  // the code: the risky diff with its finding, a line comment, and any other file for context
  await p.waitForSelector('text=Payment notification isn\'t verified');
  ok('code view shows the risky diff', (await p.textContent('body')).includes('await db.from("orders").update'));
  await p.getByRole('button', { name: '14', exact: true }).first().click();
  await p.getByLabel('Comment on line 14').fill('Verify the ITN before marking the order paid.');
  await p.click('button:has-text("Add comment")');
  ok('line comment added', await p.isVisible('text=Verify the ITN before marking the order paid.'));
  ok('the decision button counts it', await p.isVisible('button:has-text("with 1 line comment")'));
  await p.click('button:has-text("Remove")');
  ok('line comment removed', !(await p.isVisible('text=Verify the ITN before marking the order paid.')));
  await p.click('[role=tab]:has-text("Browse the repository")');
  await p.click('button:has-text("admin.ts")');
  await p.waitForSelector('text=SUPABASE_SECRET_KEY');
  ok('any repository file opens', true);
  await p.click('[role=tab]:has-text("Changes")');
  await p.click('button:has-text("Start from the AI draft")');
  ok('AI draft fills the message', (await p.inputValue('#body')).includes('PayFast'));
  await p.check('input[name=decision] >> nth=2'); await p.fill('#body', '');
  await p.click('button[type=submit]:has-text("Request changes")');
  await p.waitForSelector('text=Say what needs to change'); ok('request changes needs a message', true);
  await p.fill('#body', 'Verify the PayFast ITN before marking orders paid.');
  await p.click('button[type=submit]:has-text("Request changes")');
  await p.waitForURL('**/admin'); ok('decision returns to the board', true);
  ok('review task cleared from To do', !(await p.textContent('section[aria-labelledby="col-todo"]')).includes('ember-and-wick#42'));
  await p.goto(base + '/app/pulls/pr-1'); ok('customer sees the decision', (await p.textContent('body')).includes('Changes requested'));
  // board add task
  await p.goto(base + '/admin'); await p.click('button:has-text("Add a task")'); await p.fill('#t-title', 'Send InboxForge monthly report');
  await p.click('form button[type=submit]'); await p.waitForSelector('text=Send InboxForge monthly report'); ok('task added to board', true);
  // team: see who's in, invite someone, withdraw it; accept an invite to another account
  await p.goto(base + '/app/team');
  ok('team lists members', (await p.textContent('body')).includes('Thandi Mokoena'));
  await p.fill('#invite-acc-brandon', 'Nomsa@Example.com');
  await p.click('button:has-text("Send invite")');
  await p.waitForSelector('text=nomsa@example.com'); ok('invite listed in lower case', true);
  await p.locator('li', { hasText: 'nomsa@example.com' }).getByRole('button', { name: 'Withdraw' }).click();
  await p.waitForSelector('text=nomsa@example.com', { state: 'detached' }); ok('invite withdrawn', true);
  await p.goto(base + '/app');
  await p.waitForSelector('text=Zanele Khumalo invited you to Kasi Cuts'); ok('home shows the invite', true);
  await p.click('a:has-text("See the invite")');
  await p.click('button:has-text("Join Kasi Cuts")');
  await p.waitForURL('**/app'); await p.goto(base + '/app/team');
  ok('joined the account', (await p.textContent('body')).includes('Kasi Cuts') && (await p.textContent('body')).includes('Zanele Khumalo'));
  // staff: add a reviewer, assign a customer, open their board, hand out an unassigned task
  await p.goto(base + '/admin/staff');
  ok('staff page lists the reviewer', (await p.textContent('body')).includes('Nomsa Ndlovu'));
  await p.fill('#staff-email', 'Thandi@InboxForge.co.za'); await p.click('button:has-text("Add to staff")');
  await p.waitForSelector('text=is on the staff now'); ok('an existing sign-in is added at once', true);
  await p.getByLabel('Assign a customer to Thandi Mokoena').selectOption({ label: 'Kasi Cuts' });
  await p.getByLabel('Take Thandi Mokoena off Kasi Cuts').waitFor(); ok('customer assigned', true);
  await p.locator('section', { hasText: 'Nomsa Ndlovu' }).getByRole('link', { name: 'View board' }).click();
  await p.waitForSelector("h1:has-text(\"Nomsa Ndlovu's board\")"); ok("a lead opens a reviewer's board", true);
  await p.goto(base + '/admin?who=unassigned');
  await p.waitForSelector('text=Onboarding call with Lerato');
  await p.locator('article', { hasText: 'Onboarding call with Lerato' }).getByLabel('Who').selectOption({ label: 'Nomsa Ndlovu' });
  await p.waitForSelector('text=Onboarding call with Lerato', { state: 'detached' }); ok('unassigned task handed out', true);
  await p.goto(base + '/admin/customers');
  ok('customers show their reviewers', (await p.textContent('body')).includes('Reviewers: Nomsa Ndlovu'));
  await b.close();
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error('FAIL', e.message);
  process.exit(1);
});
