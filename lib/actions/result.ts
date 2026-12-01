import "server-only";
import { UserFacingError } from "@/lib/backend/server";

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

/** Runs a server action body: errors meant for people come back as text, anything else is logged and hidden. */
export async function attempt<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (e instanceof UserFacingError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Something went wrong. Try again in a moment." };
  }
}
