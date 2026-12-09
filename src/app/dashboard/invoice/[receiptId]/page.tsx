import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/dal";
import { getFeeReceiptDetail } from "@/lib/billing";
import { DashboardSkeleton } from "@/components/dashboard/ui";
import { InvoiceView } from "@/components/shared/invoice-view";

export const metadata: Metadata = { title: "Fee Invoice" };

type Props = { params: Promise<{ receiptId: string }> };

export default function StudentInvoicePage({ params }: Props) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <StudentInvoice params={params} />
    </Suspense>
  );
}

async function StudentInvoice({ params }: Props) {
  const { receiptId } = await params;
  await requireUser(`/dashboard/invoice/${receiptId}`);
  const detail = await getFeeReceiptDetail(receiptId);
  if (!detail) notFound();

  return (
    <InvoiceView
      detail={detail}
      backHref="/dashboard/payments"
      backLabel="Back to Payments & Invoices"
    />
  );
}
