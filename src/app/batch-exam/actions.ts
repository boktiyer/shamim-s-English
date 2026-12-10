"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  clearGuestSessionCookie,
  clearLoginFailures,
  clearStepCookie,
  getActiveGuestSession,
  getDummyPasswordHash,
  isMissingSharedTable,
  isRateLimited,
  loginRateLimitKey,
  readStepCookie,
  recordLoginFailure,
  setGuestSessionCookie,
  setStepCookie,
} from "@/lib/shared-exam";
import {
  generateSessionToken,
  hashSessionToken,
  verifySharedPassword,
} from "@/lib/shared-exam-crypto";
import type { SaveResult, ViolationResult } from "@/app/exam/actions";

/**
 * Server Actions for Shared Batch Exam Login & Guest Exam Execution.
 * All credential verification, rate-limiting, session creation, and
 * exam RPC calls execute on the server with service_role privileges.
 */

export type GuestAuthState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

const uuid = z.uuid();

const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Enter your batch username")
    .max(60)
    .transform((v) => v.toLowerCase()),
  password: z.string().min(1, "Enter the password").max(120),
});

const identifySchema = z.object({
  studentName: z.string().trim().min(2, "Enter your full name").max(120),
  studentCollege: z.string().trim().max(40, "College name is too long").optional(),
  studentRoll: z.string().trim().max(20, "Roll number is too long").optional(),
});

function formatCollegeOrRoll(college?: string, roll?: string): string | null {
  const c = college?.trim() || "";
  const r = roll?.trim() || "";
  if (!c && !r) return null;
  if (c && r) {
    const suffix = ` (${r})`;
    return (c.slice(0, Math.max(0, 40 - suffix.length)).trim() + suffix).slice(0, 40);
  }
  if (c) return c.slice(0, 40);
  return `Roll ${r}`.slice(0, 40);
}

const answersSchema = z
  .array(z.object({ q: z.uuid(), o: z.enum(["A", "B", "C", "D"]).nullable(), m: z.boolean() }))
  .max(500);

export async function verifySharedCredentials(_p: GuestAuthState, fd: FormData): Promise<GuestAuthState> {
  const parsed = loginSchema.safeParse({
    username: String(fd.get("username") ?? ""),
    password: String(fd.get("password") ?? ""),
  });
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }

  const { username, password } = parsed.data;
  const rlKey = await loginRateLimitKey(username);
  if (isRateLimited(rlKey)) {
    return { error: "Too many failed attempts. Please wait 15 minutes and try again." };
  }

  const admin = createAdminClient();
  if (!admin) {
    return { error: "Shared batch exam login is not configured on the server yet (missing SUPABASE_SECRET_KEY)." };
  }

  const { data: access, error } = await admin
    .from("shared_exam_access")
    .select("id, password_hash, is_enabled, expires_at")
    .eq("username", username)
    .maybeSingle();

  if (error) {
    if (isMissingSharedTable(error)) {
      return { error: "Shared batch exam system is not set up in the database yet." };
    }
    console.error("[batch-exam] lookup:", error.message);
    return { error: "Could not verify credentials. Please try again." };
  }

  // Always run scrypt verify to keep timing uniform even for unknown usernames
  const validPassword = verifySharedPassword(password, access?.password_hash ?? getDummyPasswordHash());
  if (!access || !validPassword) {
    recordLoginFailure(rlKey);
    return { error: "Invalid username or password." };
  }

  if (!access.is_enabled) {
    return { error: "Exam access for this batch is currently disabled by the teacher." };
  }
  if (access.expires_at && Date.parse(access.expires_at) <= Date.now()) {
    return { error: "This batch exam login has expired." };
  }

  clearLoginFailures(rlKey);
  await setStepCookie(access.id);
  const rawExam = String(fd.get("examId") ?? "").trim();
  const examId = uuid.safeParse(rawExam).success ? rawExam : "";
  redirect(examId ? `/batch-exam/identify?exam=${examId}` : "/batch-exam/identify");
}

