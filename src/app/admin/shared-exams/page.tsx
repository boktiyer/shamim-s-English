import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, Award, ClipboardList, Download, KeyRound, TrendingDown } from "lucide-react";
import { requireAdmin } from "@/lib/auth/dal";
import { siteConfig } from "@/lib/site-config";
import { batchOptions, getAdminBatches } from "@/lib/admin/accounts-data";
import { getAdminExams, toDhakaInput } from "@/lib/admin/exams-data";
import { getSharedExamAccessList, getSharedExamAttempts } from "@/lib/shared-exam";
import { deleteSharedAccess, toggleSharedAccess } from "./actions";
import { buttonClass } from "@/lib/button-class";
import { CopyUrlButton, EditSharedAccessToggle, SharedAccessForm } from "@/components/admin/shared-exam-forms";
import { ActionButton } from "@/components/admin/forms";
import { KpiCard, ResponsiveTable, StatusPill, type Column } from "@/components/admin/ui";
import { DashboardSkeleton, EmptyState, PageHeader, Panel, StatusBadge, formatDate } from "@/components/dashboard/ui";
import type { GuestAttemptRow } from "@/lib/shared-exam";

export const metadata: Metadata = { title: "Shared Batch Exam Access" };

const dtFmt = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Dhaka",
});

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function AdminSharedExamsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <SharedExamsContent searchParams={searchParams} />
    </Suspense>
  );
}

const attemptColumns: Column<GuestAttemptRow>[] = [
  {
    header: "Student",
    primary: true,
    cell: (a) => (
      <Link href={`/admin/results/attempt/${a.attemptId}`} className="hover:underline">
        <span className="font-medium">{a.studentName}</span>
        <span className="block text-xs text-muted-foreground">
          {a.studentRoll !== "—" ? a.studentRoll : "No college/roll"}
          {a.attemptNo > 1 ? ` · Attempt #${a.attemptNo}` : ""}
        </span>
      </Link>
    ),
  },
  {
    header: "Exam",
    cell: (a) => (
      <div>
        <span className="font-medium">{a.examTitle}</span>
        <span className="block text-xs text-muted-foreground">
          {a.accessLabel}{a.batchName !== "—" ? ` · ${a.batchName}` : ""}
        </span>
      </div>
    ),
  },
  {
    header: "Marks",
    cell: (a) =>
      a.score !== null ? (
        <span className="font-semibold tabular-nums">
          {a.score} <span className="text-xs font-normal text-muted-foreground">/ {a.totalMarks}</span>
        </span>
      ) : (
        <span className="text-xs text-muted-foreground">—</span>
      ),
  },
  {
    header: "✓ / ✗ / –",
    hideOnMobile: true,
    cell: (a) =>
      a.status === "in_progress" ? (
        "—"
      ) : (
        <span className="tabular-nums">
          {a.correct} / {a.wrong} / {a.skipped}
        </span>
      ),
  },
  {
    header: "Time",
    hideOnMobile: true,
    cell: (a) => (
      <span className="text-xs text-muted-foreground">
        Start: {dtFmt.format(new Date(a.startedAt))}
        {a.submittedAt && <span className="block">Sub: {dtFmt.format(new Date(a.submittedAt))}</span>}
      </span>
    ),
  },
  {
    header: "Status",
    cell: (a) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusBadge
          status={a.status === "submitted" ? "completed" : a.status === "auto_submitted" ? "pending" : "active"}
          label={a.status === "in_progress" ? "Running" : a.status === "auto_submitted" ? "Auto" : "Submitted"}
        />
        {a.tabSwitchCount > 0 && (
          <StatusBadge
            status={a.autoSubmittedReason === "tab_switch_limit" || a.tabSwitchCount >= 2 ? "cancelled" : "pending"}
            label={a.autoSubmittedReason === "tab_switch_limit" || a.tabSwitchCount >= 2 ? "2/2 auto-tab" : `${a.tabSwitchCount}/2 warn`}
          />
        )}
      </div>
    ),
  },
];

