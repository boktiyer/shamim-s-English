import "server-only";
import { cookies, headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  hashSessionToken,
  hashSharedPassword,
  signStepToken,
  verifyStepToken,
} from "./shared-exam-crypto";

/**
 * Server-only data access, cookie session management, and rate-limiting for
 * the Shared Batch Examination Login System.
 */

export const GUEST_STEP_COOKIE = "se_guest_step";
export const GUEST_SESSION_COOKIE = "se_guest_exam";

const SESSION_TTL_HOURS = 12;

export function getStepSecret(): string {
  return (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.GUEST_SESSION_SECRET ||
    "dev-shared-exam-step-secret"
  );
}

let dummyHashCache: string | null = null;
export function getDummyPasswordHash(): string {
  if (!dummyHashCache) dummyHashCache = hashSharedPassword("shamims-english-dummy-timing");
  return dummyHashCache;
}

export function isMissingSharedTable(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  if (err.code === "42P01" || err.code === "PGRST205") return true;
  const m = err.message ?? "";
  return m.includes("shared_exam_access") || m.includes("guest_exam_sessions");
}

// ---------------------------------------------------------------------
// In-memory brute-force rate limiter for shared login attempts
// ---------------------------------------------------------------------
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 15;
const loginFailures = new Map<string, { count: number; resetAt: number }>();

export async function loginRateLimitKey(username: string): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || h.get("x-real-ip") || "unknown";
  return `${username.toLowerCase()}@${ip}`;
}

export function isRateLimited(key: string): boolean {
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry) return false;
  if (now > entry.resetAt) {
    loginFailures.delete(key);
    return false;
  }
  return entry.count >= MAX_FAILURES;
}

export function recordLoginFailure(key: string): void {
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry || now > entry.resetAt) {
    loginFailures.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count++;
  }
}

export function clearLoginFailures(key: string): void {
  loginFailures.delete(key);
}

// ---------------------------------------------------------------------
// Cookie helpers (HttpOnly, SameSite=Lax, Secure in production)
// ---------------------------------------------------------------------
function cookieOpts(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

export async function setStepCookie(accessId: string): Promise<void> {
  const store = await cookies();
  store.set(GUEST_STEP_COOKIE, signStepToken(accessId, getStepSecret()), cookieOpts(15 * 60));
}

export async function readStepCookie(): Promise<{ accessId: string } | null> {
  const store = await cookies();
  const raw = store.get(GUEST_STEP_COOKIE)?.value;
  if (!raw) return null;
  return verifyStepToken(raw, getStepSecret());
}

export async function clearStepCookie(): Promise<void> {
  const store = await cookies();
  store.delete(GUEST_STEP_COOKIE);
}

export async function setGuestSessionCookie(rawToken: string): Promise<void> {
  const store = await cookies();
  store.set(GUEST_SESSION_COOKIE, rawToken, cookieOpts(SESSION_TTL_HOURS * 3600));
}

export async function clearGuestSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(GUEST_SESSION_COOKIE);
}

// ---------------------------------------------------------------------
// Active Guest Session resolution
// ---------------------------------------------------------------------
export type ActiveGuestSession = {
  id: string;
  accessId: string;
  accessLabel: string;
  studentName: string;
  studentRoll: string | null;
  batchId: string | null;
  batchName: string | null;
  attemptLimit: number;
  expiresAt: string;
};

export async function getActiveGuestSession(): Promise<ActiveGuestSession | null> {
  const store = await cookies();
  const raw = store.get(GUEST_SESSION_COOKIE)?.value;
  if (!raw) return null;

  const admin = createAdminClient();
  if (!admin) return null;

  const tokenHash = hashSessionToken(raw);
  const { data, error } = await admin
    .from("guest_exam_sessions")
    .select(`
      id, access_id, student_name, student_roll, batch_id, expires_at, revoked_at,
      batch:batches(name),
      access:shared_exam_access(id, label, is_enabled, attempt_limit, expires_at, batch_id)
    `)
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (error || !data) return null;

  const now = Date.now();
  if (data.revoked_at || Date.parse(data.expires_at) <= now) return null;

  const accessRaw = Array.isArray(data.access) ? data.access[0] : data.access;
  if (!accessRaw || !accessRaw.is_enabled) return null;
  if (accessRaw.expires_at && Date.parse(accessRaw.expires_at) <= now) return null;

  const batchRaw = Array.isArray(data.batch) ? data.batch[0] : data.batch;

  return {
    id: String(data.id),
    accessId: String(data.access_id),
    accessLabel: String(accessRaw.label),
    studentName: String(data.student_name),
    studentRoll: data.student_roll ? String(data.student_roll) : null,
    batchId: data.batch_id ? String(data.batch_id) : accessRaw.batch_id ? String(accessRaw.batch_id) : null,
    batchName: batchRaw?.name ? String(batchRaw.name) : null,
    attemptLimit: Number(accessRaw.attempt_limit ?? 1),
    expiresAt: String(data.expires_at),
  };
}

