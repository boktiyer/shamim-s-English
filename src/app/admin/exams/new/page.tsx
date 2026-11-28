import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/auth/dal";
import { batchOptions, getAdminBatches } from "@/lib/admin/accounts-data";
import { DashboardSkeleton, PageHeader, Panel } from "@/components/dashboard/ui";
import { ExamForm } from "@/components/admin/exam-forms";

export const metadata: Metadata = { title: "New exam" };

export default function NewExamPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <NewExam />
    </Suspense>
  );
}

async function NewExam() {
  await requireAdmin("/admin/exams/new");
  const batches = await getAdminBatches();
  return (
    <div className="space-y-6">
      <Link href="/admin/exams" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Exams
      </Link>
      <PageHeader title="New exam" description="Save the settings first, then add questions on the next page." />
      <Panel>
        <ExamForm
          batches={batchOptions(batches.filter((b) => b.status === "active"))}
          exam={{
            id: "", title: "", description: "", durationMinutes: "30", marksPerQuestion: "1", negativeMarking: "0", passMark: "0",
            startAt: "", endAt: "", maxAttempts: "1", reviewPolicy: "after_submit", status: "draft",
            shuffleQuestions: true, shuffleOptions: false, isPublicDemo: false, batchIds: [],
          }}
        />
      </Panel>
    </div>
  );
}
