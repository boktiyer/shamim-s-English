import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, ShieldAlert, TimerOff, Users } from "lucide-react";
import { requireAdmin } from "@/lib/auth/dal";
import { getAdminViolationData, type ViolationRecordRow } from "@/lib/admin/violations-data";
import { FilterBar, KpiCard, ResponsiveTable, strParam, type Column } from "@/components/admin/ui";
import { DashboardSkeleton, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/dashboard/ui";

export const metadata: Metadata = { title: "Exam Violations" };

const dtFmt = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Dhaka",
});

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function AdminViolationsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <ViolationsContent searchParams={searchParams} />
    </Suspense>
  );
}

const columns: Column<ViolationRecordRow>[] = [
  {
    header: "Student",
    primary: true,
    cell: (r) => (
      <Link href={`/admin/results/attempt/${r.attemptId}`} className="hover:underline">
        <span className="font-medium">{r.studentName}</span>
        <span className="block font-mono text-xs text-muted-foreground">
          {r.studentIdentifier}
          {r.isGuest ? " · Batch Exam Guest" : ""}
        </span>
      </Link>
    ),
  },
  {
    header: "Exam",
    cell: (r) => (
      <Link href={`/admin/results/${r.examId}`} className="font-medium hover:underline">
        {r.examTitle}
      </Link>
    ),
  },
  {
    header: "Tab Switches",
    cell: (r) => (
      <StatusBadge
        status={r.tabSwitchCount >= 2 || r.autoSubmittedReason === "tab_switch_limit" ? "cancelled" : "pending"}
        label={`${r.tabSwitchCount} / 2`}
      />
    ),
  },
  {
    header: "Violation Timestamps",
    hideOnMobile: true,
    cell: (r) =>
      r.events.length ? (
        <ul className="space-y-0.5 text-xs text-muted-foreground">
          {r.events.map((ev) => (
            <li key={ev.id}>
              <strong className="text-foreground">#{ev.violationNumber}:</strong> {dtFmt.format(new Date(ev.createdAt))}
              <span className="ml-1 opacity-75">
                ({ev.eventType === "visibility_hidden" ? "tab hidden" : "window blur"})
              </span>
            </li>
          ))}
        </ul>
      ) : r.lastViolationAt ? (
        <span className="text-xs text-muted-foreground">{dtFmt.format(new Date(r.lastViolationAt))}</span>
      ) : (
        <span className="text-xs text-muted-foreground">—</span>
      ),
  },
  {
    header: "Warning Status",
    cell: (r) =>
      r.autoSubmittedReason === "tab_switch_limit" || r.tabSwitchCount >= 2 ? (
        <StatusBadge status="cancelled" label="Limit Exceeded (2/2)" />
      ) : (
        <StatusBadge status="pending" label="Warned (1/2)" />
      ),
  },
  {
    header: "Submission",
    cell: (r) => {
      if (r.autoSubmittedReason === "tab_switch_limit") {
        return (
          <div>
            <StatusBadge status="cancelled" label="Auto-Submitted (Tab Switch)" />
            {r.submittedAt && (
              <span className="mt-1 block text-xs text-muted-foreground">{dtFmt.format(new Date(r.submittedAt))}</span>
            )}
          </div>
        );
      }
      if (r.status === "auto_submitted") {
        return <StatusBadge status="pending" label="Auto-Submitted (Time)" />;
      }
      if (r.status === "submitted") {
        return <StatusBadge status="completed" label="Submitted" />;
      }
      return <StatusBadge status="expired" label="In Progress" />;
    },
  },
];

async function ViolationsContent({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin("/admin/violations");
  const sp = await searchParams;
  const examId = strParam(sp.exam);
  const status = strParam(sp.status);
  const q = strParam(sp.q);

  const data = await getAdminViolationData({ examId, status, q });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Exam Violations (Anti-Cheat)"
        description="Monitor tab-switching warnings (1/2) and automatic submissions (2/2) across student and shared batch exams."
      />

      {data.missingMigration && (
        <Panel>
          <div className="space-y-2 text-sm">
            <p className="font-semibold text-amber-800">Database migration required</p>
            <p className="text-muted-foreground">
              Run <code className="rounded bg-muted px-1.5 py-0.5">supabase/migrations/20261211000019_exam_anti_cheat_violations.sql</code> in
              the Supabase SQL Editor to enable server-side tab-switch tracking and violation history.
            </p>
          </div>
        </Panel>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard icon={ShieldAlert} label="Total tab switches" value={data.stats.totalViolations} />
        <KpiCard icon={Users} label="Flagged attempts" value={data.stats.flaggedAttempts} />
        <KpiCard icon={AlertTriangle} label="Warned only (1/2)" value={data.stats.warnedOnly} tone="warning" />
        <KpiCard
          icon={TimerOff}
          label="Auto-submitted (2/2)"
          value={data.stats.autoSubmitted}
          tone={data.stats.autoSubmitted > 0 ? "warning" : "primary"}
        />
      </div>

      <FilterBar
        search
        filters={[
          { name: "exam", label: "Exams", value: examId, options: data.exams },
          {
            name: "status",
            label: "Warning status",
            value: status,
            options: [
              { value: "warned", label: "Warned (1/2)" },
              { value: "auto_submitted", label: "Auto-Submitted (2/2)" },
            ],
          },
        ]}
      />

      {data.rows.length ? (
        <ResponsiveTable
          columns={columns}
          rows={data.rows}
          rowKey={(r) => r.attemptId}
          caption="Exam tab-switch violations"
        />
      ) : (
        <Panel>
          <EmptyState
            icon={CheckCircle2}
            title="No tab-switch violations found"
            text="Any student or guest who switches away from an active exam window will be recorded here."
          />
        </Panel>
      )}
    </div>
  );
}