// ---------------------------------------------------------------------
// Available Exams for Guest Session
// ---------------------------------------------------------------------
export type GuestExamCard = {
  id: string;
  title: string;
  description: string | null;
  duration_minutes: number;
  marks_per_question: number;
  negative_marking: number;
  pass_mark: number;
  start_at: string | null;
  end_at: string | null;
  questionCount: number;
  totalMarks: number;
  maxAttempts: number;
  attemptsUsed: number;
  attemptsLeft: number;
  state: "live" | "upcoming" | "ended";
  inProgressId: string | null;
  latestResult: { id: string; score: number; status: string } | null;
};

export async function getGuestExams(session: ActiveGuestSession): Promise<GuestExamCard[]> {
  const admin = createAdminClient();
  if (!admin) return [];

  // Auto-close any expired attempts for this guest
  await admin.rpc("finalize_expired_attempts");

  const [{ data: explicitRows }, { data: batchRows }, { data: attempts }] = await Promise.all([
    admin.from("shared_exam_access_exams").select("exam_id").eq("access_id", session.accessId),
    session.batchId
      ? admin.from("exam_batches").select("exam_id").eq("batch_id", session.batchId)
      : Promise.resolve({ data: [] as { exam_id: string }[] }),
    admin
      .from("attempts")
      .select("id, exam_id, status, score, expires_at, started_at")
      .eq("guest_session_id", session.id)
      .order("started_at", { ascending: false }),
  ]);

  const allowedIds = (explicitRows?.length ? explicitRows : batchRows ?? []).map((r) => String(r.exam_id));
  if (!allowedIds.length) return [];

  const { data: exams, error } = await admin
    .from("exams")
    .select(
      "id, title, description, duration_minutes, marks_per_question, negative_marking, pass_mark, start_at, end_at, max_attempts, questions(count)"
    )
    .in("id", allowedIds)
    .eq("status", "published")
    .order("start_at", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false });

  if (error || !exams) return [];

  const now = Date.now();
  const byExam = new Map<string, typeof attempts>();
  for (const a of attempts ?? []) {
    const list = byExam.get(a.exam_id) ?? [];
    list.push(a);
    byExam.set(a.exam_id, list);
  }

  return exams.map((e) => {
    const qCount = ((e.questions as unknown as { count: number }[]) ?? [])[0]?.count ?? 0;
    const marks = Number(e.marks_per_question);
    const list = byExam.get(e.id) ?? [];
    const running = list.find((a) => a.status === "in_progress" && Date.parse(a.expires_at) > now);
    const submitted = list.find((a) => a.status !== "in_progress");
    const maxAttempts = Math.min(Number(e.max_attempts), session.attemptLimit);
    const used = list.length;
    const state: GuestExamCard["state"] =
      e.start_at && now < Date.parse(e.start_at)
        ? "upcoming"
        : e.end_at && now >= Date.parse(e.end_at)
          ? "ended"
          : "live";

    return {
      id: e.id,
      title: e.title,
      description: e.description,
      duration_minutes: e.duration_minutes,
      marks_per_question: marks,
      negative_marking: Number(e.negative_marking),
      pass_mark: Number(e.pass_mark),
      start_at: e.start_at,
      end_at: e.end_at,
      questionCount: qCount,
      totalMarks: qCount * marks,
      maxAttempts,
      attemptsUsed: used,
      attemptsLeft: Math.max(maxAttempts - used, 0),
      state,
      inProgressId: running?.id ?? null,
      latestResult: submitted
        ? { id: submitted.id, score: Number(submitted.score ?? 0), status: submitted.status }
        : null,
    };
  });
}

