import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, Banknote, Clock, FileText, MessageCircle, Printer, Receipt, Users } from "lucide-react";
import { requireAdmin } from "@/lib/auth/dal";
import { getCourses } from "@/lib/admin/data";
import { batchOptions, getAdminBatches } from "@/lib/admin/accounts-data";
import { dueReminderWhatsappLink, getAdminFeeLedger, todayDhaka, type FeeFilter } from "@/lib/billing";
import { formatTaka } from "@/lib/format";
import { buttonClass } from "@/lib/button-class";
import { AdmissionBillingForm, CollectDueInline, EditFeeInline } from "@/components/admin/billing-forms";
import { KpiCard } from "@/components/admin/ui";
import { DashboardSkeleton, EmptyState, PageHeader, Panel, StatusBadge, formatDate } from "@/components/dashboard/ui";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Admission & Fees" };

const filters: { id: FeeFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "due", label: "Has Due (বকেয়া)" },
  { id: "overdue", label: "Overdue" },
  { id: "paid", label: "Paid in Full" },
];

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function AdminBillingPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <BillingContent searchParams={searchParams} />
    </Suspense>
  );
}

async function BillingContent({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin("/admin/billing");
  const params = await searchParams;
  const rawFilter = String(params.filter ?? "all");
  const filter: FeeFilter = filters.some((f) => f.id === rawFilter) ? (rawFilter as FeeFilter) : "all";
  const batchId = typeof params.batch === "string" && params.batch ? params.batch : undefined;
  const q = typeof params.q === "string" ? params.q.trim() : "";

  const [{ accounts, summary, missingTable }, courses, batches] = await Promise.all([
    getAdminFeeLedger({ filter, batchId, q }),
    getCourses(),
    getAdminBatches(),
  ]);

  const activeBatches = batches.filter((b) => b.status === "active");
  const today = todayDhaka();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admission, Fees & Due Ledger"
        description="Admit students with custom/discounted fees, collect partial or full payments, track dues, and print money receipts."
      />

      {missingTable && (
        <Panel className="border-amber-500/40 bg-amber-500/5">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-amber-600" aria-hidden />
            <div className="space-y-1 text-sm">
              <p className="font-semibold">Database setup needed (one-time)</p>
              <p className="text-muted-foreground">
                Run <code className="break-all rounded bg-muted px-1.5 py-0.5 font-mono text-xs">supabase/migrations/20261209000017_student_fee_billing.sql</code> in your Supabase SQL Editor to activate fee accounts and printable invoices.
              </p>
            </div>
          </div>
        </Panel>
      )}

      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          icon={Users}
          label="Students with due"
          value={summary.dueStudentsCount}
          href="/admin/billing?filter=due"
          tone={summary.dueStudentsCount ? "warning" : "success"}
        />
        <KpiCard
          icon={Clock}
          label="Total due (বকেয়া)"
          value={formatTaka(summary.totalDue)}
          href="/admin/billing?filter=due"
          tone={summary.totalDue ? "warning" : "success"}
        />
        <KpiCard
          icon={Banknote}
          label="Total collected"
          value={formatTaka(summary.totalPaid)}
          href="/admin/billing?filter=paid"
          tone="success"
        />
        <KpiCard
          icon={Receipt}
          label="Total billed"
          value={formatTaka(summary.totalAgreed)}
          href="/admin/billing"
        />
      </div>

      {/* Admit / Add Fee Ledger */}
      <Panel title="New Admission / Add Fee Record">
        <p className="mb-4 text-sm text-muted-foreground">
          Set a custom fee for any student, record full or partial payment, and generate a printable invoice.
        </p>
        {activeBatches.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Create an active batch in <Link href="/admin/batches" className="text-primary underline">Batches</Link> first.
          </p>
        ) : (
          <AdmissionBillingForm
            courses={courses.map((c) => ({ id: c.id, title: c.title, price: Number(c.price) }))}
            batches={batchOptions(activeBatches)}
          />
        )}
      </Panel>

      {/* Filter & search bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {filters.map((f) => {
            const countLabel =
              f.id === "due" && summary.dueAccountsCount > 0
                ? ` (${summary.dueAccountsCount})`
                : f.id === "overdue" && summary.overdueCount > 0
                  ? ` (${summary.overdueCount})`
                  : "";
            const sp = new URLSearchParams();
            if (f.id !== "all") sp.set("filter", f.id);
            if (batchId) sp.set("batch", batchId);
            if (q) sp.set("q", q);
            const href = sp.toString() ? `/admin/billing?${sp}` : "/admin/billing";
            return (
              <Link
                key={f.id}
                href={href}
                className={cn(
                  "shrink-0 rounded-full border px-4 py-1.5 text-sm font-medium",
                  filter === f.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-background text-muted-foreground hover:text-foreground"
                )}
              >
                {f.label}
                {countLabel}
              </Link>
            );
          })}
        </div>

        <form method="get" action="/admin/billing" className="grid w-full gap-2 sm:flex sm:w-auto sm:flex-wrap">
          {filter !== "all" && <input type="hidden" name="filter" value={filter} />}
          <select
            name="batch"
            defaultValue={batchId ?? ""}
            aria-label="Filter by batch"
            className="h-10 w-full max-w-full rounded-lg border border-input bg-background px-3 text-sm sm:w-auto sm:max-w-[200px]"
          >
            <option value="">All batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Name, ID or mobile…"
            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm sm:w-48"
          />
          <button type="submit" className={buttonClass({ variant: "outline", size: "sm", className: "h-10 px-4" })}>
            Filter
          </button>
        </form>
      </div>

      {/* Ledger list */}
      <Panel title={`Fee Ledger (${accounts.length})`}>
        {accounts.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="No fee records found"
            text={filter === "due" ? "Great! No student currently has a pending due." : "Admit a student above to create their fee ledger and invoice."}
          />
        ) : (
          <ul className="divide-y">
            {accounts.map((a) => {
              const isOverdue = a.due_amount > 0 && Boolean(a.due_date && a.due_date < today);
              const latestReceipt = a.receipts[0];
              const discount = Math.max(a.standard_fee - a.agreed_fee, 0);
              const waHref =
                a.due_amount > 0 && a.student?.phone
                  ? dueReminderWhatsappLink(a.student.phone, {
                      name: a.student.full_name,
                      courseTitle: a.course_title,
                      agreedFee: a.agreed_fee,
                      paidAmount: a.paid_amount,
                      dueAmount: a.due_amount,
                      dueDate: a.due_date,
                    })
                  : null;

              return (
                <li key={a.id} className="space-y-3 py-5 first:pt-0 last:pb-0">
                  <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">
                          {a.student?.full_name || "Deleted student"}
                        </p>
                        {a.student?.student_id && (
                          <span className="rounded bg-muted px-2 py-0.5 font-mono text-xs font-medium">
                            {a.student.student_id}
                          </span>
                        )}
                        <StatusBadge
                          status={a.due_amount <= 0 ? "completed" : isOverdue ? "failed" : "pending"}
                          label={a.due_amount <= 0 ? "Paid in full" : isOverdue ? "Overdue" : "Has due"}
                        />
                      </div>

                      <p className="text-sm text-muted-foreground">
                        {a.course_title}
                        {a.batch?.name && <> · {a.batch.name}</>}
                        {a.student?.phone && <> · {a.student.phone}</>}
                      </p>

                      <div className="flex flex-wrap gap-x-5 gap-y-1 pt-1 text-sm">
                        <span>
                          Fee: <strong className="font-mono">{formatTaka(a.agreed_fee)}</strong>
                          {discount > 0 && (
                            <span className="ml-1.5 text-xs text-muted-foreground line-through">
                              {formatTaka(a.standard_fee)}
                            </span>
                          )}
                        </span>
                        <span className="text-success">
                          Paid: <strong className="font-mono">{formatTaka(a.paid_amount)}</strong>
                        </span>
                        <span className={a.due_amount > 0 ? "font-semibold text-amber-700 dark:text-amber-300" : "text-muted-foreground"}>
                          Due: <strong className="font-mono">{formatTaka(a.due_amount)}</strong>
                        </span>
                        {a.due_amount > 0 && a.due_date && (
                          <span className={cn("text-xs", isOverdue ? "font-semibold text-destructive" : "text-muted-foreground")}>
                            Due date: {formatDate(a.due_date)}
                          </span>
                        )}
                      </div>
                      {a.notes && <p className="text-xs text-muted-foreground">Note: {a.notes}</p>}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {latestReceipt && (
                        <Link
                          href={`/admin/billing/invoice/${latestReceipt.id}`}
                          className={buttonClass({ variant: "outline", size: "sm", className: "h-9 gap-1.5 px-3" })}
                        >
                          <Printer className="size-3.5" aria-hidden />
                          Print {latestReceipt.receipt_no}
                        </Link>
                      )}
                      <Link
                        href={`/admin/billing/account/${a.id}`}
                        className={buttonClass({ variant: "outline", size: "sm", className: "h-9 gap-1.5 px-3" })}
                      >
                        <FileText className="size-3.5" aria-hidden />
                        Statement ({a.receipts.length})
                      </Link>
                      {waHref && (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={buttonClass({ variant: "outline", size: "sm", className: "h-9 gap-1.5 border-[#25D366]/40 px-3 text-[#128C7E]" })}
                        >
                          <MessageCircle className="size-3.5" aria-hidden />
                          Remind
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Inline actions */}
                  <div className="flex flex-wrap items-start gap-2">
                    {a.due_amount > 0 && (
                      <CollectDueInline accountId={a.id} dueAmount={a.due_amount} dueDate={a.due_date} />
                    )}
                    <EditFeeInline accountId={a.id} agreedFee={a.agreed_fee} dueDate={a.due_date} notes={a.notes} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
