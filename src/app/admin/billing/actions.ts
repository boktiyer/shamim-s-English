"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/auth/dal";
import { newStudentSchema, type FormState } from "@/lib/auth/validation";
import { AccountError, createStudentAccount, credentialsText, whatsappShareLink, type Credentials } from "@/lib/auth/accounts";
import type { CredentialView } from "@/app/admin/account-actions";

/**
 * Server actions for student admission billing, due collection, and receipts.
 * Every action verifies admin role on the server first and writes using the
 * admin's Supabase session (RLS enforces is_admin()).
 */

export type BillingActionState = FormState & {
  credentials?: CredentialView[];
  accountId?: string;
  receiptId?: string;
  receiptNo?: string;
};

const DENIED: BillingActionState = { error: "You don't have permission to do this." };
const UUID = z.uuid();
const isUuid = (v: string) => UUID.safeParse(v).success;
const METHODS = ["cash", "bkash", "nagad", "rocket", "bank", "card"] as const;

const view = (c: Credentials): CredentialView => {
  const text = credentialsText(c);
  return {
    studentId: c.studentId,
    name: c.name,
    phone: c.phone,
    password: c.password,
    emailed: c.emailed,
    text,
    whatsapp: whatsappShareLink(c.phone, text),
  };
};

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const optStr = (fd: FormData, k: string) => str(fd, k) || null;
const num = (fd: FormData, k: string) => {
  const raw = str(fd, k);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : NaN;
};

const admitBillingSchema = z.object({
  mode: z.enum(["new", "existing"]),
  course_id: z.string().optional(),
  course_title: z.string().trim().max(160).optional(),
  standard_fee: z.number().min(0, "Standard fee cannot be negative").max(500000),
  agreed_fee: z.number().min(0, "Agreed fee cannot be negative").max(500000),
  paid_now: z.number().min(0, "Paid amount cannot be negative").max(500000),
  method: z.enum(METHODS),
  transaction_id: z.string().trim().max(40).optional(),
  due_date: z
    .string()
    .trim()
    .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Invalid due date")
    .optional(),
  notes: z.string().trim().max(400).optional(),
  receipt_notes: z.string().trim().max(300).optional(),
});

