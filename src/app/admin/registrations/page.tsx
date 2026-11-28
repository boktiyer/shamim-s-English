import { Suspense } from "react";
import type { Metadata } from "next";
import { UserPlus } from "lucide-react";
import { requireAdmin } from "@/lib/auth/dal";
import { batchOptions, getAdminBatches, getRegistrations, PAGE_SIZE, type RegistrationRow } from "@/lib/admin/accounts-data";
import { approveRegistration, rejectRegistration } from "../account-actions";
import { DashboardSkeleton, EmptyState, PageHeader, Panel, formatDate } from "@/components/dashboard/ui";
import { FilterBar, Pagination, ResponsiveTable, StatusPill, pageParam, strParam, type Column } from "@/components/admin/ui";
import { AccountButton } from "@/components/admin/account-forms";

export const metadata: Metadata = { title: "Registrations" };

export default function RegistrationsPage({ searchParams }: PageProps<"/admin/registrations">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Registrations searchParams={searchParams} />
    </Suspense>
  );
}

const columns: Column<RegistrationRow>[] = [
  {
    header: "Applicant",
    primary: true,
    cell: (r) => (
      <div>
        <p className="font-medium">{r.full_name}</p>
        <p className="text-sm text-muted-foreground">{r.college ?? ""}</p>
        {r.profile && <p className="font-mono text-sm">{r.profile.student_id}</p>}
      </div>
    ),
  },
  { header: "Batch", cell: (r) => r.batch?.name ?? "—" },
  {
    header: "Contact",
    cell: (r) => (
      <div>
        <a href={`tel:${r.phone}`} className="underline-offset-4 hover:underline">{r.phone}</a>
        {r.email && <p className="text-xs text-muted-foreground">{r.email}</p>}
      </div>
    ),
  },
  {
    header: "Payment",
    cell: (r) =>
      r.payment_method ? (
        <span>
          <span className="capitalize">{r.payment_method}</span> · <span className="font-mono">{r.transaction_id ?? "no TrxID"}</span>
        </span>
      ) : (
        <span className="text-muted-foreground">Not paid</span>
      ),
  },
  { header: "Status", cell: (r) => <StatusPill status={r.status} /> },
  { header: "Received", cell: (r) => formatDate(r.created_at), hideOnMobile: true },
];

function actions(r: RegistrationRow) {
  if (r.status !== "pending") return null;
  return (
    <>
      <AccountButton action={approveRegistration} fields={{ id: r.id }} label="Approve" variant="default" confirmText={`Approve ${r.full_name}? A Student ID and password will be created.`} />
      <AccountButton action={rejectRegistration} fields={{ id: r.id }} label="Reject" variant="destructive" confirmText={`Reject ${r.full_name}'s request?`} />
    </>
  );
}

async function Registrations({ searchParams }: Pick<PageProps<"/admin/registrations">, "searchParams">) {
  await requireAdmin("/admin/registrations");
  const sp = await searchParams;
  const params = { q: strParam(sp.q), batch: strParam(sp.batch), status: strParam(sp.status) ?? "pending" };
  const page = pageParam(sp.page);
  const [batches, { rows, total }] = await Promise.all([getAdminBatches(), getRegistrations({ ...params, page })]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Registration requests"
        description="Requests from the website's Register page. Check the payment, then approve to create the Student ID and password."
      />
      <FilterBar
        q={params.q}
        searchPlaceholder="Name, phone or transaction ID"
        filters={[
          { name: "batch", label: "Batches", value: params.batch, options: batchOptions(batches) },
          {
            name: "status",
            label: "Statuses",
            value: params.status,
            options: [
              { value: "pending", label: "Pending" },
              { value: "approved", label: "Approved" },
              { value: "rejected", label: "Rejected" },
            ],
          },
        ]}
      />
      {rows.length ? (
        <ResponsiveTable columns={columns} rows={rows} rowKey={(r) => r.id} actions={actions} caption="Registration requests" />
      ) : (
        <Panel>
          <EmptyState icon={UserPlus} title="Nothing here" text={params.status === "pending" ? "No requests are waiting. New ones appear when students register on the website." : "No requests match these filters."} />
        </Panel>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/admin/registrations" params={params} />
    </div>
  );
}
