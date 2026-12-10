import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Admin reads for exams, questions and results (admin session + RLS). Call requireAdmin() first. */

export type AdminExam = {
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
  shuffle_questions: boolean;
  shuffle_options: boolean;
  review_policy: "after_submit" | "after_end" | "never";
  status: "draft" | "published";
  is_public_demo: boolean;
  created_at: string;
  batchIds: string[];
  batchNames: string[];
  questionCount: number;
  attemptCount: number;
};

export type AdminQuestion = {
  id: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: "A" | "B" | "C" | "D";
  explanation: string | null;
  topic: string | null;
  position: number;
};

const EXAM_FIELDS =
  "id, title, description, duration_minutes, marks_per_question, negative_marking, pass_mark, start_at, end_at, max_attempts, shuffle_questions, shuffle_options, review_policy, status, is_public_demo, created_at, exam_batches(batch_id, batches(name)), questions(count), attempts(count)";

type ExamRow = Omit<AdminExam, "batchIds" | "batchNames" | "questionCount" | "attemptCount"> & {
  exam_batches: { batch_id: string; batches: { name: string } | null }[];
  questions: { count: number }[];
  attempts: { count: number }[];
};

const toExam = (e: ExamRow): AdminExam => {
  const { exam_batches, questions, attempts, ...rest } = e;
  return {
    ...rest,
    marks_per_question: Number(rest.marks_per_question),
    negative_marking: Number(rest.negative_marking),
    pass_mark: Number(rest.pass_mark),
    batchIds: exam_batches.map((b) => b.batch_id),
    batchNames: exam_batches.map((b) => b.batches?.name ?? "").filter(Boolean),
    questionCount: questions[0]?.count ?? 0,
    attemptCount: attempts[0]?.count ?? 0,
  };
};

export async function getAdminExams({ batch, status }: { batch?: string; status?: string } = {}) {
  const supabase = await createClient();
  let q = supabase.from("exams").select(EXAM_FIELDS).order("created_at", { ascending: false }).limit(200);
  if (status === "draft" || status === "published") q = q.eq("status", status);
  const { data, error } = await q;
  if (error) console.error("[admin exams]", error.message);
  const exams = ((data ?? []) as unknown as ExamRow[]).map(toExam);
  return batch ? exams.filter((e) => e.batchIds.includes(batch)) : exams;
}

export async function getAdminExam(id: string): Promise<{ exam: AdminExam; questions: AdminQuestion[] } | null> {
  const supabase = await createClient();
  const [{ data, error }, { data: questions }] = await Promise.all([
    supabase.from("exams").select(EXAM_FIELDS).eq("id", id).maybeSingle(),
    supabase
      .from("questions")
      .select("id, question_text, option_a, option_b, option_c, option_d, correct_option, explanation, topic, position")
      .eq("exam_id", id)
      .order("position")
      .order("created_at"),
  ]);
  if (error) console.error("[admin exam]", error.message);
  if (!data) return null;
  return { exam: toExam(data as unknown as ExamRow), questions: (questions ?? []) as AdminQuestion[] };
}

export type ResultRow = {
  attemptId: string;
  profileId: string | null;
  studentId: string;
  name: string;
  batchId: string | null;
  batchName: string;
  attemptNo: number;
  score: number;
  correct: number;
  wrong: number;
  skipped: number;
  seconds: number;
  submittedAt: string | null;
  status: string;
  tabSwitchCount: number;
  autoSubmittedReason: string | null;
  rank: number;
  isGuest: boolean;
};

