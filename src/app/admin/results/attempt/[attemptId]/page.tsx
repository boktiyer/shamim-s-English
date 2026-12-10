import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { DashboardSkeleton, PageHeader, Panel } from "@/components/dashboard/ui";
import { ReviewList, type ReviewItem } from "@/components/exam/review-list";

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
  const [{ data: result, error }, attemptRes] = await Promise.all([
    supabase.rpc("get_attempt_result", { p_attempt: attemptId }),
    supabase.from("attempts").select("guest_name, guest_roll, profile:profiles(full_name, student_id)").eq("id", attemptId).maybeSingle(),
  ]);
  if (error || !result) notFound();
  const attempt = attemptRes.error && /guest_/.test(attemptRes.error.message)
    ? (await supabase.from("attempts").select("profile:profiles(full_name, student_id)").eq("id", attemptId).maybeSingle()).data
    : attemptRes.data;
  const r = result as { exam_id: string; title: string; score: number; total_marks: number; correct: number; wrong: number; skipped: number; rank: number; participants: number; review: ReviewItem[] | null };
  const row = attempt as unknown as {
    guest_name?: string | null;
    guest_roll?: string | null;
    profile: { full_name: string; student_id: string } | null;
  } | null;
  const displayName = row?.profile?.full_name ?? row?.guest_name ?? "Student";
  const displayId = row?.profile?.student_id ?? (row?.guest_roll ? `Roll ${row.guest_roll}` : "Guest");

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
      <ReviewList items={r.review ?? []} />
    </div>
  );
}
