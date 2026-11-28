import { Suspense } from "react";
import type { Metadata } from "next";
import { getDemoExam } from "@/lib/exams";
import { Container } from "@/components/layout/container";
import { DashboardSkeleton, EmptyState } from "@/components/dashboard/ui";
import { DemoRunner } from "@/components/exam/demo-runner";
import { ClipboardList } from "lucide-react";

export const metadata: Metadata = {
  title: "Free sample exam",
  description: "Try a free HSC & admission English MCQ sample exam from Shamim's English. No login needed.",
  alternates: { canonical: "/exam/demo" },
};

export default function DemoExamPage() {
  return (
    <Container className="max-w-3xl py-8">
      <Suspense fallback={<DashboardSkeleton />}>
        <Demo />
      </Suspense>
    </Container>
  );
}

async function Demo() {
  const exam = await getDemoExam();
  if (!exam) {
    return <EmptyState icon={ClipboardList} title="No sample exam right now" text="Please check back soon." cta={{ href: "/", label: "Back to home" }} />;
  }
  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-semibold text-primary uppercase">Free sample exam</p>
        <h1 className="mt-1 text-h2">{exam.title}</h1>
        {exam.description && <p className="mt-2 text-muted-foreground" lang="bn">{exam.description}</p>}
        <p className="mt-2 text-sm text-muted-foreground">
          {exam.questions.length} questions · {Number(exam.marks_per_question)} mark each
          {Number(exam.negative_marking) ? ` · −${Number(exam.negative_marking)} per wrong answer` : ""} · nothing is saved
        </p>
      </div>
      <DemoRunner exam={exam} />
    </div>
  );
}
