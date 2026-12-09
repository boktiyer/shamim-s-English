import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Clock } from "lucide-react";
import { getSiteConfig } from "@/lib/site-settings";
import { paymentMethodLabels, type InvoiceDetail } from "@/lib/billing";
import { formatTaka } from "@/lib/format";
import { buttonClass } from "@/lib/button-class";
import { PrintButton } from "./print-button";

const dhakaDateTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Dhaka",
});

const dhakaDate = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "Asia/Dhaka",
});

/**
 * Print-ready Money Receipt / Fee Invoice for both Admin and Student views.
 * Uses print:hidden on action buttons; site chrome is hidden via @media print.
 */
export async function InvoiceView({
  detail,
  backHref,
  backLabel = "Back",
}: {
  detail: InvoiceDetail;
  backHref: string;
  backLabel?: string;
}) {
  const cfg = await getSiteConfig();
  const { account, receipt, receipts } = detail;
  const student = account.student;
  const discount = Math.max(account.standard_fee - account.agreed_fee, 0);
  const isPaid = account.due_amount <= 0;
  const issuedAt = receipt ? receipt.paid_at : account.updated_at;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {/* Top action bar (hidden when printing) */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={backHref} className={buttonClass({ variant: "outline", size: "lg", className: "h-10 gap-2 px-4" })}>
          <ArrowLeft className="size-4" aria-hidden />
          {backLabel}
        </Link>
        <PrintButton label={receipt ? "Print Invoice / Save PDF" : "Print Fee Statement"} />
      </div>

      {/* Printable sheet */}
      <article className="invoice-sheet overflow-hidden rounded-2xl border bg-background shadow-sm print:rounded-none print:border-0 print:shadow-none">
        {/* Header */}
        <header className="flex flex-col justify-between gap-4 bg-brand-gradient p-6 text-white sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="relative size-12 shrink-0 overflow-hidden rounded-xl bg-white p-1">
              <Image src="/images/logo.png" alt={cfg.name} fill sizes="48px" className="object-contain p-1" />
            </div>
            <div>
              <h1 className="font-heading text-xl font-bold text-white">{cfg.name}</h1>
              <p className="text-xs text-white/85">{cfg.address.full}</p>
              <p className="text-xs text-white/85">Phone: {cfg.contact.phone}</p>
            </div>
          </div>

          <div className="sm:text-right">
            <p className="inline-block rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wider uppercase">
              {receipt ? "Money Receipt / Invoice" : "Fee Statement"}
            </p>
            {receipt && (
              <p className="mt-1.5 font-mono text-lg font-bold tracking-wide text-highlight">
                {receipt.receipt_no}
              </p>
            )}
            <p className="mt-0.5 text-xs text-white/80">
              Date: {dhakaDateTime.format(new Date(issuedAt))}
            </p>
          </div>
        </header>

        <div className="space-y-6 p-6">
          {/* Student & course meta */}
          <div className="grid gap-4 rounded-xl border bg-muted/30 p-4 sm:grid-cols-2">
            <dl className="space-y-1.5 text-sm">
              <div className="flex gap-2">
                <dt className="w-24 shrink-0 text-muted-foreground">Student:</dt>
                <dd className="font-semibold">{student?.full_name || "—"}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="w-24 shrink-0 text-muted-foreground">Student ID:</dt>
                <dd className="font-mono font-semibold">{student?.student_id || "—"}</dd>
              </div>
              {student?.phone && (
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 text-muted-foreground">Mobile:</dt>
                  <dd>{student.phone}</dd>
                </div>
              )}
              {student?.college && (
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 text-muted-foreground">College:</dt>
                  <dd>{student.college}</dd>
                </div>
              )}
            </dl>

            <dl className="space-y-1.5 text-sm">
              <div className="flex gap-2">
                <dt className="w-24 shrink-0 text-muted-foreground">Course:</dt>
                <dd className="font-semibold">{account.course_title}</dd>
              </div>
              {account.batch?.name && (
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 text-muted-foreground">Batch:</dt>
                  <dd>{account.batch.name}</dd>
                </div>
              )}
              {receipt && (
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 text-muted-foreground">Paid via:</dt>
                  <dd>
                    {paymentMethodLabels[receipt.method] ?? receipt.method}
                    {receipt.transaction_id ? ` (TrxID: ${receipt.transaction_id})` : ""}
                  </dd>
                </div>
              )}
              <div className="flex items-center gap-2 pt-1">
                <dt className="w-24 shrink-0 text-muted-foreground">Status:</dt>
                <dd>
                  {isPaid ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2.5 py-0.5 text-xs font-bold text-success">
                      <CheckCircle2 className="size-3.5" aria-hidden />
                      PAID IN FULL
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                      <Clock className="size-3.5" aria-hidden />
                      PARTIAL / DUE
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </div>

          {/* Fee breakdown */}
          <div className="overflow-hidden rounded-xl border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs font-semibold text-muted-foreground uppercase">
                <tr>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                <tr>
                  <td className="px-4 py-3">Standard Course Fee ({account.course_title})</td>
                  <td className="px-4 py-3 text-right font-mono">{formatTaka(account.standard_fee)}</td>
                </tr>
                {discount > 0 && (
                  <tr className="text-success">
                    <td className="px-4 py-3">Special Fee Waiver / Discount</td>
                    <td className="px-4 py-3 text-right font-mono">− {formatTaka(discount)}</td>
                  </tr>
                )}
                <tr className="bg-muted/20 font-semibold">
                  <td className="px-4 py-3">Net Payable Fee (Agreed Fee)</td>
                  <td className="px-4 py-3 text-right font-mono">{formatTaka(account.agreed_fee)}</td>
                </tr>
                {receipt && (
                  <tr className="bg-primary/5 font-bold text-primary">
                    <td className="px-4 py-3">
                      This Payment ({receipt.receipt_no})
                      {receipt.notes && <span className="block text-xs font-normal text-muted-foreground">{receipt.notes}</span>}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-base">{formatTaka(receipt.amount)}</td>
                  </tr>
                )}
                <tr>
                  <td className="px-4 py-3">Total Paid So Far</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold text-success">
                    {formatTaka(account.paid_amount)}
                  </td>
                </tr>
                <tr className={isPaid ? "bg-success/10 font-bold text-success" : "bg-amber-500/10 font-bold text-amber-900 dark:text-amber-200"}>
                  <td className="px-4 py-3.5">
                    Remaining Due (বকেয়া)
                    {!isPaid && account.due_date && (
                      <span className="ml-2 text-xs font-medium">
                        (Due date: {dhakaDate.format(new Date(`${account.due_date}T00:00:00+06:00`))})
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-lg">{formatTaka(account.due_amount)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {account.notes && (
            <p className="rounded-lg bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
              <strong>Note:</strong> {account.notes}
            </p>
          )}

          {/* Payment history */}
          {receipts.length > 0 && (
            <div>
              <h2 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Payment Installment History
              </h2>
              <div className="overflow-hidden rounded-xl border">
                <table className="w-full text-xs sm:text-sm">
                  <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Invoice No</th>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Method</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {receipts.map((r) => (
                      <tr key={r.id} className={receipt?.id === r.id ? "bg-primary/5 font-semibold" : undefined}>
                        <td className="px-3 py-2 font-mono">{r.receipt_no}</td>
                        <td className="px-3 py-2">{dhakaDate.format(new Date(r.paid_at))}</td>
                        <td className="px-3 py-2">
                          {paymentMethodLabels[r.method] ?? r.method}
                          {r.transaction_id ? ` · ${r.transaction_id}` : ""}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">{formatTaka(r.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Signatures */}
          <div className="grid grid-cols-2 gap-8 pt-10 text-center text-xs text-muted-foreground">
            <div>
              <div className="mx-auto mb-1.5 w-40 border-b border-foreground/40" />
              <p>Student Signature</p>
            </div>
            <div>
              <div className="mx-auto mb-1.5 w-44 border-b border-foreground/40" />
              <p>Authorized Signature ({cfg.teacherName})</p>
            </div>
          </div>

          <p className="border-t pt-3 text-center text-[11px] text-muted-foreground">
            Computer-generated fee receipt from {cfg.name}. Keep this invoice for future reference.
          </p>
        </div>
      </article>
    </div>
  );
}
