"use server";

import { redirect } from "next/navigation";
import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/auth/dal";
import type { FormState } from "@/lib/auth/validation";
import { checkRows, type QuestionRow } from "@/lib/questions";

/**
 * Admin exam actions. Each verifies the admin role on the server, validates
 * with zod, and writes with the admin's session (RLS is_admin()).
 */

const DENIED: FormState = { error: "You don't have permission to do this." };
const pick = (fd: FormData, keys: string[]) => Object.fromEntries(keys.map((k) => [k, String(fd.get(k) ?? "").trim()]));
const fieldErrors = (e: z.ZodError) => z.flattenError(e).fieldErrors as Record<string, string[] | undefined>;

/** "2026-12-01T10:00" in Bangladesh time -> ISO, or null. */
const dhakaDate = z
  .string()
  .regex(/^(|\d{4}-\d{2}-\d{2}T\d{2}:\d{2})$/, "Invalid date")
  .transform((v) => (v ? new Date(`${v}:00+06:00`).toISOString() : null));

const examSchema = z
  .object({
    id: z.union([z.uuid(), z.literal("")]),
    title: z.string().min(2, "Enter a title").max(200),
    description: z.string().max(4000).transform((v) => v || null),
    durationMinutes: z.coerce.number().int().min(1, "At least 1 minute").max(600),
    marksPerQuestion: z.coerce.number().positive().max(100),
    negativeMarking: z.coerce.number().min(0).max(100),
    passMark: z.coerce.number().min(0),
    startAt: dhakaDate,
    endAt: dhakaDate,
    maxAttempts: z.coerce.number().int().min(1).max(50),
    reviewPolicy: z.enum(["after_submit", "after_end", "never"]),
    status: z.enum(["draft", "published"]),
    shuffleQuestions: z.boolean(),
    shuffleOptions: z.boolean(),
    isPublicDemo: z.boolean(),
    batchIds: z.array(z.uuid()),
  })
  .refine((d) => !d.startAt || !d.endAt || d.endAt > d.startAt, { path: ["endAt"], message: "End must be after start" })
  .refine((d) => d.isPublicDemo || d.status === "draft" || d.batchIds.length > 0, {
    path: ["batchIds"],
    message: "Choose at least one batch before publishing",
  });

export async function saveExam(_p: FormState, fd: FormData): Promise<FormState> {
  const admin = await getAdmin();
  if (!admin) return DENIED;
  const raw = pick(fd, ["id", "title", "description", "durationMinutes", "marksPerQuestion", "negativeMarking", "passMark", "startAt", "endAt", "maxAttempts", "reviewPolicy", "status"]);
  const parsed = examSchema.safeParse({
    ...raw,
    shuffleQuestions: fd.get("shuffleQuestions") === "on",
    shuffleOptions: fd.get("shuffleOptions") === "on",
    isPublicDemo: fd.get("isPublicDemo") === "on",
    batchIds: fd.getAll("batchIds").map(String),
  });
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error), values: raw };
  const d = parsed.data;
  const row = {
    title: d.title, description: d.description, duration_minutes: d.durationMinutes, marks_per_question: d.marksPerQuestion,
    negative_marking: d.negativeMarking, pass_mark: d.passMark, start_at: d.startAt, end_at: d.endAt, max_attempts: d.maxAttempts,
    review_policy: d.reviewPolicy, status: d.status, shuffle_questions: d.shuffleQuestions, shuffle_options: d.shuffleOptions,
    is_public_demo: d.isPublicDemo,
  };
  const supabase = await createClient();
  let examId = d.id;
  if (examId) {
    const { error } = await supabase.from("exams").update(row).eq("id", examId);
    if (error) return saveError(error, raw);
  } else {
    const { data, error } = await supabase.from("exams").insert({ ...row, created_by: admin.id }).select("id").single();
    if (error || !data) return saveError(error, raw);
    examId = data.id;
  }
  // Sync batches.
  await supabase.from("exam_batches").delete().eq("exam_id", examId);
  if (d.batchIds.length) {
    const { error } = await supabase.from("exam_batches").insert(d.batchIds.map((batch_id) => ({ exam_id: examId, batch_id })));
    if (error) return { error: "Exam saved, but the batches could not be saved. Try again." };
  }
  updateTag("demo-exam");
  if (!d.id) redirect(`/admin/exams/${examId}?created=1`);
  refresh();
  return { success: "Exam saved." };
}

