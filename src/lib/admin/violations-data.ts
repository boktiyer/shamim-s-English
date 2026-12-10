import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Admin reader for exam tab-switch violations. Call requireAdmin() first. */

export type ViolationEventItem = {
  id: string;
  eventType: string;
  violationNumber: number;
  actionTaken: string;
  createdAt: string;
};

export type ViolationRecordRow = {
  attemptId: string;
  examId: string;
  examTitle: string;
  studentName: string;
  studentIdentifier: string;
  isGuest: boolean;
  tabSwitchCount: number;
  status: string;
  autoSubmittedReason: string | null;
  startedAt: string;
  submittedAt: string | null;
  lastViolationAt: string | null;
  events: ViolationEventItem[];
};

export type ViolationDashboardData = {
  missingMigration: boolean;
  rows: ViolationRecordRow[];
  exams: { value: string; label: string }[];
  stats: {
    totalViolations: number;
    flaggedAttempts: number;
    warnedOnly: number;
    autoSubmitted: number;
  };
};

function isMissingViolationSchema(err: { code?: string; message?: string } | null | undefined) {
  if (!err) return false;
  return (
    err.code === "42703" ||
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    /tab_switch_count|auto_submitted_reason|exam_violations|last_violation_at/i.test(err.message ?? "")
  );
}

export async function getAdminViolationData(filters: {
  examId?: string;
  status?: string;
  q?: string;
} = {}): Promise<ViolationDashboardData> {
  const supabase = await createClient();
  await supabase.rpc("finalize_expired_attempts");

  type AttemptRow = {
    id: string;
    exam_id: string;
    profile_id: string | null;
    guest_name: string | null;
    guest_roll: string | null;
    status: string;
    tab_switch_count: number;
    auto_submitted_reason: string | null;
    started_at: string;
    submitted_at: string | null;
    last_violation_at: string | null;
    exam: { id: string; title: string } | { id: string; title: string }[] | null;
    profile: { full_name: string; student_id: string } | { full_name: string; student_id: string }[] | null;
  };

  const { data: attemptRows, error } = await supabase
    .from("attempts")
    .select(`
      id, exam_id, profile_id, guest_name, guest_roll, status,
      tab_switch_count, auto_submitted_reason, started_at, submitted_at, last_violation_at,
      exam:exams(id, title),
      profile:profiles(full_name, student_id)
    `)
    .gt("tab_switch_count", 0)
    .order("last_violation_at", { ascending: false, nullsFirst: false })
    .order("started_at", { ascending: false })
    .limit(250);

  if (error) {
    if (isMissingViolationSchema(error)) {
      return {
        missingMigration: true,
        rows: [],
        exams: [],
        stats: { totalViolations: 0, flaggedAttempts: 0, warnedOnly: 0, autoSubmitted: 0 },
      };
    }
    console.error("[admin violations]", error.message);
    return {
      missingMigration: false,
      rows: [],
      exams: [],
      stats: { totalViolations: 0, flaggedAttempts: 0, warnedOnly: 0, autoSubmitted: 0 },
    };
  }

  const typed = (attemptRows ?? []) as unknown as AttemptRow[];
  const attemptIds = typed.map((a) => a.id);

  const eventsByAttempt = new Map<string, ViolationEventItem[]>();
  if (attemptIds.length > 0) {
    const { data: events, error: evErr } = await supabase
      .from("exam_violations")
      .select("id, attempt_id, event_type, violation_number, action_taken, created_at")
      .in("attempt_id", attemptIds)
      .order("created_at", { ascending: true });

    if (evErr && isMissingViolationSchema(evErr)) {
      return {
        missingMigration: true,
        rows: [],
        exams: [],
        stats: { totalViolations: 0, flaggedAttempts: 0, warnedOnly: 0, autoSubmitted: 0 },
      };
    }

    for (const ev of events ?? []) {
      const list = eventsByAttempt.get(ev.attempt_id) ?? [];
      list.push({
        id: ev.id,
        eventType: ev.event_type,
        violationNumber: Number(ev.violation_number),
        actionTaken: ev.action_taken,
        createdAt: ev.created_at,
      });
      eventsByAttempt.set(ev.attempt_id, list);
    }
  }

  const allRows: ViolationRecordRow[] = typed.map((a) => {
    const exam = Array.isArray(a.exam) ? a.exam[0] : a.exam;
    const profile = Array.isArray(a.profile) ? a.profile[0] : a.profile;
    const isGuest = !a.profile_id;
    return {
      attemptId: a.id,
      examId: a.exam_id,
      examTitle: exam?.title ?? "Exam",
      studentName: isGuest ? a.guest_name ?? "Guest Student" : profile?.full_name ?? "Student",
      studentIdentifier: isGuest ? (a.guest_roll || "Shared Exam Guest") : profile?.student_id ?? "—",
      isGuest,
      tabSwitchCount: Number(a.tab_switch_count ?? 0),
      status: a.status,
      autoSubmittedReason: a.auto_submitted_reason ?? null,
      startedAt: a.started_at,
      submittedAt: a.submitted_at,
      lastViolationAt: a.last_violation_at,
      events: eventsByAttempt.get(a.id) ?? [],
    };
  });

  const examMap = new Map<string, string>();
  for (const r of allRows) {
    if (!examMap.has(r.examId)) examMap.set(r.examId, r.examTitle);
  }
  const exams = [...examMap.entries()].map(([value, label]) => ({ value, label }));

  const stats = {
    totalViolations: allRows.reduce((sum, r) => sum + r.tabSwitchCount, 0),
    flaggedAttempts: allRows.length,
    warnedOnly: allRows.filter((r) => r.tabSwitchCount === 1 && r.autoSubmittedReason !== "tab_switch_limit").length,
    autoSubmitted: allRows.filter((r) => r.autoSubmittedReason === "tab_switch_limit" || r.tabSwitchCount >= 2).length,
  };

  const qLower = filters.q?.trim().toLowerCase() ?? "";
  const filtered = allRows.filter((r) => {
    if (filters.examId && r.examId !== filters.examId) return false;
    if (filters.status === "warned" && !(r.tabSwitchCount === 1 && r.autoSubmittedReason !== "tab_switch_limit")) {
      return false;
    }
    if (filters.status === "auto_submitted" && !(r.autoSubmittedReason === "tab_switch_limit" || r.tabSwitchCount >= 2)) {
      return false;
    }
    if (qLower) {
      const hay = `${r.studentName} ${r.studentIdentifier} ${r.examTitle}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  return { missingMigration: false, rows: filtered, exams, stats };
}