// ---------------------------------------------------------------------
// Admin queries for Shared Exam Access & Guest Attempts
// ---------------------------------------------------------------------
export type SharedAccessRow = {
  id: string;
  label: string;
  username: string;
  is_enabled: boolean;
  batch_id: string | null;
  batchName: string | null;
  attempt_limit: number;
  expires_at: string | null;
  isExpired: boolean;
  created_at: string;
  examIds: string[];
  examTitles: string[];
  sessionCount: number;
  attemptCount: number;
};

export type GuestAttemptRow = {
  attemptId: string;
  examId: string;
  examTitle: string;
  accessId: string | null;
  accessLabel: string;
  batchName: string;
  studentName: string;
  studentRoll: string;
  attemptNo: number;
  score: number | null;
  totalMarks: number;
  correct: number;
  wrong: number;
  skipped: number;
  startedAt: string;
  submittedAt: string | null;
  status: string;
  tabSwitchCount: number;
  autoSubmittedReason: string | null;
};

export async function getSharedExamAccessList(): Promise<{
  items: SharedAccessRow[];
  missingTable: boolean;
}> {
  const supabase = await createClient();
  const [{ data, error }, { data: sessions }, { data: attempts }] = await Promise.all([
    supabase
      .from("shared_exam_access")
      .select(`
        id, label, username, is_enabled, batch_id, attempt_limit, expires_at, created_at,
        batch:batches(name),
        exams:shared_exam_access_exams(exam_id, exam:exams(title))
      `)
      .order("created_at", { ascending: false }),
    supabase.from("guest_exam_sessions").select("access_id"),
    supabase.from("attempts").select("shared_access_id").not("shared_access_id", "is", null),
  ]);

  if (error) {
    if (isMissingSharedTable(error)) return { items: [], missingTable: true };
    console.error("[shared-exam] list:", error.message);
    return { items: [], missingTable: false };
  }

  const sessCounts = new Map<string, number>();
  for (const s of sessions ?? []) {
    sessCounts.set(s.access_id, (sessCounts.get(s.access_id) ?? 0) + 1);
  }
  const attCounts = new Map<string, number>();
  for (const a of attempts ?? []) {
    if (a.shared_access_id) attCounts.set(a.shared_access_id, (attCounts.get(a.shared_access_id) ?? 0) + 1);
  }

  const items: SharedAccessRow[] = (data ?? []).map((row) => {
    const batch = Array.isArray(row.batch) ? row.batch[0] : row.batch;
    const links = (Array.isArray(row.exams) ? row.exams : []) as {
      exam_id: string;
      exam: { title: string } | { title: string }[] | null;
    }[];
    return {
      id: row.id,
      label: row.label,
      username: row.username,
      is_enabled: row.is_enabled,
      batch_id: row.batch_id,
      batchName: (batch as { name?: string } | null)?.name ?? null,
      attempt_limit: Number(row.attempt_limit),
      expires_at: row.expires_at,
      isExpired: Boolean(row.expires_at && Date.parse(row.expires_at) <= Date.now()),
      created_at: row.created_at,
      examIds: links.map((l) => l.exam_id),
      examTitles: links
        .map((l) => (Array.isArray(l.exam) ? l.exam[0]?.title : l.exam?.title) ?? "")
        .filter(Boolean),
      sessionCount: sessCounts.get(row.id) ?? 0,
      attemptCount: attCounts.get(row.id) ?? 0,
    };
  });

  return { items, missingTable: false };
}

export async function getStepAccessInfo(accessId: string): Promise<{ label: string } | null> {
  const admin = createAdminClient();
  if (!admin) return null;
  const { data: access } = await admin
    .from("shared_exam_access")
    .select("label, is_enabled, expires_at")
    .eq("id", accessId)
    .maybeSingle();
  if (!access || !access.is_enabled || (access.expires_at && Date.parse(access.expires_at) <= Date.now())) {
    return null;
  }
  return { label: access.label };
}