function saveError(error: { code?: string; message: string } | null, values: Record<string, string>): FormState {
  console.error("[admin exams]", error?.message);
  if (error?.code === "23505") return { error: "Only one exam can be the public demo. Turn it off on the other exam first.", values };
  return { error: "Could not save the exam.", values };
}

const idSchema = z.object({ id: z.uuid() });

export async function duplicateExam(_p: FormState, fd: FormData): Promise<FormState> {
  const admin = await getAdmin();
  if (!admin) return DENIED;
  const parsed = idSchema.safeParse(pick(fd, ["id"]));
  if (!parsed.success) return { error: "Invalid exam." };
  const supabase = await createClient();
  const { data: exam } = await supabase.from("exams").select("*").eq("id", parsed.data.id).single();
  if (!exam) return { error: "Exam not found." };
  const { id: _id, created_at: _c, updated_at: _u, ...copy } = exam; // eslint-disable-line @typescript-eslint/no-unused-vars
  const { data: created, error } = await supabase
    .from("exams")
    .insert({ ...copy, title: `Copy of ${exam.title}`.slice(0, 200), status: "draft", is_public_demo: false, created_by: admin.id })
    .select("id")
    .single();
  if (error || !created) return { error: "Could not duplicate the exam." };
  const [{ data: batches }, { data: questions }] = await Promise.all([
    supabase.from("exam_batches").select("batch_id").eq("exam_id", exam.id),
    supabase.from("questions").select("question_text, option_a, option_b, option_c, option_d, correct_option, explanation, topic, position").eq("exam_id", exam.id),
  ]);
  if (batches?.length) await supabase.from("exam_batches").insert(batches.map((b) => ({ exam_id: created.id, batch_id: b.batch_id })));
  if (questions?.length) await supabase.from("questions").insert(questions.map((q) => ({ ...q, exam_id: created.id })));
  redirect(`/admin/exams/${created.id}?duplicated=1`);
}

export async function deleteExam(_p: FormState, fd: FormData): Promise<FormState> {
  if (!(await getAdmin())) return DENIED;
  const parsed = idSchema.safeParse(pick(fd, ["id"]));
  if (!parsed.success) return { error: "Invalid exam." };
  const supabase = await createClient();
  const { error } = await supabase.from("exams").delete().eq("id", parsed.data.id);
  if (error) return { error: "Could not delete the exam." };
  updateTag("demo-exam");
  if (fd.get("stay") === "1") {
    refresh();
    return { success: "Exam deleted." };
  }
  redirect("/admin/exams?deleted=1");
}

// ---------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------
const questionSchema = z.object({
  examId: z.uuid(),
  id: z.union([z.uuid(), z.literal("")]),
  question: z.string().min(1, "Enter the question").max(4000),
  option_a: z.string().min(1, "Required").max(1000),
  option_b: z.string().min(1, "Required").max(1000),
  option_c: z.string().min(1, "Required").max(1000),
  option_d: z.string().min(1, "Required").max(1000),
  answer: z.enum(["A", "B", "C", "D"], "Choose the correct option"),
  explanation: z.string().max(4000).transform((v) => v || null),
  topic: z.string().max(120).transform((v) => v || null),
});

