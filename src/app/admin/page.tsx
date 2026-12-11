import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowRight, BadgeCheck, CalendarClock, ClipboardList, Clock, FilePlus2, PenLine, Receipt, UserPlus, Users, Wallet,
} from "lucide-react";
import { requireAdmin } from "@/lib/auth/dal";
import { getPayments, getStats } from "@/lib/admin/data";
import { getDashboardData } from "@/lib/admin/accounts-data";
import { getAdminFeeKpi } from "@/lib/billing";
import { formatTaka } from "@/lib/format";
import { DashboardSkeleton, EmptyState, PageHeader, Panel, formatDate } from "@/components/dashboard/ui";
import { KpiCard } from "@/components/admin/ui";
import { PaymentRow } from "./payments/payment-row";

export default function AdminHome() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Overview />
    </Suspense>
  );
}

const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });

async function Overview() {
  const admin = await requireAdmin("/admin");
  const [d, stats, pending, feeKpi] = await Promise.all([
    getDashboardData(),
    getStats(),
    getPayments("pending", 5),
    getAdminFeeKpi(),
  ]);

  const quickActions = [
    { href: "/admin/billing", label: "Admission & Fees", icon: Receipt },
    { href: "/admin/students#add", label: "Add student", icon: UserPlus },
    { href: "/admin/registrations", label: "Review registrations", icon: BadgeCheck },
    { href: "/admin/exams/new", label: "New exam", icon: FilePlus2 },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title={`Welcome, ${admin.full_name.split(" ")[0] || "Admin"}`} description={`Admin Panel · ${formatDate(new Date().toISOString())}`} />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard icon={Users} label="Total students" value={d.students} href="/admin/students" />
        <KpiCard
          icon={Clock}
          label="Pending approvals"
          value={d.pendingRequests + d.pendingPayments}
          href={d.pendingRequests ? "/admin/registrations" : "/admin/payments"}
          tone={d.pendingRequests + d.pendingPayments ? "warning" : "primary"}
        />
        <KpiCard
          icon={Receipt}
          label={`Total due (${feeKpi.dueStudentsCount})`}
          value={formatTaka(feeKpi.totalDue)}
          href="/admin/billing?filter=due"
          tone={feeKpi.totalDue > 0 ? "warning" : "success"}
        />
        <KpiCard icon={ClipboardList} label="Active exams" value={d.activeExams} href="/admin/exams" tone="success" />
        <KpiCard icon={PenLine} label="Exam attempts today" value={d.attemptsToday} href="/admin/results" />
      </div>

      <section aria-label="Quick actions" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {quickActions.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="flex min-h-14 min-w-0 items-center gap-3 rounded-xl border bg-background px-3 text-sm leading-tight font-semibold hover:border-primary/40 hover:bg-accent sm:px-4"
          >
            <Icon className="size-5 shrink-0 text-primary" aria-hidden />
            {label}
          </Link>
        ))}
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel
          title="Recent registration requests"
          action={<Link href="/admin/registrations" className="flex items-center gap-1 text-sm font-medium text-primary hover:underline">All <ArrowRight className="size-4" aria-hidden /></Link>}
        >
          {d.recent.length ? (
            <ul className="divide-y">
              {d.recent.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{r.full_name}</p>
                    <p className="text-sm text-muted-foreground">{r.batch?.name ?? "—"} · {r.phone}</p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatDate(r.created_at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={UserPlus} title="No pending requests" text="New registrations from the website appear here." />
          )}
        </Panel>

        <Panel
          title="Upcoming exams"
          action={<Link href="/admin/exams" className="flex items-center gap-1 text-sm font-medium text-primary hover:underline">All exams <ArrowRight className="size-4" aria-hidden /></Link>}
        >
          {d.upcoming.length ? (
            <ul className="divide-y">
              {d.upcoming.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-3">
                  <Link href={`/admin/exams/${e.id}`} className="min-w-0 truncate font-medium hover:underline">{e.title}</Link>
                  <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                    <CalendarClock className="size-3.5" aria-hidden />
                    {e.start_at ? dateTime.format(new Date(e.start_at)) : "—"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={ClipboardList} title="No upcoming exams" text="Scheduled exams appear here." cta={{ href: "/admin/exams/new", label: "Create an exam" }} />
          )}
        </Panel>
      </div>

      <Panel
        title="Course payments waiting for approval"
        action={
          <Link href="/admin/payments" className="flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            All approvals <ArrowRight className="size-4" aria-hidden />
          </Link>
        }
      >
        {pending.length ? (
          <ul className="divide-y">
            {pending.map((p) => (
              <PaymentRow key={p.id} payment={p} />
            ))}
          </ul>
        ) : (
          <EmptyState icon={BadgeCheck} title="All caught up" text="No payments are waiting for approval." />
        )}
      </Panel>

      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Wallet className="size-4" aria-hidden /> Approved course revenue: <strong className="text-foreground">{formatTaka(stats.revenue)}</strong> · Active course enrollments: {stats.activeEnrollments}
      </p>
    </div>
  );
}
