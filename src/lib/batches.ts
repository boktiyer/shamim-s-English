import { cacheLife, cacheTag } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/supabase/env";

export type PublicBatch = { id: string; name: string; slug: string; category: string | null };

/** Active batches for public forms (cached; admin batch changes call updateTag("batches")). */
export async function getActiveBatches(): Promise<PublicBatch[]> {
  "use cache";
  cacheTag("batches");
  cacheLife("minutes");
  const env = getSupabaseEnv();
  if (!env) return [];
  const supabase = createClient(env.url, env.key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase
    .from("batches")
    .select("id, name, slug, category")
    .eq("status", "active")
    .order("name");
  if (error) console.error("[batches]", error.message);
  return (data ?? []) as PublicBatch[];
}
