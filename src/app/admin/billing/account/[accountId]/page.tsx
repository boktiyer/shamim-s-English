import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Printer } from "lucide-react";
import { requireAdmin } from "@/lib/auth/dal";
import { getFeeAccountDetail, paymentMethodLabels } from "@/lib/billing";
import { deleteFeeReceipt } from "@/app/admin/billing/actions";
import { formatTaka } from "@/lib/format";
import { buttonClass } from "@/lib/button-class";
import { ActionButton } from "@/components/admin/forms";
import { CollectDueInline, EditFeeInline } from "@/components/admin/billing-forms";
import { DashboardSkeleton, Panel, formatDate } from "@/components/dashboard/ui";
import { InvoiceView } from "@/components/shared/invoice-view";

export const metadata: Metadata = { title: "Fee Statement" };

type Props = { params: Promise<{ accountId: string }> };

export default function AdminAccountPage({ params }: Props) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <AdminAccount params={params} />
    </Suspense>
  );
}

async function AdminAccount({ params }: Props) {
  const { accountId } = await params;
  await requireAdmin(`/admin/billing/account/${accountId}`);
  const detail = await getFeeAccountDetail(accountId);
  if (!detail) notFound();

  const { account, receipts } = detail;

  return (
    <div className="space-y-6">
      {/* Quick controls (hidden when printing) */}
      <div className="mx-auto max-w-3xl space-y-4 print:hidden">
        <Panel title="Manage Fee & Receipts">
          <div className="flex flex-wrap gap-2">
            {account.due_amount > 0 && (
              <CollectDueInline accountId={account.id} dueAmount={account.due_amount} dueDate={account.due_date} />
            )}
            <EditFeeInline
              accountId={account.id}
              agreedFee={account.agreed_fee}
              dueDate={account.due_date}
              notes={account.notes}
            />
          </div>

          {receipts.length > 0 && (
            <ul className="mt-4 divide-y border-t pt-3">
              {receipts.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                  <div>
                    <span className="font-mono font-semibold">{r.receipt_no}</span>
                    <span className="ml-2 text-muted-foreground">
                      {formatDate(r.paid_at)} · {paymentMethodLabels[r.method] ?? r.method}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold">{formatTaka(r.amount)}</span>
                    <Link
                      href={`/admin/billing/invoice/${r.id}`}
                      className={buttonClass({ variant: "outline", size: "sm", className: "h-9 gap-1.5 px-3" })}
                    >
                      <Printer className="size-3.5" aria-hidden />
                      Print Invoice
                    </Link>
                    <ActionButton
                      action={deleteFeeReceipt}
                      fields={{ id: r.id }}
                      label="Delete"
                      variant="destructive"
                      confirmText={`Remove receipt ${r.receipt_no}? The paid amount will be deducted and due balance updated.`}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* Printable statement */}
      <InvoiceView detail={detail} backHref="/admin/billing" backLabel="Back to Admission & Fees" />
    </div>
  );
}