export async function saveQuestion(_p: FormState, fd: FormData): Promise<FormState> {
  if (!(await getAdmin())) return DENIED;
  const raw = Object.fromEntries(
    ["examId", "id", "question", "option_a", "option_b", "option_c", "option_d", "answer", "explanation", "topic"].map((k) => [
      k,
      String(fd.get(k) ?? "").normalize("NFC").trim(),
    ])
  );
  const parsed = questionSchema.safeParse(raw);
  if (!parsed.success) return { error: "Please fill in every option and choose the answer.", fieldErrors: fieldErrors(parsed.error), values: raw };
  const d = parsed.data;
  const row = {
    question_text: d.question, option_a: d.option_a, option_b: d.option_b, option_c: d.option_c, option_d: d.option_d,
    correct_option: d.answer, explanation: d.explanation, topic: d.topic,
  };
  const supabase = await createClient();
  if (d.id) {
    const { error } = await supabase.from("questions").update(row).eq("id", d.id).eq("exam_id", d.examId);
    if (error) return { error: "Could not save the question.", values: raw };
  } else {
    const { data: last } = await supabase.from("questions").select("position").eq("exam_id", d.examId).order("position", { ascending: false }).limit(1).maybeSingle();
    const { error } = await supabase.from("questions").insert({ ...row, exam_id: d.examId, position: (last?.position ?? 0) + 1 });
    if (error) return { error: "Could not add the question.", values: raw };
  }
  updateTag("demo-exam");
  refresh();
  return { success: d.id ? "Question updated." : "Question added." };
}

export async function deleteQuestion(_p: FormState, fd: FormData): Promise<FormState> {
  if (!(await getAdmin())) return DENIED;
  const parsed = idSchema.safeParse(pick(fd, ["id"]));
  if (!parsed.success) return { error: "Invalid question." };
  const supabase = await createClient();
  const { error } = await supabase.from("questions").delete().eq("id", parsed.data.id);
  if (error) return { error: "Could not delete the question." };
  updateTag("demo-exam");
  refresh();
  return { success: "Question deleted." };
}

/** Moves a question up or down by swapping positions (renumbers the exam 1..n first). */
export async function moveQuestion(_p: FormState, fd: FormData): Promise<FormState> {
  if (!(await getAdmin())) return DENIED;
  const parsed = z.object({ id: z.uuid(), examId: z.uuid(), dir: z.enum(["up", "down"]) }).safeParse(pick(fd, ["id", "examId", "dir"]));
  if (!parsed.success) return { error: "Invalid input." };
  const supabase = await createClient();
  const { data: qs } = await supabase.from("questions").select("id").eq("exam_id", parsed.data.examId).order("position").order("created_at");
  const ids = (qs ?? []).map((q) => q.id);
  const i = ids.indexOf(parsed.data.id);
  const j = parsed.data.dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return {};
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await Promise.all(ids.map((id, idx) => supabase.from("questions").update({ position: idx + 1 }).eq("id", id)));
  refresh();
  return {};
}

/**
 * Bulk import (from the CSV/XLSX/paste preview). The server validates
 * every row again and inserts only valid ones.
 */
export async function importQuestions(examId: string, rows: QuestionRow[]): Promise<FormState & { imported?: number }> {
  if (!(await getAdmin())) return DENIED;
  if (!z.uuid().safeParse(examId).success || !Array.isArray(rows) || rows.length > 1000) return { error: "Invalid import." };
  const supabase = await createClient();
  const { data: existing } = await supabase.from("questions").select("question_text, position").eq("exam_id", examId);
  const checked = checkRows(
    rows.map((r) => ({
      question: String(r.question ?? ""), option_a: String(r.option_a ?? ""), option_b: String(r.option_b ?? ""),
      option_c: String(r.option_c ?? ""), option_d: String(r.option_d ?? ""), answer: String(r.answer ?? ""),
      explanation: String(r.explanation ?? ""), topic: String(r.topic ?? ""),
    })),
    (existing ?? []).map((q) => q.question_text)
  );
  const valid = checked.filter((c) => c.errors.length === 0);
  if (!valid.length) return { error: "No valid rows to import." };
  const start = Math.max(0, ...(existing ?? []).map((q) => q.position)) + 1;
  const { error } = await supabase.from("questions").insert(
    valid.map(({ row }, i) => ({
      exam_id: examId, question_text: row.question, option_a: row.option_a, option_b: row.option_b, option_c: row.option_c,
      option_d: row.option_d, correct_option: row.answer, explanation: row.explanation || null, topic: row.topic || null,
      position: start + i,
    }))
  );
  if (error) {
    console.error("[import questions]", error.message);
    return { error: "Could not import the questions." };
  }
  updateTag("demo-exam");
  refresh();
  const skipped = checked.length - valid.length;
  return { success: `Imported ${valid.length} question${valid.length === 1 ? "" : "s"}${skipped ? `, skipped ${skipped} invalid` : ""}.`, imported: valid.length };
}

