import { NextResponse } from "next/server";
import { withBasePath } from "@/lib/base-path";
import { siteUrl } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const nextParam = url.searchParams.get("next") ?? "/dashboard";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/dashboard";

  if (code) {
    try {
      const supabase = await createSupabaseServerClient();
      await supabase.auth.exchangeCodeForSession(code);
    } catch {
      return NextResponse.redirect(
        new URL(`${withBasePath("/login")}?error=callback`, `${siteUrl()}/`),
      );
    }
  }

  return NextResponse.redirect(new URL(withBasePath(next), `${siteUrl()}/`));
}
