"use server";

import { redirect } from "next/navigation";
import { createClient as createPublicClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { getCurrentProfile, getCurrentUser } from "@/lib/auth/dal";

/**
 * Student exam actions (CSRF-protected Server Actions). Every call checks
 * the login, account status and single active session here; enrollment,
 * schedule, attempts and the timer are enforced inside the database
 * functions with the server clock.
 */

type Guard = { ok: true } | { ok: false; reason: "login" | "session" | "suspended" | "password" };

async function guard(): Promise<Guard> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, reason: "login" };
  const profile = await getCurrentProfile();
  if (!profile) return { ok: false, reason: "login" };
  if (profile.role === "student") {
    if (profile.account_status !== "active") return { ok: false, reason: "suspended" };
    if (profile.active_session_id && profile.active_session_id !== user.sessionId) return { ok: false, reason: "session" };
    if (profile.must_change_password) return { ok: false, reason: "password" };
  }
  return { ok: true };
}

const uuid = z.uuid();

export async function startExam(_prev: { error?: string }, fd: FormData): Promise<{ error?: string }> {
  const examId = uuid.safeParse(fd.get("examId"));
  if (!examId.success) return { error: "Invalid exam." };
  const g = await guard();
  if (!g.ok) redirect(g.reason === "login" ? `/login?next=/exam/${examId.data}` : g.reason === "password" ? "/change-password" : `/auth/signout?reason=${g.reason}`);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_attempt", { p_exam: examId.data });
  if (error || !data) {
    const known = /not available|not enrolled|not started|ended|no attempts|no questions/i.test(error?.message ?? "");
    if (!known) console.error("[start exam]", error?.message);
    return { error: known ? error!.message : "Could not start the exam. Please try again." };
  }
  redirect(`/exam/attempt/${data}`);
}

const answersSchema = z
  .array(z.object({ q: z.uuid(), o: z.enum(["A", "B", "C", "D"]).nullable(), m: z.boolean() }))
  .max(500);

export type SaveResult = { ok: true; savedAt: string } | { ok: false; reason: string };

/** Autosave. Returns ok:false with reason "time_over"/"submitted" when the attempt is closed. */
export async function saveAnswers(attemptId: string, answers: unknown): Promise<SaveResult> {
  const id = uuid.safeParse(attemptId);
  const parsed = answersSchema.safeParse(answers);
  if (!id.success || !parsed.success) return { ok: false, reason: "invalid" };
  const g = await guard();
  if (!g.ok) return { ok: false, reason: g.reason };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_answers", { p_attempt: id.data, p_answers: parsed.data });
  if (error) {
    console.error("[save answers]", error.message);
    return { ok: false, reason: /access/i.test(error.message) ? "access" : "error" };
  }
  const r = data as { ok: boolean; reason?: string; server_now?: string };
  return r.ok ? { ok: true, savedAt: r.server_now ?? new Date().toISOString() } : { ok: false, reason: r.reason ?? "error" };
}

/** Saves the last answers (if any), submits, and goes to the result page. */
export async function submitExam(attemptId: string, answers: unknown): Promise<{ error?: string }> {
  const id = uuid.safeParse(attemptId);
  if (!id.success) return { error: "Invalid attempt." };
  const g = await guard();
  if (!g.ok) return { error: "Please log in again to submit." };
  const supabase = await createClient();
  const parsed = answersSchema.safeParse(answers);
  if (parsed.success && parsed.data.length) {
    const { data: saveData, error: saveError } = await supabase.rpc("save_answers", { p_attempt: id.data, p_answers: parsed.data });
    if (saveError) {
      console.error("[submit exam save]", saveError.message);
      return { error: "Could not save your latest answers. Check your connection and try again." };
    }
    const r = saveData as { ok: boolean; reason?: string } | null;
    if (r && !r.ok && r.reason !== "time_over" && r.reason !== "submitted") {
      return { error: "Could not save your latest answers. Please try again." };
    }
  }
  const { error } = await supabase.rpc("submit_attempt", { p_attempt: id.data });
  if (error) {
    console.error("[submit exam]", error.message);
    return { error: "Could not submit. Check your connection and try again." };
  }
  redirect(`/exam/result/${id.data}`);
}

export type ViolationResult =
  | {
      ok: true;
      duplicate: boolean;
      violationCount: number;
      status: "in_progress" | "submitted" | "auto_submitted";
      autoSubmitted: boolean;
      autoSubmittedReason: string | null;
      submittedAt: string | null;
    }
  | { ok: false; reason: string };

const eventIdSchema = z.string().trim().min(8).max(100);
const eventTypeSchema = z.enum(["visibility_hidden", "window_blur"]);

/** Atomically logs a tab-switch violation, saves latest answers, and auto-submits on the 2nd switch. */
export async function recordTabViolation(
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

  const g = await guard();
  if (!g.ok) return { ok: false, reason: g.reason };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_tab_violation", {
    p_attempt: id.data,
    p_event_id: eid.data,
    p_event_type: etype.data,
    p_answers: parsed.data,
  });

  if (error) {
    console.error("[record tab violation]", error.message);
    if (/Could not find the function|does not exist/i.test(error.message)) {
      return { ok: false, reason: "unavailable" };
    }
    return { ok: false, reason: /access/i.test(error.message) ? "access" : "error" };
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

export type DemoResult = {
  correct: number;
  wrong: number;
  skipped: number;
  total_questions: number;
  score: number;
  total_marks: number;
  review: { id: string; text: string; options: { key: string; text: string }[]; selected: string | null; correct: string; is_correct: boolean | null; explanation: string | null }[];
};

/** Grades the public demo (no login, nothing stored). */
export async function gradeDemo(answers: Record<string, string>): Promise<DemoResult | { error: string }> {
  const parsed = z.record(z.uuid(), z.enum(["A", "B", "C", "D"])).safeParse(answers);
  if (!parsed.success || Object.keys(parsed.data).length > 100) return { error: "Invalid answers." };
  const env = getSupabaseEnv();
  if (!env) return { error: "Not available." };
  const supabase = createPublicClient(env.url, env.key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.rpc("grade_demo", { p_answers: parsed.data });
  if (error || !data) return { error: "Could not check your answers. Please try again." };
  return data as DemoResult;
}
