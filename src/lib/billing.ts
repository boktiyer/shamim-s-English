import "server-only";
import { createClient } from "@/lib/supabase/server";

/**
 * Billing, due-tracking, and printable invoice read queries.
 * All queries use the user's Supabase session; RLS enforces that students
 * see only their own fee accounts/receipts while admins see all.
 */

export type FeeReceiptItem = {
  id: string;
  receipt_no: string;
  fee_account_id: string;
  user_id: string;
  amount: number;
  method: string;
  transaction_id: string | null;
  notes: string | null;
  paid_at: string;
  created_at: string;
};

export type FeeStudent = {
  id: string;
  full_name: string;
  student_id: string | null;
  phone: string | null;
  college: string | null;
};

export type FeeAccountRow = {
  id: string;
  user_id: string;
  course_id: string | null;
  batch_id: string | null;
  enrollment_id: string | null;
  course_title: string;
  standard_fee: number;
  agreed_fee: number;
  paid_amount: number;
  due_amount: number;
  due_date: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  student: FeeStudent | null;
  batch: { id: string; name: string } | null;
  receipts: FeeReceiptItem[];
};

export type FeeSummary = {
  totalAccounts: number;
  dueStudentsCount: number;
  dueAccountsCount: number;
  overdueCount: number;
  totalAgreed: number;
  totalPaid: number;
  totalDue: number;
};

export type InvoiceDetail = {
  account: FeeAccountRow;
  receipt: FeeReceiptItem | null;
  receipts: FeeReceiptItem[];
};

export const zeroFeeSummary: FeeSummary = {
  totalAccounts: 0,
  dueStudentsCount: 0,
  dueAccountsCount: 0,
  overdueCount: 0,
  totalAgreed: 0,
  totalPaid: 0,
  totalDue: 0,
};

export const paymentMethodLabels: Record<string, string> = {
  cash: "Cash (হাতে নগদ)",
  bkash: "bKash",
  nagad: "Nagad",
  rocket: "Rocket",
  bank: "Bank Transfer",
  card: "Card",
  sslcommerz: "Online (SSLCommerz)",
};

export function todayDhaka(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
}

export function isMissingBillingTable(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const msg = error.message ?? "";
  return msg.includes("student_fee_accounts") || msg.includes("fee_receipts");
}

function normalizeRow(raw: Record<string, unknown>): FeeAccountRow {
  const receipts = (Array.isArray(raw.receipts) ? raw.receipts : [])
    .map((r) => ({
      ...(r as Omit<FeeReceiptItem, "amount">),
      amount: Number((r as { amount: unknown }).amount ?? 0),
    }))
    .sort((a, b) => Date.parse(b.paid_at) - Date.parse(a.paid_at));

  const student = Array.isArray(raw.student) ? raw.student[0] ?? null : raw.student ?? null;
  const batch = Array.isArray(raw.batch) ? raw.batch[0] ?? null : raw.batch ?? null;

  return {
    id: String(raw.id),
    user_id: String(raw.user_id),
    course_id: raw.course_id ? String(raw.course_id) : null,
    batch_id: raw.batch_id ? String(raw.batch_id) : null,
    enrollment_id: raw.enrollment_id ? String(raw.enrollment_id) : null,
    course_title: String(raw.course_title ?? ""),
    standard_fee: Number(raw.standard_fee ?? 0),
    agreed_fee: Number(raw.agreed_fee ?? 0),
    paid_amount: Number(raw.paid_amount ?? 0),
    due_amount: Number(raw.due_amount ?? 0),
    due_date: raw.due_date ? String(raw.due_date) : null,
    notes: raw.notes ? String(raw.notes) : null,
    created_at: String(raw.created_at),
    updated_at: String(raw.updated_at),
    student: student as FeeStudent | null,
    batch: batch as { id: string; name: string } | null,
    receipts,
  };
}

const ACCOUNT_SELECT = `
  id, user_id, course_id, batch_id, enrollment_id, course_title,
  standard_fee, agreed_fee, paid_amount, due_amount, due_date, notes, created_at, updated_at,
  student:profiles!student_fee_accounts_user_id_fkey(id, full_name, student_id, phone, college),
  batch:batches(id, name),
  receipts:fee_receipts(id, receipt_no, fee_account_id, user_id, amount, method, transaction_id, notes, paid_at, created_at)
`;

export type FeeFilter = "all" | "due" | "paid" | "overdue";

