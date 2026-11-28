import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { FileUp, UserPlus, Users } from "lucide-react";
import { requireAdmin } from "@/lib/auth/dal";
import { batchOptions, getAdminBatches, getStudentsPage, PAGE_SIZE, type AdminStudentRow } from "@/lib/admin/accounts-data";
import { forceLogout, resetPassword, setAccountStatus } from "../account-actions";
import { DashboardSkeleton, EmptyState, PageHeader, Panel, formatDate } from "@/components/dashboard/ui";
import { FilterBar, Pagination, ResponsiveTable, StatusPill, pageParam, strParam, type Column } from "@/components/admin/ui";
import { AccountButton } from "@/components/admin/account-forms";
import { AddStudentForm } from "@/components/admin/student-forms";
import { buttonClass } from "@/lib/button-class";

export const metadata: Metadata = { title: "Students" };

export default function StudentsPage({ searchParams }: PageProps<"/admin/students">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Students searchParams={searchParams} />
    </Suspense>
  );
}

const columns: Column<AdminStudentRow>[] = [
  {
    header: "Student",
    primary: true,
    cell: (s) => (
      <div>
        <p className="font-medium">{s.full_name || "—"}</p>
        <p className="font-mono text-sm text-muted-foreground">{s.student_id}</p>
        {s.must_change_password && <p className="text-xs text-amber-700">Temporary password</p>}
        {s.locked_until && new Date(s.locked_until) > new Date() && <p className="text-xs text-destructive">Locked (too many attempts)</p>}
      </div>
    ),
  },
  { header: "Batch", cell: (s) => s.batch?.name ?? <span className="text-muted-foreground">—</span> },
  {
    header: "Contact",
    cell: (s) => (
      <div>
        <p>{s.phone ?? "—"}</p>
        {s.contact_email && <p className="text-xs text-muted-foreground">{s.contact_email}</p>}
      </div>
    ),
  },
  { header: "Status", cell: (s) => <StatusPill status={s.account_status} /> },
  { header: "Last login", cell: (s) => (s.last_login_at ? formatDate(s.last_login_at) : "Never"), hideOnMobile: true },
];

function actions(s: AdminStudentRow) {
  return (
    <>
      <AccountButton action={resetPassword} fields={{ id: s.id }} label="Reset password" confirmText={`Reset ${s.student_id}'s password? They will be logged out.`} />
      <AccountButton action={forceLogout} fields={{ id: s.id }} label="Log out" confirmText={`Log ${s.student_id} out of all devices?`} />
      {s.account_status === "suspended" ? (
        <AccountButton action={setAccountStatus} fields={{ id: s.id, status: "active" }} label="Activate" />
      ) : (
        <AccountButton action={setAccountStatus} fields={{ id: s.id, status: "suspended" }} label="Suspend" variant="destructive" confirmText={`Suspend ${s.student_id}? They will be logged out and blocked from exams.`} />
      )}
    </>
  );
}

async function Students({ searchParams }: Pick<PageProps<"/admin/students">, "searchParams">) {
  await requireAdmin("/admin/students");
  const sp = await searchParams;
  const params = { q: strParam(sp.q), batch: strParam(sp.batch), status: strParam(sp.status) };
  const page = pageParam(sp.page);
  const [batches, { rows, total }] = await Promise.all([getAdminBatches(), getStudentsPage({ ...params, page })]);
  const options = batchOptions(batches);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Students"
        description="Create accounts, reset passwords, suspend or log students out."
        action={
          <Link href="/admin/students/import" className={buttonClass({ variant: "outline", size: "lg", className: "h-11 px-4" })}>
            <FileUp data-icon="inline-start" aria-hidden /> Import CSV
          </Link>
        }
      />

      <Panel>
        <details id="add" className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold">
            <UserPlus className="size-5 text-primary" aria-hidden /> Add a student
            <span className="ml-auto text-sm font-normal text-muted-foreground group-open:hidden">Open</span>
          </summary>
          <div className="mt-4">
            <AddStudentForm batches={options} />
          </div>
        </details>
      </Panel>

      <FilterBar
        q={params.q}
        searchPlaceholder="Name, Student ID, phone or email"
        filters={[
          { name: "batch", label: "Batches", value: params.batch, options },
          { name: "status", label: "Statuses", value: params.status, options: [{ value: "active", label: "Active" }, { value: "suspended", label: "Suspended" }] },
        ]}
      />

      {rows.length ? (
        <ResponsiveTable columns={columns} rows={rows} rowKey={(s) => s.id} actions={actions} caption="Students" />
      ) : (
        <Panel>
          <EmptyState icon={Users} title="No students found" text={params.q || params.batch || params.status ? "Try different filters." : "Add a student or approve a registration request."} />
        </Panel>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/admin/students" params={params} />
    </div>
  );
}
