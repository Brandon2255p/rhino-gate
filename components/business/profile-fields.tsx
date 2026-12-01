import { Field, Input, Select, TextArea } from "@/components/ui";
import { cn } from "@/components/ui/cn";
import type { BusinessProfile } from "@/lib/models";

// The business profile, in the groups the "add a business" workflow walks through. Each group is also used on its
// own when editing a business. Pure UI: values in, onChange out.

export type ProfileChange = <K extends keyof BusinessProfile>(key: K, value: BusinessProfile[K]) => void;

export const AI_TOOLS = ["Lovable", "Bolt", "Cursor", "Claude Code", "GitHub Copilot", "Replit", "v0", "Windsurf", "ChatGPT"];

export const STEPS = [
  { id: "basics", title: "The basics", blurb: "What is it called and where is it?" },
  { id: "intent", title: "What it's for", blurb: "The single most useful thing a reviewer can know." },
  { id: "stack", title: "How it's built", blurb: "So reviews check the right things for your stack." },
  { id: "reviews", title: "How reviews run", blurb: "What happens when a risky change is waiting." },
] as const;
export type StepId = (typeof STEPS)[number]["id"];

export function BasicsFields({ p, on }: { p: BusinessProfile; on: ProfileChange }) {
  return (
    <div className="grid gap-5">
      <Field label="Business name" htmlFor="name">
        <Input id="name" required value={p.name} onChange={(e) => on("name", e.target.value)} placeholder="e.g. Ember & Wick" />
      </Field>
      <Field label="Website" htmlFor="website" hint="Optional. Where customers find it.">
        <Input id="website" type="url" value={p.website} onChange={(e) => on("website", e.target.value)} placeholder="https://" />
      </Field>
      <Field label="Stage" htmlFor="stage">
        <Select id="stage" value={p.stage} onChange={(e) => on("stage", e.target.value as BusinessProfile["stage"])}>
          <option value="idea">Idea or prototype</option>
          <option value="building">Building, not live yet</option>
          <option value="live">Live with customers</option>
          <option value="scaling">Scaling</option>
        </Select>
      </Field>
    </div>
  );
}

export function IntentFields({ p, on }: { p: BusinessProfile; on: ProfileChange }) {
  return (
    <div className="grid gap-5">
      <Field
        label="What does the business do, and why?"
        htmlFor="intent"
        hint="Plain words. e.g. “An online candle shop with monthly subscriptions. Customers pay with PayFast.”"
      >
        <TextArea id="intent" rows={4} value={p.intent} onChange={(e) => on("intent", e.target.value)} />
      </Field>
      <Field label="Who uses it?" htmlFor="customers" hint="e.g. shoppers in South Africa; small accounting firms; your own team.">
        <Input id="customers" value={p.customers} onChange={(e) => on("customers", e.target.value)} />
      </Field>
    </div>
  );
}

export function StackFields({ p, on }: { p: BusinessProfile; on: ProfileChange }) {
  const toggle = (tool: string) =>
    on("aiTools", p.aiTools.includes(tool) ? p.aiTools.filter((t) => t !== tool) : [...p.aiTools, tool]);
  return (
    <div className="grid gap-5">
      <p className="text-sm text-muted">Not sure? Leave it blank. We&apos;ll fill it in from your code after the first review.</p>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Framework" htmlFor="framework">
          <Input id="framework" value={p.framework} onChange={(e) => on("framework", e.target.value)} placeholder="e.g. Next.js, React + Vite" />
        </Field>
        <Field label="Hosting" htmlFor="hosting">
          <Input id="hosting" value={p.hosting} onChange={(e) => on("hosting", e.target.value)} placeholder="e.g. Vercel, Netlify" />
        </Field>
        <Field label="Database" htmlFor="database">
          <Input id="database" value={p.database} onChange={(e) => on("database", e.target.value)} placeholder="e.g. Supabase, Firebase" />
        </Field>
        <Field label="Sign-in" htmlFor="auth">
          <Input id="auth" value={p.authProvider} onChange={(e) => on("authProvider", e.target.value)} placeholder="e.g. Supabase Auth, Clerk" />
        </Field>
        <Field label="Payments" htmlFor="payments">
          <Input id="payments" value={p.paymentsProvider} onChange={(e) => on("paymentsProvider", e.target.value)} placeholder="e.g. PayFast, Paystack, Stripe" />
        </Field>
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Which AI tools write the code?</legend>
        <div className="flex flex-wrap gap-2">
          {AI_TOOLS.map((tool) => {
            const on_ = p.aiTools.includes(tool);
            return (
              <button
                key={tool}
                type="button"
                aria-pressed={on_}
                onClick={() => toggle(tool)}
                className={cn(
                  "min-h-11 rounded-full border px-4 text-sm font-semibold",
                  on_ ? "border-ink bg-ink text-paper" : "border-line-strong bg-white text-ink hover:bg-sand",
                )}
              >
                {tool}
              </button>
            );
          })}
        </div>
      </fieldset>
      <Field label="What personal information does it store?" htmlFor="data" hint="e.g. names and emails; delivery addresses; ID numbers; health notes.">
        <TextArea id="data" rows={2} value={p.dataHeld} onChange={(e) => on("dataHeld", e.target.value)} />
      </Field>
      <Field label="Most sensitive data held" htmlFor="sensitivity">
        <Select id="sensitivity" value={p.dataSensitivity} onChange={(e) => on("dataSensitivity", e.target.value as BusinessProfile["dataSensitivity"])}>
          <option value="none">No personal information</option>
          <option value="personal">Personal (names, emails, addresses)</option>
          <option value="financial">Financial (payments, bank details)</option>
          <option value="health">Health or other special personal information</option>
        </Select>
      </Field>
    </div>
  );
}

export function ReviewFields({ p, on }: { p: BusinessProfile; on: ProfileChange }) {
  return (
    <div className="grid gap-5">
      <Field
        label="Review window (hours)"
        htmlFor="sla"
        hint="How long a held change may wait for a senior review. Counted in clock hours from when it's held."
      >
        <Input id="sla" type="number" min={1} max={168} value={p.slaHours} onChange={(e) => on("slaHours", Number(e.target.value))} className="max-w-32" />
      </Field>
      <fieldset className="grid gap-3">
        <legend className="mb-1 text-sm font-semibold">If the window passes before the review is done</legend>
        {(
          [
            ["release_with_warning", "Release it and review after merge", "Recommended. You're never blocked; problems still come back to you."],
            ["keep_holding", "Keep holding until it's reviewed", "Safest, but a review delay can hold up a release."],
          ] as const
        ).map(([value, title, blurb]) => (
          <label key={value} className="flex cursor-pointer gap-3 rounded-lg border border-line-strong bg-white p-4 has-[:checked]:border-ink">
            <input type="radio" name="sla_fallback" className="mt-1 size-4 accent-[#9c3d24]" checked={p.slaFallback === value} onChange={() => on("slaFallback", value)} />
            <span>
              <span className="block font-semibold">{title}</span>
              <span className="block text-sm text-muted">{blurb}</span>
            </span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}

export const EMPTY_PROFILE: BusinessProfile = {
  name: "",
  website: "",
  intent: "",
  customers: "",
  stage: "building",
  framework: "",
  hosting: "",
  database: "",
  authProvider: "",
  paymentsProvider: "",
  aiTools: [],
  dataHeld: "",
  dataSensitivity: "personal",
  slaHours: 8,
  slaFallback: "release_with_warning",
};
