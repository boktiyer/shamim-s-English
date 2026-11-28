import "server-only";
import { createClient } from "@/lib/supabase/server";

/**
 * Admin read queries for students, registrations, batches and the
 * dashboard. They run with the admin's own session (RLS is_admin()).
 * Pages must call requireAdmin() first.
 */

export const PAGE_SIZE = 20;

/** Removes characters with meaning in PostgREST filter syntax. */
export const cleanSearch = (q?: string) => q?.replace(/[,()*%\\:]/g, " ").trim() || undefined;

function logError(where: string, error: { message: string } | null) {
  if (error) console.error(`[admin] ${where}:`, error.message);
}

export type AdminBatch = {
  id: string;
  name: string;
  slug: string;
  category: string | null;
  id_prefix: string;
  id_digits: number;
  next_serial: number;
  status: "active" | "archived";
  start_date: string | null;
  end_date: string | null;
  course_id: string | null;
  activeStudents: number;
};

export async function getAdminBatches(): Promise<AdminBatch[]> {
  const supabase = await createClient();
  const [{ data, error }, { data: enr }] = await Promise.all([
    supabase.from("batches").select("id, name, slug, category, id_prefix, id_digits, next_serial, status, start_date, end_date, course_id").order("created_at"),
    supabase.from("batch_enrollments").select("batch_id").eq("status", "active"),
  ]);
  logError("batches", error);
  const counts = new Map<string, number>();
  for (const e of enr ?? []) counts.set(e.batch_id, (counts.get(e.batch_id) ?? 0) + 1);
  return (data ?? []).map((b) => ({ ...b, activeStudents: counts.get(b.id) ?? 0 })) as AdminBatch[];
}

export const batchOptions = (batches: { id: string; name: string }[]) => batches.map((b) => ({ value: b.id, label: b.name }));

export type AdminStudentRow = {
  id: string;
  student_id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  contact_email: string | null;
  college: string | null;
  account_status: "pending" | "active" | "suspended";
  must_change_password: boolean;
  last_login_at: string | null;
  locked_until: string | null;
  created_at: string;
  batch: { name: string } | null;
};

export async function getStudentsPage({ q, batch, status, page }: { q?: string; batch?: string; status?: string; page: number }) {
  const supabase = await createClient();
  let query = supabase
    .from("profiles")
    .select(
      "id, student_id, full_name, phone, email, contact_email, college, account_status, must_change_password, last_login_at, locked_until, created_at, batch:batches(name)",
      { count: "exact" }
    )
    .eq("role", "student")
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const term = cleanSearch(q);
  if (term) query = query.or(`full_name.ilike.%${term}%,student_id.ilike.%${term}%,phone.ilike.%${term}%,contact_email.ilike.%${term}%,email.ilike.%${term}%`);
  if (batch) query = query.eq("batch_id", batch);
  if (status === "active" || status === "suspended") query = query.eq("account_status", status);
  const { data, count, error } = await query;
  logError("students", error);
  return { rows: (data ?? []) as unknown as AdminStudentRow[], total: count ?? 0 };
}

export type RegistrationRow = {
  id: string;
  full_name: string;
  phone: string;
  email: string | null;
  college: string | null;
  payment_method: string | null;
  transaction_id: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  reviewed_at: string | null;
  batch: { id: string; name: string } | null;
  profile: { student_id: string } | null;
};

export async function getRegistrations({ q, batch, status = "pending", page }: { q?: string; batch?: string; status?: string; page: number }) {
  const supabase = await createClient();
  let query = supabase
    .from("registration_requests")
    .select("id, full_name, phone, email, college, payment_method, transaction_id, status, created_at, reviewed_at, batch:batches(id, name), profile:profiles!registration_requests_profile_id_fkey(student_id)", { count: "exact" })
    .order("created_at", { ascending: status !== "pending" ? false : true })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (status === "pending" || status === "approved" || status === "rejected") query = query.eq("status", status);
  if (batch) query = query.eq("batch_id", batch);
  const term = cleanSearch(q);
  if (term) query = query.or(`full_name.ilike.%${term}%,phone.ilike.%${term}%,transaction_id.ilike.%${term}%`);
  const { data, count, error } = await query;
  logError("registrations", error);
  return { rows: (data ?? []) as unknown as RegistrationRow[], total: count ?? 0 };
}

/** Start of today in Bangladesh time, as an ISO string. */
function startOfTodayDhaka() {
  const now = new Date();
  const dhaka = new Date(now.getTime() + 6 * 3600_000);
  dhaka.setUTCHours(0, 0, 0, 0);
  return new Date(dhaka.getTime() - 6 * 3600_000).toISOString();
}

export async function getDashboardData() {
  const supabase = await createClient();
  const nowIso = new Date().toISOString();
  const head = { count: "exact" as const, head: true };
  const [students, pendingRequests, pendingPayments, activeExams, attemptsToday, recent, upcoming] = await Promise.all([
    supabase.from("profiles").select("id", head).eq("role", "student"),
    supabase.from("registration_requests").select("id", head).eq("status", "pending"),
    supabase.from("payments").select("id", head).eq("status", "pending").or("method.neq.sslcommerz,gateway_status.eq.HIGH_RISK"),
    supabase
      .from("exams")
      .select("id", head)
      .eq("status", "published")
      .eq("is_public_demo", false)
      .or(`start_at.is.null,start_at.lte.${nowIso}`)
      .or(`end_at.is.null,end_at.gt.${nowIso}`),
    supabase.from("attempts").select("id", head).gte("started_at", startOfTodayDhaka()),
    supabase
      .from("registration_requests")
      .select("id, full_name, phone, created_at, batch:batches(name)")
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("exams")
      .select("id, title, start_at, end_at, status")
      .eq("is_public_demo", false)
      .gt("start_at", nowIso)
      .order("start_at")
      .limit(5),
  ]);
  logError("dashboard", students.error ?? pendingRequests.error ?? activeExams.error ?? attemptsToday.error);
  return {
    students: students.count ?? 0,
    pendingRequests: pendingRequests.count ?? 0,
    pendingPayments: pendingPayments.count ?? 0,
    activeExams: activeExams.count ?? 0,
    attemptsToday: attemptsToday.count ?? 0,
    recent: (recent.data ?? []) as unknown as { id: string; full_name: string; phone: string; created_at: string; batch: { name: string } | null }[],
    upcoming: (upcoming.data ?? []) as { id: string; title: string; start_at: string | null; end_at: string | null; status: string }[],
  };
}
