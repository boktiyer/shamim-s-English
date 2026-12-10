import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Award, Download, Percent, Sigma, Users } from "lucide-react";
import { requireAdmin } from "@/lib/auth/dal";
import { batchOptions, getAdminBatches } from "@/lib/admin/accounts-data";
import { getAdminExam, getExamAnalytics, getExamResults, type ResultRow } from "@/lib/admin/exams-data";
import { DashboardSkeleton, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/dashboard/ui";
import { FilterBar, KpiCard, ResponsiveTable, strParam, type Column } from "@/components/admin/ui";
import { buttonClass } from "@/lib/button-class";
import { formatDuration } from "@/lib/format";

export const metadata: Metadata = { title: "Exam results" };

export default function ExamResultsPage({ params, searchParams }: PageProps<"/admin/results/[examId]">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <ExamResults params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const columns: Column<ResultRow>[] = [
  { header: "Rank", cell: (r) => <span className="font-semibold tabular-nums">#{r.rank}</span>, className: "w-16" },
  {
    header: "Student",
    primary: true,
    cell: (r) => (
      <Link href={`/admin/results/attempt/${r.attemptId}`} className="hover:underline">
        <span className="font-medium">{r.name}</span>
        <span className="block font-mono text-sm text-muted-foreground">
          {r.studentId}
          {r.attemptNo > 1 ? ` · attempt ${r.attemptNo}` : ""}
        </span>
      </Link>
    ),
  },
  { header: "Batch", cell: (r) => r.batchName, hideOnMobile: true },
  { header: "Score", cell: (r) => <span className="font-semibold tabular-nums">{r.score}</span> },
  { header: "✓ / ✗ / –", cell: (r) => <span className="tabular-nums">{r.correct} / {r.wrong} / {r.skipped}</span> },
  {
    header: "Tab Switches",
    hideOnMobile: true,
    cell: (r) =>
      r.autoSubmittedReason === "tab_switch_limit" || r.tabSwitchCount >= 2 ? (
        <StatusBadge status="cancelled" label={`${r.tabSwitchCount}/2 Auto`} />
      ) : r.tabSwitchCount === 1 ? (
        <StatusBadge status="pending" label="1/2 Warned" />
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  { header: "Time", cell: (r) => <span className="tabular-nums">{formatDuration(r.seconds)}</span> },
];

async function ExamResults({ params, searchParams }: Pick<PageProps<"/admin/results/[examId]">, "params" | "searchParams">) {
  const { examId } = await params;
  await requireAdmin(`/admin/results/${examId}`);
  if (!/^[0-9a-f-]{36}$/i.test(examId)) notFound();
  const batch = strParam((await searchParams).batch);
  const [data, batches, results] = await Promise.all([getAdminExam(examId), getAdminBatches(), getExamResults(examId, batch)]);
  if (!data) notFound();
  const { exam } = data;
  const a = await getExamAnalytics(examId, results, exam.pass_mark);
  const total = data.questions.length * exam.marks_per_question;

  return (
    <div className="space-y-6">
      <Link href="/admin/results" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Results
      </Link>
      <PageHeader
        title={exam.title}
        description={`Total marks ${total} · pass mark ${exam.pass_mark}${exam.negative_marking ? ` · −${exam.negative_marking} per wrong answer` : ""}`}
        action={
          <a href={`/admin/results/${exam.id}/export${batch ? `?batch=${batch}` : ""}`} className={buttonClass({ variant: "outline", size: "lg", className: "h-11 px-4" })}>
            <Download data-icon="inline-start" aria-hidden /> Export CSV
          </a>
        }
      />
      <FilterBar search={false} filters={[{ name: "batch", label: "Batches", value: batch, options: batchOptions(batches) }]} />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard icon={Users} label="Students submitted" value={a.attempts} />
        <KpiCard icon={Sigma} label={`Average score (of ${total})`} value={a.average} />
        <KpiCard icon={Award} label="Highest score" value={a.highest} tone="success" />
        <KpiCard icon={Percent} label="Pass rate" value={`${a.passRate}%`} tone={a.passRate >= 50 ? "success" : "warning"} />
      </div>

      {results.length ? (
        <ResponsiveTable columns={columns} rows={results} rowKey={(r) => r.attemptId} caption="Results" />
      ) : (
        <Panel>
          <EmptyState icon={Users} title="No submissions yet" text="Results appear here when students submit (or time runs out)." />
        </Panel>
      )}

      {results.length > 0 && (
        <div className="grid gap-6 xl:grid-cols-2">
          <Panel title="Topic-wise performance">
            <ul className="space-y-3">
              {a.topics.map((t) => (
                <li key={t.topic}>
                  <div className="flex justify-between text-sm">
                    <span>{t.topic} <span className="text-muted-foreground">({t.questions} q)</span></span>
                    <span className="font-semibold tabular-nums">{t.correctPct}% correct</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className={`h-full rounded-full ${t.correctPct >= 60 ? "bg-success" : t.correctPct >= 40 ? "bg-amber-500" : "bg-destructive"}`} style={{ width: `${t.correctPct}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Hardest questions (most wrong answers)">
            <ol className="space-y-3" lang="bn">
              {[...a.questions].sort((x, y) => y.wrongPct - x.wrongPct).slice(0, 10).map((q) => (
                <li key={q.id} className="text-sm">
                  <p className="line-clamp-2"><span className="font-semibold">Q{q.position}.</span> {q.text}</p>
                  <p className="text-muted-foreground">
                    <span className="font-semibold text-destructive">{q.wrongPct}% wrong</span> · {q.skippedPct}% skipped · answer {q.correct}
                  </p>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      )}
    </div>
  );
}
