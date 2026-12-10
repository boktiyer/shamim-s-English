"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/auth/dal";
import type { FormState } from "@/lib/auth/validation";
import { hashSharedPassword } from "@/lib/shared-exam-crypto";

/**
 * Admin actions for Shared Batch Exam Access configurations.
 * Every action verifies admin role first and enforces RLS (is_admin()).
 */

const DENIED: FormState = { error: "You don't have permission to do this." };
const uuid = z.uuid();

const dhakaDate = z
  .string()
  .regex(/^(|\d{4}-\d{2}-\d{2}T\d{2}:\d{2})$/, "Invalid expiry date/time")
  .transform((v) => (v ? new Date(`${v}:00+06:00`).toISOString() : null));

const saveSchema = z.object({
  id: z.union([z.uuid(), z.literal("")]),
  label: z.string().trim().min(2, "Enter a label (e.g. HSC 28 Model Test)").max(160),
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters")
    .max(60)
    .regex(/^[a-zA-Z0-9._-]+$/, "Username may contain only letters, numbers, ., _, -")
    .transform((v) => v.toLowerCase()),
  password: z.string().max(120),
  batchId: z.union([z.uuid(), z.literal("")]).transform((v) => v || null),
  attemptLimit: z.coerce.number().int().min(1, "At least 1 attempt").max(50),
  expiresAt: dhakaDate,
  isEnabled: z.boolean(),
  examIds: z.array(z.uuid()),
});

export async function saveSharedAccess(_p: FormState, fd: FormData): Promise<FormState> {
  const admin = await getAdmin();
  if (!admin) return DENIED;

  const parsed = saveSchema.safeParse({
    id: String(fd.get("id") ?? "").trim(),
    label: String(fd.get("label") ?? ""),
    username: String(fd.get("username") ?? ""),
    password: String(fd.get("password") ?? ""),
    batchId: String(fd.get("batchId") ?? "").trim(),
    attemptLimit: fd.get("attemptLimit") ?? 1,
    expiresAt: String(fd.get("expiresAt") ?? "").trim(),
    isEnabled: fd.get("isEnabled") === "on",
    examIds: fd.getAll("examIds").map(String).filter((x) => uuid.safeParse(x).success),
  });

  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }
  const d = parsed.data;
  const isNew = !d.id;

  if (isNew && d.password.length < 4) {
    return { fieldErrors: { password: ["Password must be at least 4 characters."] } };
  }
  if (!isNew && d.password.length > 0 && d.password.length < 4) {
    return { fieldErrors: { password: ["New password must be at least 4 characters."] } };
  }
  if (!d.batchId && d.examIds.length === 0) {
    return { error: "Select a batch or at least one examination." };
  }

  const supabase = await createClient();
  let accessId = d.id;

  if (isNew) {
    const { data, error } = await supabase
      .from("shared_exam_access")
      .insert({
        label: d.label,
        username: d.username,
        password_hash: hashSharedPassword(d.password),
        is_enabled: d.isEnabled,
        batch_id: d.batchId,
        attempt_limit: d.attemptLimit,
        expires_at: d.expiresAt,
        created_by: admin.id,
      })
      .select("id")
      .single();

    if (error || !data) {
      if (error?.code === "23505") {
        return { fieldErrors: { username: ["This username is already taken."] } };
      }
      console.error("[admin shared-exam] insert:", error?.message);
      return { error: "Could not create shared exam access." };
    }
    accessId = data.id;
  } else {
    const patch: Record<string, unknown> = {
      label: d.label,
      username: d.username,
      is_enabled: d.isEnabled,
      batch_id: d.batchId,
      attempt_limit: d.attemptLimit,
      expires_at: d.expiresAt,
    };
    if (d.password.length > 0) {
      patch.password_hash = hashSharedPassword(d.password);
    }

    const { error } = await supabase
      .from("shared_exam_access")
      .update(patch)
      .eq("id", accessId);

    if (error) {
      if (error.code === "23505") {
        return { fieldErrors: { username: ["This username is already taken."] } };
      }
      console.error("[admin shared-exam] update:", error.message);
      return { error: "Could not update shared exam access." };
    }
  }

  // Sync allowed exams list
  await supabase.from("shared_exam_access_exams").delete().eq("access_id", accessId);
  if (d.examIds.length > 0) {
    const { error: linkErr } = await supabase
      .from("shared_exam_access_exams")
      .insert(d.examIds.map((examId) => ({ access_id: accessId, exam_id: examId })));
    if (linkErr) console.error("[admin shared-exam] link exams:", linkErr.message);
  }

  // If disabled, immediately revoke active guest sessions for this access
  if (!d.isEnabled) {
    await supabase
      .from("guest_exam_sessions")
      .update({ revoked_at: new Date().toISOString() })
      .eq("access_id", accessId)
      .is("revoked_at", null);
  }

  refresh();
  return { success: isNew ? "Shared batch exam access created." : "Shared access updated." };
}

export async function toggleSharedAccess(_p: FormState, fd: FormData): Promise<FormState> {
  const admin = await getAdmin();
  if (!admin) return DENIED;

  const id = String(fd.get("id") ?? "");
  const nextEnabled = fd.get("enabled") === "1";
  if (!uuid.safeParse(id).success) return { error: "Invalid access configuration." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("shared_exam_access")
    .update({ is_enabled: nextEnabled })
    .eq("id", id);

  if (error) {
    console.error("[admin shared-exam] toggle:", error.message);
    return { error: "Could not update status." };
  }

  if (!nextEnabled) {
    await supabase
      .from("guest_exam_sessions")
      .update({ revoked_at: new Date().toISOString() })
      .eq("access_id", id)
      .is("revoked_at", null);
  }

  refresh();
  return { success: nextEnabled ? "Shared exam access enabled." : "Shared exam access disabled." };
}

export async function deleteSharedAccess(_p: FormState, fd: FormData): Promise<FormState> {
  const admin = await getAdmin();
  if (!admin) return DENIED;

  const id = String(fd.get("id") ?? "");
  if (!uuid.safeParse(id).success) return { error: "Invalid access configuration." };

  const supabase = await createClient();
  const { error } = await supabase.from("shared_exam_access").delete().eq("id", id);
  if (error) {
    console.error("[admin shared-exam] delete:", error.message);
    return { error: "Could not delete shared access." };
  }

  refresh();
  return { success: "Shared exam access deleted." };
}
