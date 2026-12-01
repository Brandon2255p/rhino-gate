import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Queue a verified GitHub delivery for the worker. Returns false for a delivery already seen (GitHub retries).
 * On the stub backend, deliveries are only logged.
 */
export async function recordGithubDelivery(deliveryId: string, event: string, payload: unknown): Promise<boolean> {
  if (process.env.USE_STUB_DATABASE === "true") {
    console.log("[stub] github delivery", event, deliveryId);
    return true;
  }
  const db = createAdminClient();
  if (!db) throw new Error("SUPABASE_SECRET_KEY isn't set: the webhook can't queue deliveries");
  const res: { data: unknown; error: { message: string } | null } = await db.rpc("v1_record_github_delivery", {
    p_delivery_id: deliveryId,
    p_event: event,
    p_payload: payload,
  });
  if (res.error) throw new Error(res.error.message);
  return res.data === true;
}
