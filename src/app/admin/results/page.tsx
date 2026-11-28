import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { FileSpreadsheet } from "lucide-react";
import { requireAdmin } from "@/lib/auth/dal";
import { getAdminExams } from "@/lib/admin/exams-data";
import { DashboardSkeleton, EmptyState, PageHeader, Panel } from "@/components/dashboard/ui";
import { StatusPill } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Results" };

export default function ResultsIndex() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Results />
    </Suspense>
  );
}

async function Results() {
  await requireAdmin("/admin/results");
  const exams = (await getAdminExams()).filter((e) => !e.is_public_demo);
  return (
    <div className="space-y-6">
      <PageHeader title="Results" description="Choose an exam to see scores, ranks, analytics and export to CSV." />
      {exams.length ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {exams.map((e) => (
            <li key={e.id}>
              <Link href={`/admin/results/${e.id}`} className="flex h-full flex-col gap-2 rounded-2xl border bg-card p-4 hover:border-primary/40">
                <span className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{e.title}</span>
                  <StatusPill status={e.status} />
                </span>
                <span className="text-sm text-muted-foreground">
                  {e.attemptCount} attempts · {e.questionCount} questions · {e.batchNames.join(", ") || "no batch"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Panel>
          <EmptyState icon={FileSpreadsheet} title="No exams yet" text="Results appear here after students take an exam." cta={{ href: "/admin/exams/new", label: "Create an exam" }} />
        </Panel>
      )}
    </div>
  );
}
