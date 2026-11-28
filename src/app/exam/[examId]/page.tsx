import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CircleAlert, Clock, ListChecks, MinusCircle, RotateCcw } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { getMyExams } from "@/lib/exams";
import { Container } from "@/components/layout/container";
import { DashboardSkeleton, Panel } from "@/components/dashboard/ui";
import { StartExamButton } from "@/components/exam/exam-client-bits";

export const metadata: Metadata = { title: "Exam", robots: { index: false } };

const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });

export default function ExamStartPage({ params }: PageProps<"/exam/[examId]">) {
  return (
    <Container className="max-w-2xl py-8">
      <Suspense fallback={<DashboardSkeleton />}>
        <ExamStart params={params} />
      </Suspense>
    </Container>
  );
}

async function ExamStart({ params }: Pick<PageProps<"/exam/[examId]">, "params">) {
  const { examId } = await params;
  await requireUser(`/exam/${examId}`);
  // Only exams of the student's own active batches are returned (RLS).
  const exam = (await getMyExams()).find((e) => e.id === examId);
  if (!exam) notFound();

  const rules = [
    { icon: Clock, text: `${exam.duration_minutes} minutes. The timer starts when you press Start and keeps running even if you close the page.` },
    { icon: ListChecks, text: `${exam.marks_per_question} mark${exam.marks_per_question === 1 ? "" : "s"} per correct answer.` },
    exam.negative_marking
      ? { icon: MinusCircle, text: `−${exam.negative_marking} for each wrong answer. Skipped questions get 0.` }
      : { icon: MinusCircle, text: "No negative marking." },
    { icon: RotateCcw, text: `Attempts left: ${exam.attemptsLeft} of ${exam.max_attempts}.` },
    { icon: CircleAlert, text: "Answers save automatically. When time is up the exam is submitted for you." },
  ];

  return (
    <div className="space-y-6">
      <Link href="/dashboard/exams" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> My exams
      </Link>
      <div>
        <h1 className="text-h2">{exam.title}</h1>
        {exam.description && <p className="mt-2 whitespace-pre-line text-muted-foreground" lang="bn">{exam.description}</p>}
      </div>
      <Panel title="Before you start / শুরু করার আগে">
        <ul className="space-y-3">
          {rules.map(({ icon: Icon, text }) => (
            <li key={text} className="flex gap-3 text-sm">
              <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
              {text}
            </li>
          ))}
        </ul>
        {exam.end_at && <p className="mt-4 text-sm text-muted-foreground">Closes at {when.format(new Date(exam.end_at))} (Bangladesh time).</p>}
      </Panel>
      {exam.state === "live" ? (
        <StartExamButton examId={exam.id} label={exam.inProgress ? "Resume exam" : "Start exam"} />
      ) : exam.state === "upcoming" ? (
        <p className="rounded-xl bg-muted p-4 font-medium">This exam opens at {exam.start_at ? when.format(new Date(exam.start_at)) : "a later time"}.</p>
      ) : (
        <p className="rounded-xl bg-muted p-4 font-medium">This exam is closed{exam.attemptsLeft === 0 ? " (no attempts left)" : ""}.</p>
      )}
    </div>
  );
}