export async function getSharedExamAttempts(filters: {
  accessId?: string;
  examId?: string;
} = {}): Promise<{ attempts: GuestAttemptRow[]; missingTable: boolean }> {
  const supabase = await createClient();
  await supabase.rpc("finalize_expired_attempts");

  const buildQuery = (withViolations: boolean) => {
    const cols = withViolations
      ? `id, exam_id, shared_access_id, guest_name, guest_roll, attempt_no,
         score, correct_count, wrong_count, skipped_count, started_at, submitted_at, status, question_order,
         tab_switch_count, auto_submitted_reason,
         exam:exams(title, marks_per_question),
         access:shared_exam_access(label, batch:batches(name)),
         session:guest_exam_sessions(batch:batches(name))`
      : `id, exam_id, shared_access_id, guest_name, guest_roll, attempt_no,
         score, correct_count, wrong_count, skipped_count, started_at, submitted_at, status, question_order,
         exam:exams(title, marks_per_question),
         access:shared_exam_access(label, batch:batches(name)),
         session:guest_exam_sessions(batch:batches(name))`;

    let q = supabase
      .from("attempts")
      .select(cols)
      .not("guest_session_id", "is", null)
      .order("started_at", { ascending: false })
      .limit(500);

    if (filters.accessId) q = q.eq("shared_access_id", filters.accessId);
    if (filters.examId) q = q.eq("exam_id", filters.examId);
    return q;
  };

  let { data, error } = await buildQuery(true);
  if (error && /tab_switch_count|auto_submitted_reason/.test(error.message)) {
    const fallback = await buildQuery(false);
    data = fallback.data;
    error = fallback.error;
  }

  if (error) {
    if (isMissingSharedTable(error)) return { attempts: [], missingTable: true };
    console.error("[shared-exam] attempts:", error.message);
    return { attempts: [], missingTable: false };
  }

  type AttemptSelectRow = {
    id: string;
    exam_id: string;
    shared_access_id: string | null;
    guest_name: string | null;
    guest_roll: string | null;
    attempt_no: number;
    score: number | null;
    correct_count: number | null;
    wrong_count: number | null;
    skipped_count: number | null;
    started_at: string;
    submitted_at: string | null;
    status: string;
    question_order: unknown;
    tab_switch_count?: number | null;
    auto_submitted_reason?: string | null;
    exam: unknown;
    access: unknown;
    session: unknown;
  };

  const attempts: GuestAttemptRow[] = ((data ?? []) as unknown as AttemptSelectRow[]).map((a) => {
    const exam = (Array.isArray(a.exam) ? a.exam[0] : a.exam) as { title?: string; marks_per_question?: number } | null;
    const access = (Array.isArray(a.access) ? a.access[0] : a.access) as {
      label?: string;
      batch?: { name?: string } | { name?: string }[] | null;
    } | null;
    const session = (Array.isArray(a.session) ? a.session[0] : a.session) as {
      batch?: { name?: string } | { name?: string }[] | null;
    } | null;
    const sBatch = session?.batch ? (Array.isArray(session.batch) ? session.batch[0] : session.batch) : null;
    const aBatch = access?.batch ? (Array.isArray(access.batch) ? access.batch[0] : access.batch) : null;
    const totalQ = Array.isArray(a.question_order) ? a.question_order.length : 0;
    const marksPerQ = Number(exam?.marks_per_question ?? 1);

    return {
      attemptId: a.id,
      examId: a.exam_id,
      examTitle: exam?.title ?? "Deleted exam",
      accessId: a.shared_access_id,
      accessLabel: access?.label ?? "Shared Login",
      batchName: sBatch?.name ?? aBatch?.name ?? "—",
      studentName: a.guest_name ?? "Guest Student",
      studentRoll: a.guest_roll ?? "—",
      attemptNo: a.attempt_no,
      score: a.score !== null && a.score !== undefined ? Number(a.score) : null,
      totalMarks: totalQ * marksPerQ,
      correct: a.correct_count ?? 0,
      wrong: a.wrong_count ?? 0,
      skipped: a.skipped_count ?? 0,
      startedAt: a.started_at,
      submittedAt: a.submitted_at,
      status: a.status,
      tabSwitchCount: Number(a.tab_switch_count ?? 0),
      autoSubmittedReason: a.auto_submitted_reason ?? null,
    };
  });

  return { attempts, missingTable: false };
}
