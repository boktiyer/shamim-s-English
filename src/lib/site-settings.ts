import { cacheLife, cacheTag } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { deriveLinks, siteConfig, type SiteConfig, type SiteLinks } from "@/lib/site-config";

/**
 * Site settings editable in Admin > Site Settings, stored in the
 * public.site_settings row and merged over the defaults in site-config.ts.
 * Anything missing or invalid in the database falls back to the default.
 */

const text = (max: number) => z.string().trim().max(max);
const url = z.union([z.literal(""), z.url().max(500)]);

export const editableSettingsSchema = z.object({
  tagline: text(160),
  contact: z.object({
    phone: text(30),
    email: z.union([z.literal(""), z.email().max(254)]),
    whatsappNumber: z.string().trim().regex(/^(|\d{10,15})$/, "Digits only with country code, e.g. 8801713620014"),
    whatsappMessage: text(300),
    messengerUrl: url,
    hours: text(160),
    openingHours: z.array(text(60)).max(14),
  }),
  address: z.object({
    full: text(300),
    street: text(200),
    locality: text(100),
    region: text(100),
    country: text(2),
    mapEmbedUrl: z.union([z.literal(""), z.url().max(2000).refine((v) => v.startsWith("https://www.google.com/maps"), "Use a Google Maps embed link")]),
  }),
  payments: z.object({
    bkash: z.string().trim().regex(/^(|01[3-9]\d{8})$/, "Enter an 11-digit mobile number"),
    nagad: z.string().trim().regex(/^(|01[3-9]\d{8})$/, "Enter an 11-digit mobile number"),
    rocket: z.string().trim().regex(/^(|01[3-9]\d{8}\d?)$/, "Enter a Rocket number (11-12 digits)"),
  }),
  social: z.object({ facebook: url, facebookGroup: url, youtube: url, instagram: url, telegram: url }),
  stats: z.object({
    studentBase: z.coerce.number().int().min(0).max(1_000_000),
    yearsTeaching: z.coerce.number().int().min(0).max(80),
    gpa5Count: z.coerce.number().int().min(0).max(1_000_000),
    ratingValue: z.union([z.literal(""), z.coerce.number().min(1).max(5)]),
    ratingSource: text(200),
  }),
  sampleClassYoutubeUrl: url,
});

export type EditableSettings = z.infer<typeof editableSettingsSchema>;

/** The editable part of a full config (for the admin form's defaults). */
export function toEditable(cfg: SiteConfig): EditableSettings {
  const num = (id: string) => cfg.payments.find((p) => p.id === id)?.number ?? "";
  return {
    tagline: cfg.tagline,
    contact: { ...cfg.contact },
    address: { ...cfg.address },
    payments: { bkash: num("bkash"), nagad: num("nagad"), rocket: num("rocket") },
    social: { ...cfg.social },
    stats: {
      studentBase: cfg.stats.studentBase,
      yearsTeaching: cfg.stats.yearsTeaching,
      gpa5Count: cfg.stats.gpa5Count,
      ratingValue: cfg.stats.rating.value ?? "",
      ratingSource: cfg.stats.rating.source,
    },
    sampleClassYoutubeUrl: cfg.sampleClassYoutubeUrl,
  };
}

/** Defaults + stored settings -> full config. */
export function mergeSettings(stored: unknown): SiteConfig {
  const base = siteConfig;
  const parsed = editableSettingsSchema.partial().safeParse(stored ?? {});
  if (!parsed.success) {
    console.error("[site-settings] ignoring invalid stored settings");
    return base;
  }
  const s = parsed.data;
  const methods = { bkash: "bKash", nagad: "Nagad", rocket: "Rocket" } as const;
  const colors = { bkash: "bg-pink-600", nagad: "bg-orange-600", rocket: "bg-purple-700" } as const;
  return {
    ...base,
    tagline: s.tagline || base.tagline,
    contact: { ...base.contact, ...s.contact },
    address: { ...base.address, ...s.address },
    payments: s.payments
      ? (Object.keys(methods) as (keyof typeof methods)[]).map((id) => ({
          id,
          name: methods[id],
          number: s.payments![id] ?? "",
          accountType: "Personal" as const,
          instruction: "Use Send Money",
          color: colors[id],
        }))
      : base.payments,
    social: { ...base.social, ...s.social },
    stats: s.stats
      ? {
          studentBase: s.stats.studentBase,
          yearsTeaching: s.stats.yearsTeaching,
          gpa5Count: s.stats.gpa5Count,
          rating: { value: s.stats.ratingValue === "" ? null : s.stats.ratingValue, source: s.stats.ratingSource },
        }
      : base.stats,
    sampleClassYoutubeUrl: s.sampleClassYoutubeUrl ?? base.sampleClassYoutubeUrl,
  };
}

export type ResolvedConfig = SiteConfig & { links: SiteLinks };

/** Current site config (defaults + admin-edited settings). Cached; saving settings calls updateTag("site-settings"). */
export async function getSiteConfig(): Promise<ResolvedConfig> {
  "use cache";
  cacheTag("site-settings");
  cacheLife("hours");
  let stored: unknown = null;
  const env = getSupabaseEnv();
  if (env) {
    const supabase = createClient(env.url, env.key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await supabase.from("site_settings").select("data").eq("id", 1).maybeSingle();
    if (error) console.error("[site-settings]", error.message);
    stored = data?.data ?? null;
  }
  const cfg = mergeSettings(stored);
  return { ...cfg, links: deriveLinks(cfg) };
}