export async function getAdminFeeLedger(opts: {
  filter?: FeeFilter;
  batchId?: string;
  q?: string;
} = {}): Promise<{ accounts: FeeAccountRow[]; summary: FeeSummary; missingTable: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("student_fee_accounts")
    .select(ACCOUNT_SELECT)
    .order("created_at", { ascending: false })
    .limit(400);

  if (error) {
    if (isMissingBillingTable(error)) {
      return { accounts: [], summary: zeroFeeSummary, missingTable: true };
    }
    console.error("[billing] admin ledger:", error.message);
    return { accounts: [], summary: zeroFeeSummary, missingTable: false };
  }

  const all = (data ?? []).map((r) => normalizeRow(r as unknown as Record<string, unknown>));
  const today = todayDhaka();
  const dueUserIds = new Set<string>();
  let dueAccountsCount = 0;
  let overdueCount = 0;
  let totalAgreed = 0;
  let totalPaid = 0;
  let totalDue = 0;

  for (const a of all) {
    totalAgreed += a.agreed_fee;
    totalPaid += a.paid_amount;
    totalDue += a.due_amount;
    if (a.due_amount > 0) {
      dueUserIds.add(a.user_id);
      dueAccountsCount++;
      if (a.due_date && a.due_date < today) overdueCount++;
    }
  }

  const summary: FeeSummary = {
    totalAccounts: all.length,
    dueStudentsCount: dueUserIds.size,
    dueAccountsCount,
    overdueCount,
    totalAgreed,
    totalPaid,
    totalDue,
  };

  const q = opts.q?.trim().toLowerCase();
  const filter = opts.filter ?? "all";
  const filtered = all.filter((a) => {
    if (filter === "due" && a.due_amount <= 0) return false;
    if (filter === "paid" && a.due_amount > 0) return false;
    if (filter === "overdue" && !(a.due_amount > 0 && a.due_date && a.due_date < today)) return false;
    if (opts.batchId && a.batch_id !== opts.batchId) return false;
    if (q) {
      const hay = `${a.student?.full_name ?? ""} ${a.student?.student_id ?? ""} ${a.student?.phone ?? ""} ${a.course_title}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Sort due accounts by highest due / earliest due date when viewing due/overdue
  if (filter === "due" || filter === "overdue") {
    filtered.sort((a, b) => {
      if (a.due_date && b.due_date && a.due_date !== b.due_date) return a.due_date.localeCompare(b.due_date);
      return b.due_amount - a.due_amount;
    });
  }

  return { accounts: filtered, summary, missingTable: false };
}

export async function getAdminFeeKpi(): Promise<{ totalDue: number; dueStudentsCount: number; missingTable: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("student_fee_accounts")
    .select("user_id, due_amount")
    .gt("due_amount", 0);

  if (error) {
    if (isMissingBillingTable(error)) return { totalDue: 0, dueStudentsCount: 0, missingTable: true };
    console.error("[billing] admin kpi:", error.message);
    return { totalDue: 0, dueStudentsCount: 0, missingTable: false };
  }

  const users = new Set<string>();
  let totalDue = 0;
  for (const row of data ?? []) {
    users.add(String(row.user_id));
    totalDue += Number(row.due_amount ?? 0);
  }
  return { totalDue, dueStudentsCount: users.size, missingTable: false };
}

export async function getFeeAccountDetail(accountId: string): Promise<InvoiceDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("student_fee_accounts")
    .select(ACCOUNT_SELECT)
    .eq("id", accountId)
    .maybeSingle();

  if (error) {
    if (!isMissingBillingTable(error)) console.error("[billing] account detail:", error.message);
    return null;
  }
  if (!data) return null;

  const account = normalizeRow(data as unknown as Record<string, unknown>);
  const receipts = [...account.receipts].sort((a, b) => Date.parse(a.paid_at) - Date.parse(b.paid_at));
  return { account, receipt: null, receipts };
}

export async function getFeeReceiptDetail(receiptId: string): Promise<InvoiceDetail | null> {
  const supabase = await createClient();
  const { data: receiptRow, error } = await supabase
    .from("fee_receipts")
    .select("id, receipt_no, fee_account_id, user_id, amount, method, transaction_id, notes, paid_at, created_at")
    .eq("id", receiptId)
    .maybeSingle();

  if (error) {
    if (!isMissingBillingTable(error)) console.error("[billing] receipt detail:", error.message);
    return null;
  }
  if (!receiptRow) return null;

  const detail = await getFeeAccountDetail(String(receiptRow.fee_account_id));
  if (!detail) return null;

  const receipt: FeeReceiptItem = {
    ...(receiptRow as Omit<FeeReceiptItem, "amount">),
    amount: Number(receiptRow.amount ?? 0),
  };

  return { ...detail, receipt };
}

export async function getMyFeeAccounts(): Promise<{
  accounts: FeeAccountRow[];
  summary: { totalAgreed: number; totalPaid: number; totalDue: number };
  missingTable: boolean;
}> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("student_fee_accounts")
    .select(ACCOUNT_SELECT)
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingBillingTable(error)) {
      return { accounts: [], summary: { totalAgreed: 0, totalPaid: 0, totalDue: 0 }, missingTable: true };
    }
    console.error("[billing] my fee accounts:", error.message);
    return { accounts: [], summary: { totalAgreed: 0, totalPaid: 0, totalDue: 0 }, missingTable: false };
  }

  const accounts = (data ?? []).map((r) => normalizeRow(r as unknown as Record<string, unknown>));
  const summary = accounts.reduce(
    (acc, a) => ({
      totalAgreed: acc.totalAgreed + a.agreed_fee,
      totalPaid: acc.totalPaid + a.paid_amount,
      totalDue: acc.totalDue + a.due_amount,
    }),
    { totalAgreed: 0, totalPaid: 0, totalDue: 0 }
  );

  return { accounts, summary, missingTable: false };
}

export function dueReminderWhatsappLink(
  phone: string,
  info: { name: string; courseTitle: string; agreedFee: number; paidAmount: number; dueAmount: number; dueDate?: string | null }
): string {
  const digits = phone.replace(/\D/g, "").replace(/^0/, "880");
  const lines = [
    `আসসালামু আলাইকুম ${info.name},`,
    `Shamim's English — ${info.courseTitle}`,
    `নির্ধারিত ফি: ৳${info.agreedFee.toLocaleString("en-IN")}`,
    `জমা হয়েছে: ৳${info.paidAmount.toLocaleString("en-IN")}`,
    `বকেয়া (Due): ৳${info.dueAmount.toLocaleString("en-IN")}`,
    info.dueDate ? `বকেয়া পরিশোধের তারিখ: ${info.dueDate}` : null,
    `অনুগ্রহ করে সুবিধামতো সময়ে বকেয়া ফি পরিশোধ করে ইনভয়েস সংগ্রহ করো। ধন্যবাদ!`,
  ].filter(Boolean);
  return `https://wa.me/${digits}?text=${encodeURIComponent(lines.join("\n"))}`;
}