export async function admitAndBillStudent(_p: BillingActionState, fd: FormData): Promise<BillingActionState> {
  const admin = await getAdmin();
  if (!admin) return DENIED;

  const mode = str(fd, "mode") === "existing" ? "existing" : "new";
  const standardFee = num(fd, "standard_fee");
  const agreedFee = num(fd, "agreed_fee");
  const paidNow = num(fd, "paid_now") ?? 0;

  const parsed = admitBillingSchema.safeParse({
    mode,
    course_id: str(fd, "course_id") || undefined,
    course_title: str(fd, "course_title") || undefined,
    standard_fee: standardFee ?? NaN,
    agreed_fee: agreedFee ?? NaN,
    paid_now: paidNow,
    method: (str(fd, "method") || "cash") as (typeof METHODS)[number],
    transaction_id: str(fd, "transaction_id").toUpperCase() || undefined,
    due_date: str(fd, "due_date") || undefined,
    notes: str(fd, "notes") || undefined,
    receipt_notes: str(fd, "receipt_notes") || undefined,
  });

  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }
  const d = parsed.data;
  if (d.paid_now > d.agreed_fee) {
    return { fieldErrors: { paid_now: ["Paid amount cannot be greater than the agreed fee."] } };
  }
  if (d.course_id && !isUuid(d.course_id)) {
    return { error: "Invalid course selection." };
  }

  const supabase = await createClient();

  // Resolve course details if a course was chosen
  let courseTitle = d.course_title ?? "";
  const courseId: string | null = d.course_id ?? null;
  if (courseId) {
    const { data: course } = await supabase.from("courses").select("id, title").eq("id", courseId).maybeSingle();
    if (!course) return { error: "Selected course was not found." };
    if (!courseTitle) courseTitle = course.title;
  }

  let userId: string;
  let batchId: string | null = str(fd, "batchId") || null;
  let credentials: CredentialView[] | undefined;

  if (mode === "new") {
    const studentParsed = newStudentSchema.safeParse({
      fullName: str(fd, "fullName"),
      phone: str(fd, "phone"),
      email: str(fd, "email"),
      college: str(fd, "college"),
      batchId: str(fd, "batchId"),
    });
    if (!studentParsed.success) {
      return { fieldErrors: z.flattenError(studentParsed.error).fieldErrors };
    }
    if (!courseTitle) {
      const { data: batch } = await supabase.from("batches").select("name").eq("id", studentParsed.data.batchId).maybeSingle();
      courseTitle = batch?.name ?? "Admission Course";
    }
    try {
      const creds = await createStudentAccount({
        ...studentParsed.data,
        approvedBy: admin.id,
        paymentMethod: d.paid_now > 0 ? d.method : undefined,
        transactionId: d.transaction_id,
      });
      userId = creds.profileId;
      batchId = studentParsed.data.batchId;
      credentials = [view(creds)];
    } catch (e) {
      return { error: e instanceof AccountError ? e.message : "Could not create the student account." };
    }
  } else {
    const sid = str(fd, "student_id").toUpperCase();
    if (!sid) {
      return { fieldErrors: { student_id: ["Enter the Student ID (e.g. SE2600001)."] } };
    }
    const { data: student } = await supabase
      .from("profiles")
      .select("id, batch_id")
      .eq("student_id", sid)
      .eq("role", "student")
      .maybeSingle();
    if (!student) {
      return { fieldErrors: { student_id: [`No student found with ID ${sid}.`] } };
    }
    userId = student.id;
    if (!batchId) batchId = student.batch_id ?? null;
    if (!courseTitle) {
      if (batchId) {
        const { data: batch } = await supabase.from("batches").select("name").eq("id", batchId).maybeSingle();
        courseTitle = batch?.name ?? "";
      }
      if (!courseTitle) {
        return { fieldErrors: { course_title: ["Choose a course or enter a course/batch name."] } };
      }
    }
  }

  // Optionally activate course enrollment when a course is selected
  let enrollmentId: string | null = null;
  if (courseId && fd.get("grant_access") === "on") {
    const { data: enr, error: enrErr } = await supabase
      .from("enrollments")
      .upsert(
        { user_id: userId, course_id: courseId, status: "active", enrolled_at: new Date().toISOString() },
        { onConflict: "user_id,course_id" }
      )
      .select("id")
      .single();
    if (enrErr) {
      console.error("[billing] enrollment upsert:", enrErr.message);
    } else {
      enrollmentId = enr.id;
      updateTag("student-stats");
    }
  }

  const remaining = Math.max(d.agreed_fee - d.paid_now, 0);
  const { data: account, error: accErr } = await supabase
    .from("student_fee_accounts")
    .insert({
      user_id: userId,
      course_id: courseId,
      batch_id: batchId && isUuid(batchId) ? batchId : null,
      enrollment_id: enrollmentId,
      course_title: courseTitle,
      standard_fee: d.standard_fee,
      agreed_fee: d.agreed_fee,
      due_date: remaining > 0 ? d.due_date ?? null : null,
      notes: d.notes ?? null,
      created_by: admin.id,
    })
    .select("id")
    .single();

  if (accErr || !account) {
    console.error("[billing] create account:", accErr?.message);
    return {
      error: "Student was created/matched, but could not save the fee ledger. Check that migration 17 has been applied.",
      credentials,
    };
  }

  let receiptId: string | undefined;
  let receiptNo: string | undefined;

  if (d.paid_now > 0) {
    const { data: receipt, error: recErr } = await supabase
      .from("fee_receipts")
      .insert({
        fee_account_id: account.id,
        user_id: userId,
        amount: d.paid_now,
        method: d.method,
        transaction_id: d.transaction_id ?? null,
        notes: d.receipt_notes ?? "Admission payment",
        received_by: admin.id,
      })
      .select("id, receipt_no")
      .single();

    if (recErr || !receipt) {
      console.error("[billing] initial receipt:", recErr?.message);
      refresh();
      return {
        error: "Fee account saved, but the receipt could not be recorded. Please add the payment on the ledger below.",
        credentials,
        accountId: account.id,
      };
    }
    receiptId = receipt.id;
    receiptNo = receipt.receipt_no;
  }

  refresh();
  return {
    success: receiptNo
      ? `Saved fee ledger and generated invoice ${receiptNo}.`
      : "Saved fee ledger.",
    credentials,
    accountId: account.id,
    receiptId,
    receiptNo,
  };
}

