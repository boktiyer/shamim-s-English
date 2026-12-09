"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Banknote, FileText, LoaderCircle, Pencil, Printer, UserCheck, UserPlus } from "lucide-react";
import { admitAndBillStudent, collectDuePayment, updateFeeAccount, type BillingActionState } from "@/app/admin/billing/actions";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/auth/form-parts";
import { formatTaka } from "@/lib/format";
import { buttonClass } from "@/lib/button-class";
import { cn } from "@/lib/utils";
import { CredentialsPanel } from "./account-forms";
import { Checkbox, Field, Select, TextInput } from "./fields";
import { useActionToast } from "./toast";

type CourseOption = { id: string; title: string; price: number };
type BatchOption = { value: string; label: string };

const methodOptions = [
  { value: "cash", label: "Cash (হাতে নগদ)" },
  { value: "bkash", label: "bKash" },
  { value: "nagad", label: "Nagad" },
  { value: "rocket", label: "Rocket" },
  { value: "bank", label: "Bank Transfer" },
  { value: "card", label: "Card" },
];

const err = (s: BillingActionState, k: string) =>
  s.fieldErrors?.[k]?.[0] ? <span className="text-xs text-destructive">{s.fieldErrors[k]![0]}</span> : null;

export function AdmissionBillingForm({
  courses,
  batches,
}: {
  courses: CourseOption[];
  batches: BatchOption[];
}) {
  const [state, formAction, pending] = useActionState(admitAndBillStudent, {});
  useActionToast(state);

  const [mode, setMode] = useState<"new" | "existing">("new");
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [standardFee, setStandardFee] = useState(courses[0] ? String(courses[0].price) : "8000");
  const [agreedFee, setAgreedFee] = useState(courses[0] ? String(courses[0].price) : "8000");
  const [paidNow, setPaidNow] = useState("");

  function onCourseChange(nextId: string) {
    setCourseId(nextId);
    const found = courses.find((c) => c.id === nextId);
    if (found) {
      setStandardFee(String(found.price));
      setAgreedFee(String(found.price));
    }
  }

  const stdNum = Math.max(0, Number(standardFee) || 0);
  const agreedNum = Math.max(0, Number(agreedFee) || 0);
  const paidNum = Math.max(0, Number(paidNow) || 0);
  const discount = Math.max(stdNum - agreedNum, 0);
  const remainingDue = Math.max(agreedNum - paidNum, 0);

  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-xl border bg-muted/50 p-1">
        <button
          type="button"
          onClick={() => setMode("new")}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors",
            mode === "new" ? "bg-background text-primary shadow-xs" : "text-muted-foreground hover:text-foreground"
          )}
        >
          <UserPlus className="size-4" aria-hidden />
          New Student Admission
        </button>
        <button
          type="button"
          onClick={() => setMode("existing")}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors",
            mode === "existing" ? "bg-background text-primary shadow-xs" : "text-muted-foreground hover:text-foreground"
          )}
        >
          <UserCheck className="size-4" aria-hidden />
          Existing Student Fee
        </button>
      </div>

      <form action={formAction} className="space-y-5">
        <input type="hidden" name="mode" value={mode} />

        {state.error && <FormAlert type="error">{state.error}</FormAlert>}
        {state.success && (
          <div className="space-y-3 rounded-xl border border-success/30 bg-success/10 p-4">
            <p className="text-sm font-semibold text-success">{state.success}</p>
            <div className="flex flex-wrap gap-2">
              {state.receiptId && (
                <Link
                  href={`/admin/billing/invoice/${state.receiptId}`}
                  className={buttonClass({ size: "lg", className: "h-10 gap-2 px-4" })}
                >
                  <Printer className="size-4" aria-hidden />
                  Print Invoice ({state.receiptNo})
                </Link>
              )}
              {state.accountId && (
                <Link
                  href={`/admin/billing/account/${state.accountId}`}
                  className={buttonClass({ variant: "outline", size: "lg", className: "h-10 gap-2 px-4" })}
                >
                  <FileText className="size-4" aria-hidden />
                  Full Statement
                </Link>
              )}
            </div>
          </div>
        )}

        {state.credentials && <CredentialsPanel credentials={state.credentials} />}

        {/* Student details */}
        {mode === "new" ? (
          <div className="grid gap-4 rounded-xl border bg-muted/20 p-4 sm:grid-cols-2">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase sm:col-span-2">
              1. Student Details (নতুন ভর্তি)
            </p>
            <Field label="Full name">
              <TextInput name="fullName" required placeholder="e.g. Nusrat Jahan" />
              {err(state, "fullName")}
            </Field>
            <Field label="Mobile number">
              <TextInput name="phone" type="tel" inputMode="tel" required placeholder="01712345678" />
              {err(state, "phone")}
            </Field>
            <Field label="College (optional)">
              <TextInput name="college" placeholder="e.g. Chittagong College" />
            </Field>
            <Field label="Email (optional)">
              <TextInput name="email" type="email" placeholder="student@example.com" />
              {err(state, "email")}
            </Field>
            <Field label="Batch" className="sm:col-span-2">
              <Select
                name="batchId"
                required
                defaultValue={batches[0]?.value ?? ""}
                options={[{ value: "", label: "Choose a batch" }, ...batches]}
              />
              {err(state, "batchId")}
            </Field>
          </div>
        ) : (
          <div className="grid gap-4 rounded-xl border bg-muted/20 p-4 sm:grid-cols-2">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase sm:col-span-2">
              1. Existing Student (পুরাতন স্টুডেন্ট)
            </p>
            <Field label="Student ID">
              <TextInput name="student_id" required placeholder="e.g. SE2600001" className="font-mono uppercase" />
              {err(state, "student_id")}
            </Field>
            <Field label="Batch (optional override)">
              <Select name="batchId" options={[{ value: "", label: "Keep student's batch" }, ...batches]} />
            </Field>
          </div>
        )}

        {/* Fee & payment details */}
        <div className="grid gap-4 rounded-xl border bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase sm:col-span-2 lg:col-span-3">
            2. Course Fee &amp; Payment (ফি, ডিসকাউন্ট ও জমা)
          </p>

          <Field label="Course">
            <select
              name="course_id"
              value={courseId}
              onChange={(e) => onCourseChange(e.target.value)}
              className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <option value="">Custom / Offline Batch Only</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({formatTaka(c.price)})
                </option>
              ))}
            </select>
          </Field>

          <Field label="Fee label / Course name (optional)">
            <TextInput name="course_title" placeholder="Auto-filled from course" />
            {err(state, "course_title")}
          </Field>

          <Field label="Standard fee (৳)">
            <TextInput
              name="standard_fee"
              type="number"
              min={0}
              step="1"
              required
              value={standardFee}
              onChange={(e) => setStandardFee(e.target.value)}
            />
            {err(state, "standard_fee")}
          </Field>

          <Field label="Agreed fee for this student (৳)">
            <TextInput
              name="agreed_fee"
              type="number"
              min={0}
              step="1"
              required
              value={agreedFee}
              onChange={(e) => setAgreedFee(e.target.value)}
            />
            {err(state, "agreed_fee")}
          </Field>

          <Field label="Paid now (৳)">
            <TextInput
              name="paid_now"
              type="number"
              min={0}
              step="1"
              placeholder="0"
              value={paidNow}
              onChange={(e) => setPaidNow(e.target.value)}
            />
            {err(state, "paid_now")}
          </Field>

          <Field label="Payment method">
            <Select name="method" defaultValue="cash" options={methodOptions} />
          </Field>

          <Field label="TrxID (if bKash/Nagad)">
            <TextInput name="transaction_id" placeholder="Optional" className="font-mono uppercase" />
          </Field>

          <Field label="Next due date (if partial)">
            <TextInput name="due_date" type="date" />
            {err(state, "due_date")}
          </Field>

          <Field label="Note (optional)">
            <TextInput name="notes" placeholder="e.g. Discount approved by Shamim Sir" />
          </Field>

          {courseId && (
            <div className="sm:col-span-2 lg:col-span-3">
              <Checkbox
                name="grant_access"
                label="Also unlock online lessons & batch exams for this course immediately"
                defaultChecked
              />
            </div>
          )}

          {/* Live fee preview */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-background p-3 text-sm sm:col-span-2 lg:col-span-3">
            <span>
              Agreed: <strong className="font-mono">{formatTaka(agreedNum)}</strong>
            </span>
            {discount > 0 && (
              <span className="rounded-full bg-success/10 px-2.5 py-0.5 text-xs font-semibold text-success">
                Discount: {formatTaka(discount)}
              </span>
            )}
            <span>
              Paid Now: <strong className="font-mono text-success">{formatTaka(paidNum)}</strong>
            </span>
            <span
              className={cn(
                "ml-auto rounded-full px-3 py-1 text-xs font-bold",
                remainingDue > 0 ? "bg-amber-500/15 text-amber-800 dark:text-amber-300" : "bg-success/15 text-success"
              )}
            >
              {remainingDue > 0 ? `Due (বকেয়া): ${formatTaka(remainingDue)}` : "Paid in Full"}
            </span>
          </div>
        </div>

        <Button type="submit" size="lg" disabled={pending} className="h-11 px-6">
          {pending && <LoaderCircle className="animate-spin" aria-hidden />}
          Admit &amp; Generate Invoice
        </Button>
      </form>
    </div>
  );
}

