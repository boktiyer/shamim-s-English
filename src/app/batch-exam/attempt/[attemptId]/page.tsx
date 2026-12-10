import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActiveGuestSession } from "@/lib/shared-exam";
import { recordGuestTabViolation, saveGuestAnswers, submitGuestExam } from "@/app/batch-exam/actions";
import { Container } from "@/components/layout/container";
import { DashboardSkeleton } from "@/components/dashboard/ui";
import { ExamRunner, type Paper } from "@/components/exam/exam-runner";

export const metadata: Metadata = {
  title: "Batch Exam in Progress",
  robots: { index: false },
};

type Props = { params: Promise<{ attemptId: string }> };

export default function GuestAttemptPage({ params }: Props) {
  return (
    <Container className="py-0 sm:py-2">
      <Suspense fallback={<DashboardSkeleton />}>
        <GuestAttempt params={params} />
      </Suspense>
    </Container>
  );
}

async function GuestAttempt({ params }: Props) {
  const { attemptId } = await params;
  const session = await getActiveGuestSession();
  if (!session) redirect("/batch-exam?error=session");
  if (!/^[0-9a-f-]{36}$/i.test(attemptId)) notFound();

  const admin = createAdminClient();
  if (!admin) notFound();

  const { data, error } = await admin.rpc("guest_get_attempt_paper", {
    p_session: session.id,
    p_attempt: attemptId,
  });

  if (error || !data) notFound();
  const paper = data as Paper & { status: string };
  if (paper.status !== "in_progress") redirect(`/batch-exam/result/${attemptId}`);

  return (
    <div className="space-y-3">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 border-b px-1 py-2 text-xs text-muted-foreground">
        <span>
          Examinee: <strong className="text-foreground">{session.studentName}</strong>
          {session.studentRoll && <> · <strong className="text-foreground">{session.studentRoll}</strong></>}
        </span>
        <span>{session.accessLabel}</span>
      </div>
      <ExamRunner
        paper={{
          ...paper,
          marks_per_question: Number(paper.marks_per_question),
          negative_marking: Number(paper.negative_marking),
          tab_switch_count: Number(paper.tab_switch_count ?? 0),
          auto_submitted_reason: paper.auto_submitted_reason ?? null,
        }}
        onSave={saveGuestAnswers}
        onSubmit={submitGuestExam}
        onViolation={recordGuestTabViolation}
        resultBasePath="/batch-exam/result"
        loginPath="/batch-exam?error=session"
      />
    </div>
  );
}