export async function collectDuePayment(_p: BillingActionState, fd: FormData): Promise<BillingActionState> {
  const admin = await getAdmin();
  if (!admin) return DENIED;

  const accountId = str(fd, "fee_account_id");
  const amount = num(fd, "amount");
  const method = (str(fd, "method") || "cash") as (typeof METHODS)[number];
  const nextDueDate = optStr(fd, "next_due_date");

  if (!isUuid(accountId)) return { error: "Invalid fee account." };
  if (amount === null || Number.isNaN(amount) || amount <= 0) {
    return { error: "Enter a payment amount greater than 0." };
  }
  if (!METHODS.includes(method)) return { error: "Choose a payment method." };
  if (nextDueDate && !/^\d{4}-\d{2}-\d{2}$/.test(nextDueDate)) {
    return { error: "Invalid next due date." };
  }

  const supabase = await createClient();
  const { data: account, error: readErr } = await supabase
    .from("student_fee_accounts")
    .select("id, user_id, due_amount")
    .eq("id", accountId)
    .maybeSingle();

  if (readErr || !account) return { error: "Fee account not found." };
  const currentDue = Number(account.due_amount ?? 0);
  if (currentDue > 0 && amount > currentDue) {
    return { error: `Amount cannot exceed the remaining due (৳${currentDue}).` };
  }

  const { data: receipt, error: recErr } = await supabase
    .from("fee_receipts")
    .insert({
      fee_account_id: accountId,
      user_id: account.user_id,
      amount,
      method,
      transaction_id: optStr(fd, "transaction_id")?.toUpperCase() ?? null,
      notes: optStr(fd, "notes") ?? "Due installment",
      received_by: admin.id,
    })
    .select("id, receipt_no")
    .single();

  if (recErr || !receipt) {
    console.error("[billing] collect due:", recErr?.message);
    return { error: "Could not record this payment. Please try again." };
  }

  const newDue = Math.max(currentDue - amount, 0);
  if (newDue <= 0) {
    await supabase.from("student_fee_accounts").update({ due_date: null }).eq("id", accountId);
  } else if (nextDueDate !== null) {
    await supabase.from("student_fee_accounts").update({ due_date: nextDueDate }).eq("id", accountId);
  }

  refresh();
  return {
    success: `Payment recorded! Invoice ${receipt.receipt_no} is ready.`,
    accountId,
    receiptId: receipt.id,
    receiptNo: receipt.receipt_no,
  };
}

export async function updateFeeAccount(_p: FormState, fd: FormData): Promise<FormState> {
  const admin = await getAdmin();
  if (!admin) return DENIED;

  const accountId = str(fd, "id");
  const agreedFee = num(fd, "agreed_fee");
  const dueDate = optStr(fd, "due_date");

  if (!isUuid(accountId)) return { error: "Invalid fee account." };
  if (agreedFee === null || Number.isNaN(agreedFee) || agreedFee < 0) {
    return { error: "Enter a valid agreed fee." };
  }
  if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    return { error: "Invalid due date." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("student_fee_accounts")
    .update({
      agreed_fee: agreedFee,
      due_date: dueDate,
      notes: optStr(fd, "notes"),
    })
    .eq("id", accountId);

  if (error) {
    console.error("[billing] update account:", error.message);
    return { error: "Could not update fee details." };
  }

  refresh();
  return { success: "Fee details updated." };
}

export async function deleteFeeReceipt(_p: FormState, fd: FormData): Promise<FormState> {
  const admin = await getAdmin();
  if (!admin) return DENIED;

  const id = str(fd, "id");
  if (!isUuid(id)) return { error: "Invalid receipt." };

  const supabase = await createClient();
  const { error } = await supabase.from("fee_receipts").delete().eq("id", id);
  if (error) {
    console.error("[billing] delete receipt:", error.message);
    return { error: "Could not delete receipt." };
  }

  refresh();
  return { success: "Receipt removed and due balance updated." };
}