// ---------------------------------------------------------------------
// One step: CSV/XLSX/paste -> a ready exam (settings + questions)
// ---------------------------------------------------------------------
const quickSchema = z.object({
  title: z.string().trim().min(2, "Enter a title").max(200),
  durationMinutes: z.coerce.number().int().min(1).max(600),
  negativeMarking: z.coerce.number().min(0).max(100),
  batchIds: z.array(z.uuid()).min(1, "Choose at least one batch"),
  publish: z.boolean(),
});

export async function createExamFromRows(
  meta: { title: string; durationMinutes: number; negativeMarking: number; batchIds: string[]; publish: boolean },
  rows: QuestionRow[]
): Promise<FormState & { examId?: string }> {
  const admin = await getAdmin();
  if (!admin) return DENIED;
  const m = quickSchema.safeParse(meta);
  if (!m.success) return { error: m.error.issues[0].message };
  if (!Array.isArray(rows) || rows.length > 1000) return { error: "Invalid questions." };
  const valid = checkRows(rows.map((r) => ({
    question: String(r.question ?? ""), option_a: String(r.option_a ?? ""), option_b: String(r.option_b ?? ""),
    option_c: String(r.option_c ?? ""), option_d: String(r.option_d ?? ""), answer: String(r.answer ?? ""),
    explanation: String(r.explanation ?? ""), topic: String(r.topic ?? ""),
  }))).filter((c) => c.errors.length === 0);
  if (!valid.length) return { error: "No valid questions in the file." };

  const supabase = await createClient();
  const { data: exam, error } = await supabase
    .from("exams")
    .insert({
      title: m.data.title, duration_minutes: m.data.durationMinutes, negative_marking: m.data.negativeMarking,
      marks_per_question: 1, status: m.data.publish ? "published" : "draft", shuffle_questions: true, created_by: admin.id,
    })
    .select("id")
    .single();
  if (error || !exam) return { error: "Could not create the exam." };
  const [b, q] = await Promise.all([
    supabase.from("exam_batches").insert(m.data.batchIds.map((batch_id) => ({ exam_id: exam.id, batch_id }))),
    supabase.from("questions").insert(valid.map(({ row }, i) => ({
      exam_id: exam.id, question_text: row.question, option_a: row.option_a, option_b: row.option_b, option_c: row.option_c,
      option_d: row.option_d, correct_option: row.answer, explanation: row.explanation || null, topic: row.topic || null, position: i + 1,
    }))),
  ]);
  if (b.error || q.error) {
    await supabase.from("exams").delete().eq("id", exam.id);
    return { error: "Could not save the questions. Nothing was created." };
  }
  refresh();
  return { success: `Exam created with ${valid.length} questions${m.data.publish ? " and published" : ""}.`, examId: exam.id };
}

/** One-click publish (needs at least one batch and one question). */
export async function publishExam(_p: FormState, fd: FormData): Promise<FormState> {
  if (!(await getAdmin())) return DENIED;
  const parsed = idSchema.safeParse(pick(fd, ["id"]));
  if (!parsed.success) return { error: "Invalid exam." };
  const supabase = await createClient();
  const [{ count: batches }, { count: questions }] = await Promise.all([
    supabase.from("exam_batches").select("batch_id", { count: "exact", head: true }).eq("exam_id", parsed.data.id),
    supabase.from("questions").select("id", { count: "exact", head: true }).eq("exam_id", parsed.data.id),
  ]);
  if (!batches) return { error: "Tick at least one batch in Exam settings first." };
  if (!questions) return { error: "Add questions first." };
  const { error } = await supabase.from("exams").update({ status: "published" }).eq("id", parsed.data.id);
  if (error) return { error: "Could not publish the exam." };
  updateTag("demo-exam");
  refresh();
  return { success: "Exam published. Students can see it now." };
}
