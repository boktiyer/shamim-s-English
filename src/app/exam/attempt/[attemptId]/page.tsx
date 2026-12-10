import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { Container } from "@/components/layout/container";
import { DashboardSkeleton } from "@/components/dashboard/ui";
import { ExamRunner, type Paper } from "@/components/exam/exam-runner";

export const metadata: Metadata = { title: "Exam in progress", robots: { index: false } };

export default function AttemptPage({ params }: PageProps<"/exam/attempt/[attemptId]">) {
  return (
    <Container className="py-0 sm:py-2">
      <Suspense fallback={<DashboardSkeleton />}>
        <Attempt params={params} />
      </Suspense>
    </Container>
  );
}

async function Attempt({ params }: Pick<PageProps<"/exam/attempt/[attemptId]">, "params">) {
  const { attemptId } = await params;
  await requireUser(`/exam/attempt/${attemptId}`);
  if (!/^[0-9a-f-]{36}$/i.test(attemptId)) notFound();
  const supabase = await createClient();
  // Questions + options only (never the answers). Expired attempts are auto-submitted here.
  const { data, error } = await supabase.rpc("get_attempt_paper", { p_attempt: attemptId });
  if (error || !data) notFound();
  const paper = data as Paper & { status: string };
  if (paper.status !== "in_progress") redirect(`/exam/result/${attemptId}`);
  return (
    <ExamRunner
      paper={{
        ...paper,
        marks_per_question: Number(paper.marks_per_question),
        negative_marking: Number(paper.negative_marking),
        tab_switch_count: Number(paper.tab_switch_count ?? 0),
        auto_submitted_reason: paper.auto_submitted_reason ?? null,
      }}
    />
  );
}
