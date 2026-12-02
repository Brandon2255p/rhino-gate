import type { CodeSnapshot } from "@/lib/models";

// The stub's code for the held PayFast pull request (pr-1), so the code view works without a worker. The lines match
// the seeded findings: the unverified notification on route.ts:14 and the open policy on the migration's line 22.

const notifyRoute = `import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

// PayFast posts here when a payment completes (ITN).
export async function POST(request: Request) {
  const form = await request.formData();
  const orderId = String(form.get("m_payment_id") ?? "");
  const status = String(form.get("payment_status") ?? "");
  if (!orderId) return NextResponse.json({ error: "missing order" }, { status: 400 });

  const db = createAdminClient();
  if (status === "COMPLETE") {
    // TODO: check the signature
    await db.from("orders").update({ status: "paid", paid_at: new Date().toISOString() }).eq("id", orderId);
  }
  return NextResponse.json({ ok: true });
}
`;

const migration = `-- Orders placed through PayFast checkout.
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id),
  total_cents integer not null check (total_cents > 0),
  status text not null default 'pending',
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.order_items (
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid not null,
  quantity integer not null check (quantity > 0)
);

alter table public.orders enable row level security;
alter table public.order_items enable row level security;

create policy orders_read on public.orders
  for select to authenticated
  using (true);

create policy orders_insert on public.orders
  for insert to authenticated
  with check (user_id = auth.uid());
`;

const checkout = `"use client";

import { useState } from "react";

export function CheckoutButton({ orderId, totalCents }: { orderId: string; totalCents: number }) {
  const [busy, setBusy] = useState(false);
  return (
    <form action="https://www.payfast.co.za/eng/process" method="post" onSubmit={() => setBusy(true)}>
      <input type="hidden" name="merchant_id" value={process.env.NEXT_PUBLIC_PAYFAST_MERCHANT_ID} />
      <input type="hidden" name="m_payment_id" value={orderId} />
      <input type="hidden" name="amount" value={(totalCents / 100).toFixed(2)} />
      <button disabled={busy}>{busy ? "Opening PayFast…" : "Pay with PayFast"}</button>
    </form>
  );
}
`;

function added(text: string): string {
  const lines = text.replace(/\n$/, "").split("\n");
  return `@@ -0,0 +1,${lines.length} @@\n` + lines.map((l) => "+" + l).join("\n");
}

export const STUB_REPO_FILES: Record<string, string> = {
  "app/api/payfast/notify/route.ts": notifyRoute,
  "supabase/migrations/20261201_orders.sql": migration,
  "components/checkout-button.tsx": checkout,
  "lib/supabase/admin.ts": `import { createClient } from "@supabase/supabase-js";

export function createAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
}
`,
  "app/shop/page.tsx": `import { CheckoutButton } from "@/components/checkout-button";

export default function ShopPage() {
  return <CheckoutButton orderId="demo" totalCents={24900} />;
}
`,
  "package.json": `{\n  "name": "ember-and-wick",\n  "private": true,\n  "dependencies": { "next": "16.4.5", "@supabase/supabase-js": "2.90.0" }\n}\n`,
  "README.md": "# Ember & Wick\n\nHand-poured candles, made in Durban.\n",
  "public/logo.png": "",
};

export const STUB_CODE: Record<string, CodeSnapshot> = {
  "pr-1": {
    headSha: "9f2c1ab",
    capturedAt: new Date(Date.now() - 2 * 3600_000).toISOString(),
    treeTruncated: false,
    tree: Object.keys(STUB_REPO_FILES).sort(),
    files: [
      {
        path: "app/api/payfast/notify/route.ts",
        previousPath: null,
        status: "added",
        additions: notifyRoute.split("\n").length - 1,
        deletions: 0,
        patch: added(notifyRoute),
        risk: "t3",
        reasons: ["payments"],
        content: notifyRoute,
        contentStatus: "ready",
      },
      {
        path: "supabase/migrations/20261201_orders.sql",
        previousPath: null,
        status: "added",
        additions: migration.split("\n").length - 1,
        deletions: 0,
        patch: added(migration),
        risk: "t3",
        reasons: ["database migration (Supabase)"],
        content: migration,
        contentStatus: "ready",
      },
      {
        path: "app/shop/page.tsx",
        previousPath: null,
        status: "modified",
        additions: 2,
        deletions: 1,
        patch:
          "@@ -1,4 +1,5 @@\n+import { CheckoutButton } from \"@/components/checkout-button\";\n \n export default function ShopPage() {\n-  return <p>Coming soon</p>;\n+  return <CheckoutButton orderId=\"demo\" totalCents={24900} />;\n }",
        risk: "t1",
        reasons: [],
        content: null,
        contentStatus: null,
      },
      {
        path: "components/checkout-button.tsx",
        previousPath: null,
        status: "added",
        additions: checkout.split("\n").length - 1,
        deletions: 0,
        patch: added(checkout),
        risk: "t1",
        reasons: [],
        content: null,
        contentStatus: null,
      },
    ],
  },
};