export async function createGuestIdentity(_p: GuestAuthState, fd: FormData): Promise<GuestAuthState> {
  const step = await readStepCookie();
  if (!step) {
    redirect("/batch-exam?error=expired");
  }

  const parsed = identifySchema.safeParse({
    studentName: String(fd.get("studentName") ?? ""),
    studentCollege: String(fd.get("studentCollege") ?? ""),
    studentRoll: String(fd.get("studentRoll") ?? ""),
  });
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }

  const admin = createAdminClient();
  if (!admin) return { error: "Server configuration error." };

  const { data: access } = await admin
    .from("shared_exam_access")
    .select("id, is_enabled, batch_id, expires_at")
    .eq("id", step.accessId)
    .maybeSingle();

  if (!access || !access.is_enabled || (access.expires_at && Date.parse(access.expires_at) <= Date.now())) {
    await clearStepCookie();
    return { error: "This shared exam access is no longer active." };
  }

  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
  const info = formatCollegeOrRoll(parsed.data.studentCollege, parsed.data.studentRoll);

  const { error: insErr } = await admin.from("guest_exam_sessions").insert({
    access_id: access.id,
    token_hash: tokenHash,
    student_name: parsed.data.studentName,
    student_roll: info,
    batch_id: access.batch_id,
    expires_at: expiresAt,
  });

  if (insErr) {
    console.error("[batch-exam] create session:", insErr.message);
    return { error: "Could not start your exam session. Please try again." };
  }

  await clearStepCookie();
  await setGuestSessionCookie(rawToken);
  const rawExam = String(fd.get("examId") ?? "").trim();
  const examId = uuid.safeParse(rawExam).success ? rawExam : "";
  redirect(examId ? `/batch-exam/exams?exam=${examId}` : "/batch-exam/exams");
}

export async function signOutGuest(): Promise<void> {
  const session = await getActiveGuestSession();
  if (session) {
    const admin = createAdminClient();
    if (admin) {
      await admin
        .from("guest_exam_sessions")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", session.id);
    }
  }
  await clearGuestSessionCookie();
  await clearStepCookie();
  redirect("/batch-exam");
}

export async function startGuestExam(_prev: { error?: string }, fd: FormData): Promise<{ error?: string }> {
  const examId = uuid.safeParse(fd.get("examId"));
  if (!examId.success) return { error: "Invalid exam." };

  const session = await getActiveGuestSession();
  if (!session) redirect("/batch-exam?error=session");

  const admin = createAdminClient();
  if (!admin) return { error: "Server configuration error." };

  const { data, error } = await admin.rpc("guest_start_attempt", {
    p_session: session.id,
    p_exam: examId.data,
  });

  if (error || !data) {
    const known = /not available|not enabled|not started|ended|no attempts|no questions|expired|disabled/i.test(
      error?.message ?? ""
    );
    if (!known) console.error("[guest start exam]", error?.message);
    return { error: known ? error!.message : "Could not start the exam. Please try again." };
  }

  redirect(`/batch-exam/attempt/${data}`);
}

export async function saveGuestAnswers(attemptId: string, answers: unknown): Promise<SaveResult> {
  const id = uuid.safeParse(attemptId);
  const parsed = answersSchema.safeParse(answers);
  if (!id.success || !parsed.success) return { ok: false, reason: "invalid" };

  const session = await getActiveGuestSession();
  if (!session) return { ok: false, reason: "login" };

  const admin = createAdminClient();
  if (!admin) return { ok: false, reason: "error" };

  const { data, error } = await admin.rpc("guest_save_answers", {
    p_session: session.id,
    p_attempt: id.data,
    p_answers: parsed.data,
  });

  if (error) {
    console.error("[guest save answers]", error.message);
    return { ok: false, reason: /no longer active|expired/i.test(error.message) ? "access" : "error" };
  }

  const r = data as { ok: boolean; reason?: string; server_now?: string };
  return r.ok
    ? { ok: true, savedAt: r.server_now ?? new Date().toISOString() }
    : { ok: false, reason: r.reason ?? "error" };
}

