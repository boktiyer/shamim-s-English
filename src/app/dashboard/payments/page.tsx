import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CreditCard, Printer } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { getBookOrders, getPayments } from "@/lib/dashboard/data";
import { getMyFeeAccounts, paymentMethodLabels } from "@/lib/billing";
import { formatTaka } from "@/lib/format";
import { buttonClass } from "@/lib/button-class";
import { DashboardSkeleton, EmptyState, PageHeader, Panel, StatusBadge, formatDate } from "@/components/dashboard/ui";

export const metadata: Metadata = { title: "Payments & Orders" };

const methodLabels: Record<string, string> = {
  bkash: "bKash", nagad: "Nagad", rocket: "Rocket", card: "Card", bank: "Bank", cash: "Cash", sslcommerz: "Online (SSLCommerz)",
};

export default function PaymentsPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Payments />
    </Suspense>
  );
}

async function Payments() {
  await requireUser("/dashboard/payments");
  const [payments, orders, { accounts: feeAccounts, summary: feeSummary }] = await Promise.all([
    getPayments(),
    getBookOrders(),
    getMyFeeAccounts(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title="Payments, Dues & Invoices" description="Your course fees, due balance, printable invoices, and book orders." />

      {feeAccounts.length > 0 && (
        <>
          <dl className="grid grid-cols-3 gap-3 sm:gap-4">
            <div className="rounded-2xl border bg-card p-4">
              <dt className="text-xs text-muted-foreground sm:text-sm">Total Course Fee</dt>
              <dd className="mt-1 font-heading text-lg font-bold sm:text-2xl">{formatTaka(feeSummary.totalAgreed)}</dd>
            </div>
            <div className="rounded-2xl border bg-card p-4">
              <dt className="text-xs text-muted-foreground sm:text-sm">Total Paid</dt>
              <dd className="mt-1 font-heading text-lg font-bold text-success sm:text-2xl">{formatTaka(feeSummary.totalPaid)}</dd>
            </div>
            <div className="rounded-2xl border bg-card p-4">
              <dt className="text-xs text-muted-foreground sm:text-sm">Total Due (বকেয়া)</dt>
              <dd
                className={
                  feeSummary.totalDue > 0
                    ? "mt-1 font-heading text-lg font-bold text-amber-700 dark:text-amber-300 sm:text-2xl"
                    : "mt-1 font-heading text-lg font-bold text-success sm:text-2xl"
                }
              >
                {formatTaka(feeSummary.totalDue)}
              </dd>
            </div>
          </dl>

          <Panel title="Course Fees & Printable Invoices">
            <ul className="divide-y">
              {feeAccounts.map((acc) => {
                const discount = Math.max(acc.standard_fee - acc.agreed_fee, 0);
                return (
                  <li key={acc.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="font-semibold">{acc.course_title}</p>
                        {acc.batch?.name && <p className="text-xs text-muted-foreground">{acc.batch.name}</p>}
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                          <span>
                            Fee: <strong className="font-mono">{formatTaka(acc.agreed_fee)}</strong>
                            {discount > 0 && (
                              <span className="ml-1.5 text-xs text-muted-foreground line-through">
                                {formatTaka(acc.standard_fee)}
                              </span>
                            )}
                          </span>
                          <span className="text-success">
                            Paid: <strong className="font-mono">{formatTaka(acc.paid_amount)}</strong>
                          </span>
                          <span className={acc.due_amount > 0 ? "font-semibold text-amber-700 dark:text-amber-300" : "text-success"}>
                            Due: <strong className="font-mono">{formatTaka(acc.due_amount)}</strong>
                          </span>
                        </div>
                        {acc.due_amount > 0 && acc.due_date && (
                          <p className="text-xs text-muted-foreground">Next due date: {formatDate(acc.due_date)}</p>
                        )}
                      </div>
                      <StatusBadge
                        status={acc.due_amount <= 0 ? "completed" : "pending"}
                        label={acc.due_amount <= 0 ? "Paid in full" : "Due"}
                      />
                    </div>

                    {acc.receipts.length > 0 && (
                      <div className="rounded-xl bg-muted/40 p-3">
                        <p className="mb-2 text-xs font-semibold text-muted-foreground uppercase">Receipts / Invoices</p>
                        <ul className="divide-y">
                          {acc.receipts.map((r) => (
                            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0 text-sm">
                              <div>
                                <span className="font-mono font-semibold">{r.receipt_no}</span>
                                <span className="ml-2 text-xs text-muted-foreground">
                                  {formatDate(r.paid_at)} · {paymentMethodLabels[r.method] ?? r.method}
                                </span>
                              </div>
                              <div className="flex items-center gap-3">
                                <span className="font-mono font-semibold">{formatTaka(r.amount)}</span>
                                <Link
                                  href={`/dashboard/invoice/${r.id}`}
                                  className={buttonClass({ variant: "outline", size: "sm", className: "h-8 gap-1.5 px-3 text-xs" })}
                                >
                                  <Printer className="size-3.5" aria-hidden />
                                  Print Invoice
                                </Link>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Panel>
        </>
      )}

      {orders.length > 0 && (
        <Panel title="Book orders">
          <ul className="divide-y">
            {orders.map((o) => (
              <li key={o.id} className="grid gap-2 py-4 first:pt-0 last:pb-0 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-4">
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {o.book_title} × {o.quantity}
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    <span className="font-mono">{o.order_no}</span> · {formatDate(o.created_at)}
                    {o.status === "pending" && o.payment?.status === "pending" && <> · payment being verified</>}
                  </p>
                  {o.admin_note && <p className="mt-1 text-sm">{o.admin_note}</p>}
                </div>
                <div className="flex items-center gap-3 sm:justify-end">
                  <span className="font-heading text-lg font-bold">{Number(o.total) ? formatTaka(Number(o.total)) : "Free"}</span>
                  <StatusBadge status={o.status} label={o.status === "pending" ? "Processing" : undefined} />
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {payments.length > 0 && (orders.length > 0 || feeAccounts.length > 0) && <h2 className="text-h3">Online &amp; manual payment history</h2>}
      {payments.length === 0 && feeAccounts.length === 0 && orders.length === 0 ? (
        <EmptyState icon={CreditCard} title="No payments yet" text="Payments you make for courses and books will be listed here." />
      ) : payments.length > 0 ? (
        <Panel className="p-0 sm:p-0">
          <ul className="divide-y">
            {payments.map((p) => (
              <li key={p.id} className="grid gap-2 p-4 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-4 sm:p-5">
                <div className="min-w-0">
                  <p className="truncate font-medium">{p.course?.title ?? p.book?.title ?? "Payment"}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {formatDate(p.created_at)} · {methodLabels[p.method] ?? p.method}
                    {p.transaction_id && <> · TrxID <span className="font-mono">{p.transaction_id}</span></>}
                  </p>
                </div>
                <div className="flex items-center gap-3 sm:justify-end">
                  <span className="font-heading text-lg font-bold">{formatTaka(Number(p.amount))}</span>
                  <StatusBadge
                    status={p.status === "pending" && p.method === "sslcommerz" && p.gateway_status !== "HIGH_RISK" ? "expired" : p.status}
                    label={p.status === "pending" && p.method === "sslcommerz" && p.gateway_status !== "HIGH_RISK" ? "Not completed" : undefined}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}
