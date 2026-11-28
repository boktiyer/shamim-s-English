import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/env";

/**
 * Signs the current browser out (this session only) and sends it to the
 * login page with a reason. Used when the server detects a newer login
 * elsewhere (single active session) or a suspended account.
 */
export async function GET(request: NextRequest) {
  const reason = request.nextUrl.searchParams.get("reason");
  if (getSupabaseEnv()) {
    const supabase = await createClient();
    await supabase.auth.signOut({ scope: "local" });
  }
  const url = new URL("/login", request.nextUrl.origin);
  if (reason === "session" || reason === "suspended") url.searchParams.set("message", reason);
  return NextResponse.redirect(url);
}