export async function submitGuestExam(attemptId: string, answers: unknown): Promise<{ error?: string }> {
  const id = uuid.safeParse(attemptId);
  if (!id.success) return { error: "Invalid attempt." };

  const session = await getActiveGuestSession();
  if (!session) return { error: "Session expired. Please log in again." };

  const admin = createAdminClient();
  if (!admin) return { error: "Server configuration error." };

  const parsed = answersSchema.safeParse(answers);
  if (parsed.success && parsed.data.length) {
    const { data: saveData, error: saveError } = await admin.rpc("guest_save_answers", {
      p_session: session.id,
      p_attempt: id.data,
      p_answers: parsed.data,
    });
    if (saveError) {
      console.error("[guest submit exam save]", saveError.message);
      return { error: "Could not save your latest answers. Check your connection and try again." };
    }
    const r = saveData as { ok: boolean; reason?: string } | null;
    if (r && !r.ok && r.reason !== "time_over" && r.reason !== "submitted") {
      return { error: "Could not save your latest answers. Please try again." };
    }
  }

  const { error } = await admin.rpc("guest_submit_attempt", {
    p_session: session.id,
    p_attempt: id.data,
  });

  if (error) {
    console.error("[guest submit exam]", error.message);
    return { error: "Could not submit. Check your connection and try again." };
  }

  redirect(`/batch-exam/result/${id.data}`);
}

const eventIdSchema = z.string().trim().min(8).max(100);
const eventTypeSchema = z.enum(["visibility_hidden", "window_blur"]);

/** Atomically logs a tab-switch violation for a shared batch guest attempt. */
export async function recordGuestTabViolation(
  attemptId: string,
  eventId: string,
  eventType: "visibility_hidden" | "window_blur",
  answers: unknown
): Promise<ViolationResult> {
  const id = uuid.safeParse(attemptId);
  const eid = eventIdSchema.safeParse(eventId);
  const etype = eventTypeSchema.safeParse(eventType);
  const parsed = answersSchema.safeParse(answers);
  if (!id.success || !eid.success || !etype.success || !parsed.success) {
    return { ok: false, reason: "invalid" };
  }

  const session = await getActiveGuestSession();
  if (!session) return { ok: false, reason: "login" };

  const admin = createAdminClient();
  if (!admin) return { ok: false, reason: "error" };

  const { data, error } = await admin.rpc("guest_record_tab_violation", {
    p_session: session.id,
    p_attempt: id.data,
    p_event_id: eid.data,
    p_event_type: etype.data,
    p_answers: parsed.data,
  });

  if (error) {
    console.error("[guest record tab violation]", error.message);
    if (/Could not find the function|does not exist/i.test(error.message)) {
      return { ok: false, reason: "unavailable" };
    }
    return { ok: false, reason: /no longer active|expired/i.test(error.message) ? "access" : "error" };
  }

  const r = data as {
    ok?: boolean;
    duplicate?: boolean;
    violation_count?: number;
    status?: "in_progress" | "submitted" | "auto_submitted";
    auto_submitted?: boolean;
    auto_submitted_reason?: string | null;
    submitted_at?: string | null;
  } | null;

  if (!r?.ok) return { ok: false, reason: "error" };

  return {
    ok: true,
    duplicate: Boolean(r.duplicate),
    violationCount: Number(r.violation_count ?? 0),
    status: r.status ?? "in_progress",
    autoSubmitted: Boolean(r.auto_submitted),
    autoSubmittedReason: r.auto_submitted_reason ?? null,
    submittedAt: r.submitted_at ?? null,
  };
}
