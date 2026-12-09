import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/dal";
import { getFeeReceiptDetail } from "@/lib/billing";
import { DashboardSkeleton } from "@/components/dashboard/ui";
import { InvoiceView } from "@/components/shared/invoice-view";

export const metadata: Metadata = { title: "Print Invoice" };

type Props = { params: Promise<{ receiptId: string }> };

export default function AdminInvoicePage({ params }: Props) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <AdminInvoice params={params} />
    </Suspense>
  );
}

async function AdminInvoice({ params }: Props) {
  const { receiptId } = await params;
  await requireAdmin(`/admin/billing/invoice/${receiptId}`);
  const detail = await getFeeReceiptDetail(receiptId);
  if (!detail) notFound();

  return (
    <InvoiceView
      detail={detail}
      backHref="/admin/billing"
      backLabel="Back to Admission & Fees"
    />
  );
}
