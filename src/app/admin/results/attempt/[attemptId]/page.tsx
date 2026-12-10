import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { requireAdmin } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { DashboardSkeleton, PageHeader, Panel, StatusBadge } from "@/components/dashboard/ui";
import { ReviewList, type ReviewItem } from "@/components/exam/review-list";

const dtFmt = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Dhaka",
});

export const metadata: Metadata = { title: "Attempt review" };

export default function AttemptReviewPage({ params }: PageProps<"/admin/results/attempt/[attemptId]">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <AttemptReview params={params} />
    </Suspense>
  );
}

async function AttemptReview({ params }: Pick<PageProps<"/admin/results/attempt/[attemptId]">, "params">) {
  const { attemptId } = await params;
  await requireAdmin(`/admin/results/attempt/${attemptId}`);
  if (!/^[0-9a-f-]{36}$/i.test(attemptId)) notFound();
  const supabase = await createClient();
  const [{ data: result, error }, attemptRes, violationsRes] = await Promise.all([
    supabase.rpc("get_attempt_result", { p_attempt: attemptId }),
    supabase
      .from("attempts")
      .select("guest_name, guest_roll, status, submitted_at, tab_switch_count, auto_submitted_reason, profile:profiles(full_name, student_id)")
      .eq("id", attemptId)
      .maybeSingle(),
    supabase
      .from("exam_violations")
      .select("id, event_type, violation_number, action_taken, created_at")
      .eq("attempt_id", attemptId)
      .order("created_at", { ascending: true }),
  ]);
  if (error || !result) notFound();
  const attempt = attemptRes.error && /guest_|tab_switch|auto_submitted_reason/.test(attemptRes.error.message)
    ? (await supabase.from("attempts").select("status, submitted_at, profile:profiles(full_name, student_id)").eq("id", attemptId).maybeSingle()).data
    : attemptRes.data;
  const violations = violationsRes.error ? [] : (violationsRes.data ?? []);
  const r = result as {
    exam_id: string;
    title: string;
    score: number;
    total_marks: number;
    correct: number;
    wrong: number;
    skipped: number;
    rank: number;
    participants: number;
    status?: string;
    tab_switch_count?: number;
    auto_submitted_reason?: string | null;
    submitted_at?: string | null;
    review: ReviewItem[] | null;
  };
  const row = attempt as unknown as {
    guest_name?: string | null;
    guest_roll?: string | null;
    status?: string;
    submitted_at?: string | null;
    tab_switch_count?: number;
    auto_submitted_reason?: string | null;
    profile: { full_name: string; student_id: string } | null;
  } | null;
  const displayName = row?.profile?.full_name ?? row?.guest_name ?? "Student";
  const displayId = row?.profile?.student_id ?? (row?.guest_roll || "Guest");
  const tabSwitches = Number(row?.tab_switch_count ?? r.tab_switch_count ?? 0);
  const autoReason = row?.auto_submitted_reason ?? r.auto_submitted_reason ?? null;
  const attemptStatus = row?.status ?? r.status ?? "submitted";
  const submittedAt = row?.submitted_at ?? r.submitted_at ?? null;

  return (
    <div className="space-y-6">
      <Link href={`/admin/results/${r.exam_id}`} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Results
      </Link>
      <PageHeader title={`${displayName} (${displayId})`} description={r.title} />
      <Panel>
        <p className="text-lg">
          Score <strong>{r.score}</strong> / {r.total_marks} · ✓ {r.correct} · ✗ {r.wrong} · – {r.skipped} · Rank #{r.rank} of {r.participants} (batch)
        </p>
      </Panel>
      {(tabSwitches > 0 || attemptStatus === "auto_submitted" || violations.length > 0) && (
        <Panel title="Exam Integrity & Tab-Switch Log">
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldAlert className="size-4 text-muted-foreground" aria-hidden />
              <span>Tab switches:</span>
              <StatusBadge
                status={tabSwitches >= 2 || autoReason === "tab_switch_limit" ? "cancelled" : tabSwitches === 1 ? "pending" : "expired"}
                label={`${tabSwitches} / 2`}
              />
              {autoReason === "tab_switch_limit" ? (
                <StatusBadge status="cancelled" label="Auto-Submitted (2nd Tab Switch)" />
              ) : attemptStatus === "auto_submitted" ? (
                <StatusBadge status="pending" label="Auto-Submitted (Time Expired)" />
              ) : (
                <StatusBadge status="completed" label="Manually Submitted" />
              )}
              {submittedAt && <span className="text-xs text-muted-foreground">at {dtFmt.format(new Date(submittedAt))}</span>}
            </div>
            {violations.length > 0 && (
              <ul className="space-y-1.5 border-t pt-3 text-xs text-muted-foreground">
                {violations.map((v) => (
                  <li key={v.id} className="flex flex-wrap items-center gap-2">
                    <strong className="text-foreground">Violation #{v.violation_number}:</strong>
                    <span>{dtFmt.format(new Date(v.created_at))}</span>
                    <span>({v.event_type === "visibility_hidden" ? "Tab hidden / switched" : "Window blur"})</span>
                    <StatusBadge
                      status={v.action_taken === "auto_submitted" ? "cancelled" : "pending"}
                      label={v.action_taken === "auto_submitted" ? "Auto-submitted exam" : "Warning issued (1/2)"}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Panel>
      )}
      <ReviewList items={r.review ?? []} />
    </div>
  );
}