async function SharedExamsContent({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin("/admin/shared-exams");
  const sp = await searchParams;
  const filterAccessId = typeof sp.access === "string" && sp.access ? sp.access : undefined;
  const filterExamId = typeof sp.exam === "string" && sp.exam ? sp.exam : undefined;
  const rawSort = typeof sp.sort === "string" ? sp.sort : "highest";
  const sortMode = rawSort === "lowest" || rawSort === "newest" ? rawSort : "highest";

  const [{ items, missingTable }, { attempts: rawAttempts }, batches, exams] = await Promise.all([
    getSharedExamAccessList(),
    getSharedExamAttempts({ accessId: filterAccessId, examId: filterExamId }),
    getAdminBatches(),
    getAdminExams(),
  ]);

  const submittedScores = rawAttempts
    .filter((a) => a.status !== "in_progress" && a.score !== null)
    .map((a) => a.score as number);
  const highestScore = submittedScores.length ? Math.max(...submittedScores) : null;
  const lowestScore = submittedScores.length ? Math.min(...submittedScores) : null;

  const attempts = [...rawAttempts].sort((a, b) => {
    if (sortMode === "newest") return Date.parse(b.startedAt) - Date.parse(a.startedAt);
    const sa = a.score ?? (sortMode === "highest" ? -Infinity : Infinity);
    const sb = b.score ?? (sortMode === "highest" ? -Infinity : Infinity);
    return sortMode === "highest" ? sb - sa : sa - sb;
  });

  const activeCount = items.filter((i) => i.is_enabled && !i.isExpired).length;
  const submittedCount = submittedScores.length;
  const shareUrl = `${siteConfig.url}/batch-exam`;

  const batchOpts = batchOptions(batches);
  const examOpts = exams.map((e) => ({ id: e.id, title: e.title, status: e.status }));

  const exportParams = new URLSearchParams();
  if (filterAccessId) exportParams.set("access", filterAccessId);
  if (filterExamId) exportParams.set("exam", filterExamId);
  const exportHref = `/admin/shared-exams/export${exportParams.toString() ? `?${exportParams}` : ""}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shared Batch Exam Access"
        description="Configure one shared username & password per batch/exam so multiple students can take exams simultaneously with isolated sessions and results."
        action={<CopyUrlButton url={shareUrl} />}
      />

      {missingTable && (
        <Panel className="border-amber-500/40 bg-amber-500/5">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-amber-600" aria-hidden />
            <div className="space-y-1 text-sm">
              <p className="font-semibold">Database migration needed (one-time)</p>
              <p className="text-muted-foreground">
                Run <code className="break-all rounded bg-muted px-1.5 py-0.5 font-mono text-xs">supabase/migrations/20261210000018_shared_batch_exam_access.sql</code> in your Supabase SQL Editor to enable Shared Batch Exam Login.
              </p>
            </div>
          </div>
        </Panel>
      )}

      {/* Shareable URL bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background px-4 py-3 text-sm">
        <div className="min-w-0 flex-1">
          <span className="text-muted-foreground">Student Exam Login Link: </span>
          <Link href="/batch-exam" target="_blank" rel="noopener noreferrer" className="break-all font-mono font-semibold text-primary hover:underline">
            {shareUrl}
          </Link>
        </div>
        <CopyUrlButton url={shareUrl} />
      </div>

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard icon={KeyRound} label="Active shared logins" value={activeCount} tone={activeCount ? "success" : "primary"} />
        <KpiCard icon={ClipboardList} label="Submitted results" value={submittedCount} />
        <KpiCard icon={Award} label="Highest score" value={highestScore !== null ? highestScore : "—"} tone="success" />
        <KpiCard icon={TrendingDown} label="Lowest score" value={lowestScore !== null ? lowestScore : "—"} tone={lowestScore !== null ? "warning" : "primary"} />
      </div>

      {/* Create form */}
      <Panel title="Create Shared Batch Exam Login">
        <SharedAccessForm batches={batchOpts} exams={examOpts} />
      </Panel>

      {/* Configured shared logins */}
      <Panel title={`Shared Logins (${items.length})`}>
        {items.length === 0 ? (
          <EmptyState
            icon={KeyRound}
            title="No shared logins yet"
            text="Create a shared batch username & password above so students can enter exams without registering."
          />
        ) : (
          <ul className="divide-y">
            {items.map((item) => {
              const expired = item.isExpired;
              const effectiveEnabled = item.is_enabled && !expired;
              return (
                <li key={item.id} className="space-y-3 py-5 first:pt-0 last:pb-0">
                  <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">{item.label}</p>
                        <StatusPill status={effectiveEnabled ? "published" : "draft"} />
                        {expired && <span className="text-xs font-semibold text-destructive">Expired</span>}
                      </div>
                      <p className="text-sm text-muted-foreground">
                        Username: <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold text-foreground">{item.username}</span>
                        {" · "}Batch: <strong>{item.batchName ?? "All"}</strong>
                        {" · "}Attempt limit: <strong>{item.attempt_limit}</strong>
                        {item.expires_at && <> · Ends {formatDate(item.expires_at)}</>}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Exams:{" "}
                        {item.examTitles.length > 0
                          ? item.examTitles.join(", ")
                          : item.batchName
                            ? `All published exams of ${item.batchName}`
                            : "None selected"}
                        {" · "}Sessions: {item.sessionCount} · Attempts: {item.attemptCount}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <ActionButton
                        action={toggleSharedAccess}
                        fields={{ id: item.id, enabled: item.is_enabled ? "0" : "1" }}
                        label={item.is_enabled ? "Disable" : "Enable"}
                        variant={item.is_enabled ? "outline" : "default"}
                      />
                      <ActionButton
                        action={deleteSharedAccess}
                        fields={{ id: item.id }}
                        label="Delete"
                        variant="destructive"
                        confirmText={`Delete shared login "${item.label}"? Existing guest sessions and attempts linked to it will be removed.`}
                      />
                    </div>
                  </div>

                  <EditSharedAccessToggle
                    access={item}
                    batches={batchOpts}
                    exams={examOpts}
                    defaultExpiresValue={toDhakaInput(item.expires_at)}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {/* Guest exam attempts & export */}
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-h3">Shared Exam Student Attempts ({attempts.length})</h2>
            <p className="text-sm text-muted-foreground">Click any student name to review individual answers.</p>
          </div>
          <a href={exportHref} className={buttonClass({ variant: "outline", size: "sm", className: "h-10 gap-1.5 px-4" })}>
            <Download className="size-4" aria-hidden /> Export CSV
          </a>
        </div>

        <form method="get" action="/admin/shared-exams" className="grid gap-2 sm:flex sm:flex-wrap">
          <select
            name="access"
            defaultValue={filterAccessId ?? ""}
            aria-label="Filter by shared login"
            className="h-10 w-full max-w-full rounded-lg border border-input bg-background px-3 text-sm sm:w-auto sm:max-w-[220px]"
          >
            <option value="">All shared logins</option>
            {items.map((i) => (
              <option key={i.id} value={i.id}>{i.label}</option>
            ))}
          </select>
          <select
            name="exam"
            defaultValue={filterExamId ?? ""}
            aria-label="Filter by exam"
            className="h-10 w-full max-w-full rounded-lg border border-input bg-background px-3 text-sm sm:w-auto sm:max-w-[220px]"
          >
            <option value="">All exams</option>
            {exams.map((e) => (
              <option key={e.id} value={e.id}>{e.title}</option>
            ))}
          </select>
          <select
            name="sort"
            defaultValue={sortMode}
            aria-label="Sort attempts"
            className="h-10 w-full max-w-full rounded-lg border border-input bg-background px-3 text-sm sm:w-auto sm:max-w-[220px]"
          >
            <option value="highest">Highest score first</option>
            <option value="lowest">Lowest score first</option>
            <option value="newest">Newest attempts</option>
          </select>
          <button type="submit" className={buttonClass({ variant: "outline", size: "sm", className: "h-10 px-4" })}>
            Filter
          </button>
        </form>

        {attempts.length > 0 ? (
          <ResponsiveTable
            columns={attemptColumns}
            rows={attempts}
            rowKey={(a) => a.attemptId}
            actions={(a) =>
              a.status !== "in_progress" ? (
                <Link
                  href={`/admin/results/attempt/${a.attemptId}`}
                  className={buttonClass({ variant: "outline", className: "h-9 px-3" })}
                >
                  View Result
                </Link>
              ) : null
            }
            caption="Shared batch exam attempts"
          />
        ) : (
          <Panel>
            <EmptyState
              icon={ClipboardList}
              title="No shared exam attempts yet"
              text="Student attempts from /batch-exam will appear here with individual marks and timestamps."
            />
          </Panel>
        )}
      </div>
    </div>
  );
}