export function CollectDueInline({
  accountId,
  dueAmount,
  dueDate,
}: {
  accountId: string;
  dueAmount: number;
  dueDate: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(collectDuePayment, {});
  useActionToast(state);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={() => setOpen((v) => !v)} className="h-9 gap-1.5 px-3">
          <Banknote className="size-4" aria-hidden />
          {open ? "Close" : "Collect Due"}
        </Button>
        {state.receiptId && (
          <Link
            href={`/admin/billing/invoice/${state.receiptId}`}
            className={buttonClass({ variant: "outline", size: "sm", className: "h-9 gap-1.5 border-primary/40 text-primary" })}
          >
            <Printer className="size-3.5" aria-hidden />
            Print {state.receiptNo}
          </Link>
        )}
      </div>

      {open && (
        <form action={formAction} className="mt-2 grid gap-3 rounded-xl border bg-muted/40 p-3 sm:grid-cols-2 lg:grid-cols-5">
          <input type="hidden" name="fee_account_id" value={accountId} />
          <Field label="Amount (৳)">
            <TextInput name="amount" type="number" min={1} max={dueAmount} step="1" defaultValue={dueAmount} required className="h-9" />
          </Field>
          <Field label="Method">
            <Select name="method" defaultValue="cash" options={methodOptions} className="h-9" />
          </Field>
          <Field label="TrxID (optional)">
            <TextInput name="transaction_id" placeholder="Optional" className="h-9 font-mono uppercase" />
          </Field>
          <Field label="Next due date">
            <TextInput name="next_due_date" type="date" defaultValue={dueDate ?? ""} className="h-9" />
          </Field>
          <Field label="Note">
            <TextInput name="notes" placeholder="Installment" className="h-9" />
          </Field>
          <div className="flex items-center justify-between gap-3 sm:col-span-2 lg:col-span-5">
            <div className="text-xs">
              {state.error && <span className="text-destructive">{state.error}</span>}
              {state.success && <span className="font-medium text-success">{state.success}</span>}
            </div>
            <Button type="submit" size="sm" disabled={pending} className="h-9 px-4">
              {pending && <LoaderCircle className="animate-spin" aria-hidden />}
              Save &amp; Generate Receipt
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

export function EditFeeInline({
  accountId,
  agreedFee,
  dueDate,
  notes,
}: {
  accountId: string;
  agreedFee: number;
  dueDate: string | null;
  notes: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(updateFeeAccount, {});
  useActionToast(state);

  return (
    <div>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen((v) => !v)} className="h-9 gap-1.5 px-3">
        <Pencil className="size-3.5" aria-hidden />
        {open ? "Close" : "Edit Fee"}
      </Button>

      {open && (
        <form action={formAction} className="mt-2 grid gap-3 rounded-xl border bg-muted/40 p-3 sm:grid-cols-3">
          <input type="hidden" name="id" value={accountId} />
          <Field label="Agreed fee (৳)">
            <TextInput name="agreed_fee" type="number" min={0} step="1" defaultValue={agreedFee} required className="h-9" />
          </Field>
          <Field label="Due date">
            <TextInput name="due_date" type="date" defaultValue={dueDate ?? ""} className="h-9" />
          </Field>
          <Field label="Note">
            <TextInput name="notes" defaultValue={notes ?? ""} className="h-9" />
          </Field>
          <div className="flex items-center justify-between gap-2 sm:col-span-3">
            <span className="text-xs">
              {state.error && <span className="text-destructive">{state.error}</span>}
              {state.success && <span className="text-success">{state.success}</span>}
            </span>
            <Button type="submit" size="sm" disabled={pending} className="h-9 px-4">
              {pending && <LoaderCircle className="animate-spin" aria-hidden />}
              Update Fee
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
