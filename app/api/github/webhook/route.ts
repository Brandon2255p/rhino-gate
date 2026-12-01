import { recordGithubDelivery } from "@/lib/backend/webhooks";
import { verifyWebhookSignature } from "@/lib/github";

// GitHub App webhook. Checks GitHub's signature on the raw body, then queues the delivery for the worker and answers
// at once (GitHub gives up after 10 seconds). All the work happens in the worker.

const EVENTS = new Set(["installation", "installation_repositories", "pull_request", "check_run", "check_suite"]);
const MAX_BODY = 5 * 1024 * 1024;

export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) return new Response("too large", { status: 413 });
  if (!verifyWebhookSignature(raw, request.headers.get("x-hub-signature-256"), process.env.GITHUB_WEBHOOK_SECRET ?? "")) {
    return new Response("bad signature", { status: 401 });
  }
  const event = request.headers.get("x-github-event") ?? "";
  const delivery = request.headers.get("x-github-delivery") ?? "";
  if (event === "ping") return Response.json({ ok: true, pong: true });
  if (!EVENTS.has(event)) return Response.json({ ok: true, ignored: event });
  if (!delivery) return new Response("missing delivery id", { status: 400 });

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("bad json", { status: 400 });
  }
  const queued = await recordGithubDelivery(delivery, event, payload);
  return Response.json({ ok: true, queued });
}
