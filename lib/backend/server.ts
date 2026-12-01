import "server-only";
import type { ServerBackendService } from "./interfaces/server";
import { StubServerBackend } from "./services/stub/server";
import { SupabaseServerBackend } from "./services/real/server";

/** The backend for server code: the in-memory stub when USE_STUB_DATABASE=true, else Supabase. */
export const serverBackend: ServerBackendService =
  process.env.USE_STUB_DATABASE === "true" ? new StubServerBackend() : new SupabaseServerBackend();

export { UserFacingError } from "./interfaces/server";
