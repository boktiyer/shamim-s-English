"use server";

import { refresh, updateTag } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/auth/dal";
import type { FormState } from "@/lib/auth/validation";
import { editableSettingsSchema } from "@/lib/site-settings";

const get = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/** Saves Admin > Site Settings (admin only, validated, publicly readable afterwards). */
export async function saveSiteSettings(_p: FormState, fd: FormData): Promise<FormState> {
  const admin = await getAdmin();
  if (!admin) return { error: "You don't have permission to do this." };

  const candidate = {
    tagline: get(fd, "tagline"),
    contact: {
      phone: get(fd, "contact.phone"),
      email: get(fd, "contact.email").toLowerCase(),
      whatsappNumber: get(fd, "contact.whatsappNumber").replace(/\D/g, ""),
      whatsappMessage: get(fd, "contact.whatsappMessage"),
      messengerUrl: get(fd, "contact.messengerUrl"),
      hours: get(fd, "contact.hours"),
      openingHours: get(fd, "contact.openingHours").split("\n").map((l) => l.trim()).filter(Boolean),
    },
    address: {
      full: get(fd, "address.full"),
      street: get(fd, "address.street"),
      locality: get(fd, "address.locality"),
      region: get(fd, "address.region"),
      country: get(fd, "address.country").toUpperCase() || "BD",
      mapEmbedUrl: get(fd, "address.mapEmbedUrl"),
    },
    payments: { bkash: get(fd, "payments.bkash"), nagad: get(fd, "payments.nagad"), rocket: get(fd, "payments.rocket") },
    social: {
      facebook: get(fd, "social.facebook"),
      facebookGroup: get(fd, "social.facebookGroup"),
      youtube: get(fd, "social.youtube"),
      instagram: get(fd, "social.instagram"),
      telegram: get(fd, "social.telegram"),
    },
    stats: {
      studentBase: get(fd, "stats.studentBase") || "0",
      yearsTeaching: get(fd, "stats.yearsTeaching") || "0",
      gpa5Count: get(fd, "stats.gpa5Count") || "0",
      ratingValue: get(fd, "stats.ratingValue"),
      ratingSource: get(fd, "stats.ratingSource"),
    },
    sampleClassYoutubeUrl: get(fd, "sampleClassYoutubeUrl"),
  };

  const parsed = editableSettingsSchema.safeParse(candidate);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: `${issue.path.join(" › ")}: ${issue.message}` };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("site_settings")
    .update({ data: parsed.data, updated_by: admin.id })
    .eq("id", 1);
  if (error) {
    console.error("[settings]", error.message);
    return { error: "Could not save settings. Did you run the database migrations?" };
  }
  updateTag("site-settings");
  refresh();
  return { success: "Settings saved. The website now shows the new values." };
}
