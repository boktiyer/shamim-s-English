import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleCheck, CircleMinus, CircleX, Clock, Medal } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { formatDuration } from "@/lib/format";
import { Container } from "@/components/layout/container";
import { DashboardSkeleton } from "@/components/dashboard/ui";
import { ReviewList, type ReviewItem } from "@/components/exam/review-list";
import { ClearExamStorage } from "@/components/exam/exam-client-bits";
import { buttonClass } from "@/lib/button-class";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Exam result", robots: { index: false } };

const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });

type Result = {
  attempt_id: string;
  title: string;
  status: string;
  score: number;
  total_marks: number;
  pass_mark: number;
  passed: boolean;
  correct: number;
  wrong: number;
  skipped: number;
  total_questions: number;
  time_taken_seconds: number;
  rank: number;
  participants: number;
  tab_switch_count?: number;
  auto_submitted_reason?: string | null;
  review_available: boolean;
  review_available_at: string | null;
  review: ReviewItem[] | null;
};

export default function ResultPage({ params }: PageProps<"/exam/result/[attemptId]">) {
  return (
    <Container className="max-w-3xl py-8">
      <Suspense fallback={<DashboardSkeleton />}>
        <ExamResult params={params} />
      </Suspense>
    </Container>
  );
}

async function ExamResult({ params }: Pick<PageProps<"/exam/result/[attemptId]">, "params">) {
  const { attemptId } = await params;
  await requireUser(`/exam/result/${attemptId}`);
  if (!/^[0-9a-f-]{36}$/i.test(attemptId)) notFound();
  const supabase = await createClient();
  await supabase.rpc("finalize_expired_attempts"); // in case time ran out while offline
  const { data, error } = await supabase.rpc("get_attempt_result", { p_attempt: attemptId });
  if (error || !data) notFound();
  const r = data as Result;
  const score = Number(r.score);
  const pct = r.total_marks ? Math.max(0, Math.round((score / Number(r.total_marks)) * 100)) : 0;

  const stats = [
    { icon: CircleCheck, label: "Correct", value: r.correct, cls: "text-success" },
    { icon: CircleX, label: "Wrong", value: r.wrong, cls: "text-destructive" },
    { icon: CircleMinus, label: "Skipped", value: r.skipped, cls: "text-muted-foreground" },
    { icon: Clock, label: "Time", value: formatDuration(r.time_taken_seconds), cls: "text-primary" },
  ];

  return (
    <div className="space-y-6">
      <ClearExamStorage attemptId={r.attempt_id} />
      <div className="rounded-3xl bg-brand-gradient p-6 text-primary-foreground sm:p-8">
        <p className="text-sm opacity-80">{r.title}</p>
        <p className="mt-2 font-heading text-5xl font-bold tabular-nums">
          {score}
          <span className="text-2xl opacity-80"> / {Number(r.total_marks)}</span>
        </p>
        <p className="mt-1 text-lg">{pct}% · {r.passed ? "Passed ✓" : "Not passed"}</p>
        {r.participants > 1 && (
          <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-sm">
            <Medal className="size-4 text-highlight" aria-hidden /> Rank {r.rank} of {r.participants} in your batch
          </p>
        )}
        {r.status === "auto_submitted" && (
          <p className="mt-3 text-sm opacity-95">
            {r.auto_submitted_reason === "tab_switch_limit"
              ? "EXAM AUTOMATICALLY SUBMITTED — Your examination was automatically submitted because you switched tabs for the second time."
              : "Time ran out, so your exam was submitted automatically."}
          </p>
        )}
      </div>

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(({ icon: Icon, label, value, cls }) => (
          <li key={label} className="rounded-2xl border bg-card p-4">
            <Icon className={cn("size-5", cls)} aria-hidden />
            <p className="mt-2 font-heading text-2xl font-bold tabular-nums">{value}</p>
            <p className="text-sm text-muted-foreground">{label}</p>
          </li>
        ))}
      </ul>

      <section aria-labelledby="review-h" className="space-y-4">
        <h2 id="review-h" className="text-h3">Answer review</h2>
        {r.review_available && r.review ? (
          <ReviewList items={r.review} />
        ) : (
          <p className="rounded-xl bg-muted p-4">
            {r.review_available_at
              ? `Correct answers and explanations will be shown after ${when.format(new Date(r.review_available_at))}.`
              : "Correct answers are not shown for this exam."}
          </p>
        )}
      </section>

      <Link href="/dashboard/exams" className={buttonClass({ size: "lg", className: "h-12 w-full px-6 sm:w-auto" })}>
        Back to my exams
      </Link>
    </div>
  );
}
