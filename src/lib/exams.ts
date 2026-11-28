import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createClient as createPublicClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/env";

/**
 * Student-side exam reads. RLS only returns published exams of batches the
 * student is actively enrolled in, and only their own attempts. Questions
 * and answers are never read here (only through the exam functions).
 */

export type StudentExam = {
  id: string;
  title: string;
  description: string | null;
  duration_minutes: number;
  marks_per_question: number;
  negative_marking: number;
  pass_mark: number;
  start_at: string | null;
  end_at: string | null;
  max_attempts: number;
  review_policy: string;
};

export type StudentAttempt = {
  id: string;
  exam_id: string;
  attempt_no: number;
  status: "in_progress" | "submitted" | "auto_submitted";
  score: number | null;
  correct_count: number | null;
  wrong_count: number | null;
  skipped_count: number | null;
  started_at: string;
  expires_at: string;
  submitted_at: string | null;
  question_order: string[];
};

export type ExamCard = StudentExam & {
  state: "live" | "upcoming" | "completed";
  attempts: StudentAttempt[];
  inProgress: StudentAttempt | null;
  best: StudentAttempt | null;
  attemptsLeft: number;
};

const EXAM_FIELDS = "id, title, description, duration_minutes, marks_per_question, negative_marking, pass_mark, start_at, end_at, max_attempts, review_policy";

export async function getMyExams(): Promise<ExamCard[]> {
  const supabase = await createClient();
  await supabase.rpc("finalize_expired_attempts"); // own attempts whose time ran out
  const [{ data: exams, error }, { data: attempts }] = await Promise.all([
    supabase.from("exams").select(EXAM_FIELDS).eq("status", "published").eq("is_public_demo", false).order("start_at", { ascending: true, nullsFirst: true }),
    supabase
      .from("attempts")
      .select("id, exam_id, attempt_no, status, score, correct_count, wrong_count, skipped_count, started_at, expires_at, submitted_at, question_order")
      .order("started_at"),
  ]);
  if (error) console.error("[my exams]", error.message);
  const now = Date.now();
  return ((exams ?? []) as StudentExam[]).map((e) => {
    const mine = ((attempts ?? []) as StudentAttempt[]).filter((a) => a.exam_id === e.id);
    const inProgress = mine.find((a) => a.status === "in_progress" && Date.parse(a.expires_at) > now) ?? null;
    const done = mine.filter((a) => a.status !== "in_progress");
    const best = done.reduce<StudentAttempt | null>((b, a) => (!b || Number(a.score) > Number(b.score) ? a : b), null);
    const attemptsLeft = Math.max(0, e.max_attempts - mine.length);
    const started = !e.start_at || Date.parse(e.start_at) <= now;
    const ended = !!e.end_at && Date.parse(e.end_at) <= now;
    const state: ExamCard["state"] = inProgress ? "live" : !started ? "upcoming" : ended || attemptsLeft === 0 ? "completed" : "live";
    return { ...e, marks_per_question: Number(e.marks_per_question), negative_marking: Number(e.negative_marking), pass_mark: Number(e.pass_mark), state, attempts: mine, inProgress, best, attemptsLeft };
  });
}

export type DemoExam = {
  id: string;
  title: string;
  description: string | null;
  duration_minutes: number;
  marks_per_question: number;
  negative_marking: number;
  questions: { id: string; text: string; options: { key: string; text: string }[] }[];
};

/** The public demo exam (no answers), cached; admin changes call updateTag("demo-exam"). */
export async function getDemoExam(): Promise<DemoExam | null> {
  "use cache";
  cacheTag("demo-exam");
  cacheLife("hours");
  const env = getSupabaseEnv();
  if (!env) return null;
  const supabase = createPublicClient(env.url, env.key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.rpc("get_demo_exam");
  if (error) {
    console.error("[demo exam]", error.message);
    return null;
  }
  const demo = data as DemoExam | null;
  return demo && demo.questions?.length ? demo : null;
}
