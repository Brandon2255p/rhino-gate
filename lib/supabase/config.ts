/**
 * The auth cookie's name. @supabase/ssr would derive it from the Supabase URL's hostname, but the browser and the
 * server can reach Supabase at different addresses (SUPABASE_URL). A fixed name keeps them on one session.
 */
export const AUTH_COOKIE_NAME = "sb-rhino-gate-auth-token";

/** Where the browser reaches Supabase. Baked into the bundle at build time. */
export const publicSupabaseUrl = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;

/** Where the server reaches Supabase: SUPABASE_URL when set (e.g. a private address), else the public one. */
export const serverSupabaseUrl = () => process.env.SUPABASE_URL || publicSupabaseUrl();

export const supabasePublishableKey = () => process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
