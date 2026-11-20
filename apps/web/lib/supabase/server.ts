import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { env } from "@/lib/env";

/**
 * Cookie-aware Supabase client for server components, route handlers and
 * server actions. `setAll` throws inside server components, which is expected;
 * the proxy keeps the session fresh in that case.
 */
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();

  return createServerClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(items) {
        try {
          for (const { name, value, options } of items) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a server component; the proxy will refresh instead.
        }
      },
    },
  });
}