/** Submitted attempts of an exam (regular + shared guest), ranked by score (faster time first). */
export async function getExamResults(examId: string, batch?: string): Promise<ResultRow[]> {
  const supabase = await createClient();
  await supabase.rpc("finalize_expired_attempts"); // close attempts whose time ran out

  type Row = {
    id: string;
    profile_id: string | null;
    guest_session_id?: string | null;
    guest_name?: string | null;
    guest_roll?: string | null;
    attempt_no: number;
    score: number | null;
    correct_count: number | null;
    wrong_count: number | null;
    skipped_count: number | null;
    started_at: string;
    submitted_at: string | null;
    status: string;
    tab_switch_count?: number | null;
    auto_submitted_reason?: string | null;
    profile: { student_id: string; full_name: string; batch_id: string | null; batch: { name: string } | null } | null;
    guest?: { batch_id: string | null; batch: { name: string } | null } | null;
  };

  let res = await supabase
    .from("attempts")
    .select(
      "id, profile_id, guest_session_id, guest_name, guest_roll, attempt_no, score, correct_count, wrong_count, skipped_count, started_at, submitted_at, status, tab_switch_count, auto_submitted_reason, profile:profiles(student_id, full_name, batch_id, batch:batches(name)), guest:guest_exam_sessions(batch_id, batch:batches(name))"
    )
    .eq("exam_id", examId)
    .neq("status", "in_progress")
    .limit(5000);

  // Graceful fallback before migrations 18/19 are applied
  if (res.error && /guest_|tab_switch_count|auto_submitted_reason/.test(res.error.message)) {
    res = (await supabase
      .from("attempts")
      .select(
        "id, profile_id, attempt_no, score, correct_count, wrong_count, skipped_count, started_at, submitted_at, status, profile:profiles(student_id, full_name, batch_id, batch:batches(name))"
      )
      .eq("exam_id", examId)
      .neq("status", "in_progress")
      .limit(5000)) as unknown as typeof res;
  }

  if (res.error) console.error("[results]", res.error.message);

  const rows = ((res.data ?? []) as unknown as Row[])
    .map((a) => {
      const isGuest = !a.profile_id;
      return {
        attemptId: a.id,
        profileId: a.profile_id,
        studentId: isGuest ? (a.guest_roll || "Guest") : a.profile?.student_id ?? "—",
        name: isGuest ? a.guest_name ?? "Guest Student" : a.profile?.full_name ?? "—",
        batchId: isGuest ? a.guest?.batch_id ?? null : a.profile?.batch_id ?? null,
        batchName: isGuest ? a.guest?.batch?.name ?? "Shared Batch" : a.profile?.batch?.name ?? "—",
        attemptNo: a.attempt_no,
        score: Number(a.score ?? 0),
        correct: a.correct_count ?? 0,
        wrong: a.wrong_count ?? 0,
        skipped: a.skipped_count ?? 0,
        seconds: a.submitted_at ? Math.max(0, Math.round((Date.parse(a.submitted_at) - Date.parse(a.started_at)) / 1000)) : 0,
        submittedAt: a.submitted_at,
        status: a.status,
        tabSwitchCount: Number(a.tab_switch_count ?? 0),
        autoSubmittedReason: a.auto_submitted_reason ?? null,
        rank: 0,
        isGuest,
      };
    })
    .filter((r) => !batch || r.batchId === batch)
    .sort((a, b) => b.score - a.score || a.seconds - b.seconds);
  rows.forEach((r, i) => {
    r.rank = i > 0 && rows[i - 1].score === r.score ? rows[i - 1].rank : i + 1;
  });
  return rows;
}

export type ExamAnalytics = {
  attempts: number;
  average: number;
  highest: number;
  passRate: number;
  questions: { id: string; position: number; text: string; topic: string | null; answered: number; wrongPct: number; skippedPct: number; correct: string }[];
  topics: { topic: string; correctPct: number; questions: number }[];
};

export async function getExamAnalytics(examId: string, results: ResultRow[], passMark: number): Promise<ExamAnalytics> {
  const supabase = await createClient();
  const attemptIds = results.map((r) => r.attemptId);
  const [{ data: questions }, { data: answers }] = await Promise.all([
    supabase.from("questions").select("id, question_text, topic, correct_option, position").eq("exam_id", examId).order("position").order("created_at"),
    attemptIds.length
      ? supabase.from("attempt_answers").select("question_id, selected_option, is_correct").in("attempt_id", attemptIds.slice(0, 1000))
      : Promise.resolve({ data: [] as { question_id: string; selected_option: string | null; is_correct: boolean | null }[] }),
  ]);
  const n = results.length;
  const byQ = new Map<string, { correct: number; wrong: number }>();
  for (const a of answers ?? []) {
    if (!a.selected_option) continue;
    const s = byQ.get(a.question_id) ?? { correct: 0, wrong: 0 };
    if (a.is_correct) s.correct++;
    else s.wrong++;
    byQ.set(a.question_id, s);
  }
  const qs = (questions ?? []).map((q, i) => {
    const s = byQ.get(q.id) ?? { correct: 0, wrong: 0 };
    const answered = s.correct + s.wrong;
    return {
      id: q.id,
      position: i + 1,
      text: q.question_text,
      topic: q.topic,
      answered,
      correctCount: s.correct,
      wrongPct: n ? Math.round((s.wrong / n) * 100) : 0,
      skippedPct: n ? Math.round(((n - answered) / n) * 100) : 0,
      correct: q.correct_option,
    };
  });
  const topicMap = new Map<string, { correct: number; total: number; questions: number }>();
  for (const q of qs) {
    const key = q.topic?.trim() || "General";
    const t = topicMap.get(key) ?? { correct: 0, total: 0, questions: 0 };
    t.correct += q.correctCount;
    t.total += n;
    t.questions++;
    topicMap.set(key, t);
  }
  const scores = results.map((r) => r.score);
  return {
    attempts: n,
    average: n ? Math.round((scores.reduce((a, b) => a + b, 0) / n) * 100) / 100 : 0,
    highest: n ? Math.max(...scores) : 0,
    passRate: n ? Math.round((results.filter((r) => r.score >= passMark).length / n) * 100) : 0,
    questions: qs.map(({ correctCount: _c, ...q }) => q), // eslint-disable-line @typescript-eslint/no-unused-vars
    topics: [...topicMap.entries()]
      .map(([topic, t]) => ({ topic, questions: t.questions, correctPct: t.total ? Math.round((t.correct / t.total) * 100) : 0 }))
      .sort((a, b) => a.correctPct - b.correctPct),
  };
}

/** Bangladesh time (UTC+6, no DST) <-> <input type="datetime-local"> value. */
export function toDhakaInput(iso: string | null) {
  if (!iso) return "";
  return new Date(Date.parse(iso) + 6 * 3600_000).toISOString().slice(0, 16);
}
