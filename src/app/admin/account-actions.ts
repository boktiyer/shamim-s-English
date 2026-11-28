"use server";

import { randomUUID } from "node:crypto";
import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/auth/dal";
import { newStudentSchema, type FormState } from "@/lib/auth/validation";
import {
  AccountError,
  createStudentAccount,
  credentialsText,
  resetStudentPassword,
  whatsappShareLink,
  type Credentials,
} from "@/lib/auth/accounts";
import { csvToObjects } from "@/lib/csv";

/**
 * Admin actions for student accounts and batches. Every action verifies the
 * admin role on the server first (getAdmin), validates input with zod, and
 * writes with the admin's session where possible (RLS is_admin()).
 * Creating auth users needs the service-role key (server only).
 */

export type CredentialView = Omit<Credentials, "profileId"> & { whatsapp: string; text: string };
export type AccountState = FormState & { credentials?: CredentialView[]; rowErrors?: string[] };

const DENIED: AccountState = { error: "You don't have permission to do this." };
const UUID = z.uuid();

const view = (c: Credentials): CredentialView => {
  const text = credentialsText(c);
  return { studentId: c.studentId, name: c.name, phone: c.phone, password: c.password, emailed: c.emailed, text, whatsapp: whatsappShareLink(c.phone, text) };
};

const pick = (fd: FormData, keys: string[]) => Object.fromEntries(keys.map((k) => [k, String(fd.get(k) ?? "")]));

function failure(e: unknown, fallback: string): AccountState {
  if (e instanceof AccountError) return { error: e.message };
  console.error("[admin accounts]", e);
  return { error: fallback };
}

// ---------------------------------------------------------------------
// Create one student (ID + temporary password shown once)
// ---------------------------------------------------------------------
export async function createStudent(_p: AccountState, fd: FormData): Promise<AccountState> {
  const admin = await getAdmin();
  if (!admin) return DENIED;
  const raw = pick(fd, ["fullName", "phone", "email", "college", "batchId"]);
  const parsed = newStudentSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values: raw };
  try {
    const creds = await createStudentAccount({ ...parsed.data, approvedBy: admin.id });
    refresh();
    return { success: `Created ${creds.studentId}`, credentials: [view(creds)] };
  } catch (e) {
    return { ...failure(e, "Could not create the student."), values: raw };
  }
}

// ---------------------------------------------------------------------
// Registration requests
// ---------------------------------------------------------------------
export async function approveRegistration(_p: AccountState, fd: FormData): Promise<AccountState> {
  const admin = await getAdmin();
  if (!admin) return DENIED;
  const id = UUID.safeParse(fd.get("id"));
  if (!id.success) return { error: "Invalid request." };

  const supabase = await createClient();
  // Claim the request first so two admins can't approve it twice.
  const { data: req, error } = await supabase
    .from("registration_requests")
    .update({ status: "approved", reviewed_by: admin.id, reviewed_at: new Date().toISOString() })
    .eq("id", id.data)
    .eq("status", "pending")
    .select("id, full_name, phone, email, college, batch_id, payment_method, transaction_id")
    .maybeSingle();
  if (error || !req) return { error: error ? "Could not approve. Please try again." : "This request was already handled." };

  try {
    const creds = await createStudentAccount({
      fullName: req.full_name,
      phone: req.phone,
      email: req.email ?? undefined,
      college: req.college ?? undefined,
      batchId: req.batch_id,
      approvedBy: admin.id,
      paymentMethod: req.payment_method ?? undefined,
      transactionId: req.transaction_id ?? undefined,
    });
    await supabase.from("registration_requests").update({ profile_id: creds.profileId }).eq("id", req.id);
    refresh();
    return { success: `Approved: ${creds.studentId}`, credentials: [view(creds)] };
  } catch (e) {
    // Put the request back so it can be retried.
    await supabase.from("registration_requests").update({ status: "pending", reviewed_by: null, reviewed_at: null }).eq("id", req.id);
    return failure(e, "Could not create the account.");
  }
}

export async function rejectRegistration(_p: AccountState, fd: FormData): Promise<AccountState> {
  const admin = await getAdmin();
  if (!admin) return DENIED;
  const id = UUID.safeParse(fd.get("id"));
  if (!id.success) return { error: "Invalid request." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("registration_requests")
    .update({ status: "rejected", reviewed_by: admin.id, reviewed_at: new Date().toISOString() })
    .eq("id", id.data)
    .eq("status", "pending");
  if (error) return { error: "Could not reject. Please try again." };
  refresh();
  return { success: "Request rejected." };
}

// ---------------------------------------------------------------------
// Existing students
// ---------------------------------------------------------------------
export async function resetPassword(_p: AccountState, fd: FormData): Promise<AccountState> {
  const admin = await getAdmin();
  if (!admin) return DENIED;
  const id = UUID.safeParse(fd.get("id"));
  if (!id.success) return { error: "Invalid student." };
  try {
    const creds = await resetStudentPassword(id.data);
    refresh();
    return { success: `New password for ${creds.studentId}`, credentials: [view(creds)] };
  } catch (e) {
    return failure(e, "Could not reset the password.");
  }
}

const statusSchema = z.object({ id: z.uuid(), status: z.enum(["active", "suspended"]) });

/** Suspend (also logs out) or re-activate a student. */
export async function setAccountStatus(_p: AccountState, fd: FormData): Promise<AccountState> {
  if (!(await getAdmin())) return DENIED;
  const parsed = statusSchema.safeParse(pick(fd, ["id", "status"]));
  if (!parsed.success) return { error: "Invalid input." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      account_status: parsed.data.status,
      ...(parsed.data.status === "suspended" ? { active_session_id: randomUUID() } : { failed_login_count: 0, locked_until: null }),
    })
    .eq("id", parsed.data.id)
    .eq("role", "student");
  if (error) return { error: "Could not update the student." };
  refresh();
  return { success: parsed.data.status === "suspended" ? "Student suspended and logged out." : "Student re-activated." };
}

/** Ends every login session of a student (they must log in again). */
export async function forceLogout(_p: AccountState, fd: FormData): Promise<AccountState> {
  if (!(await getAdmin())) return DENIED;
  const id = UUID.safeParse(fd.get("id"));
  if (!id.success) return { error: "Invalid student." };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ active_session_id: randomUUID() }).eq("id", id.data).eq("role", "student");
  if (error) return { error: "Could not log the student out." };
  refresh();
  return { success: "Student logged out of all devices." };
}

// ---------------------------------------------------------------------
// Bulk import from CSV: name, phone, email, batch (slug or ID prefix), college
// ---------------------------------------------------------------------
const MAX_IMPORT = 200;

export async function importStudents(_p: AccountState, fd: FormData): Promise<AccountState> {
  const admin = await getAdmin();
  if (!admin) return DENIED;
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a CSV file." };
  if (file.size > 1_000_000) return { error: "File is too large (max 1 MB)." };

  const rows = csvToObjects(await file.text());
  if (!rows.length) return { error: "The file has no rows. The first row must be: name,phone,email,batch,college" };
  if (rows.length > MAX_IMPORT) return { error: `Import at most ${MAX_IMPORT} students at a time.` };

  const supabase = await createClient();
  const { data: batches } = await supabase.from("batches").select("id, slug, id_prefix");
  const findBatch = (v: string) =>
    (batches ?? []).find((b) => b.slug === v.toLowerCase() || b.id_prefix === v.toUpperCase() || b.id === v)?.id;

  const credentials: CredentialView[] = [];
  const rowErrors: string[] = [];
  for (const [i, r] of rows.entries()) {
    const line = i + 2;
    const parsed = newStudentSchema.safeParse({
      fullName: r.name ?? r.full_name ?? "",
      phone: r.phone ?? r.mobile ?? "",
      email: r.email ?? "",
      college: r.college ?? "",
      batchId: findBatch(r.batch ?? "") ?? "",
    });
    if (!parsed.success) {
      const issues = z.flattenError(parsed.error).fieldErrors;
      rowErrors.push(`Row ${line}: ${Object.entries(issues).map(([k, v]) => `${k === "batchId" ? "batch not found" : v?.[0]}`).join("; ")}`);
      continue;
    }
    try {
      credentials.push(view(await createStudentAccount({ ...parsed.data, approvedBy: admin.id })));
    } catch (e) {
      rowErrors.push(`Row ${line}: ${e instanceof AccountError ? e.message : "could not create"}`);
    }
  }
  refresh();
  return {
    success: `Created ${credentials.length} of ${rows.length} students.`,
    error: rowErrors.length ? `${rowErrors.length} row(s) skipped.` : undefined,
    credentials,
    rowErrors,
  };
}

// ---------------------------------------------------------------------
// Batches
// ---------------------------------------------------------------------
const optionalDate = z.string().trim().regex(/^(\d{4}-\d{2}-\d{2})?$/).transform((v) => v || null);
const batchSchema = z.object({
  id: z.union([z.uuid(), z.literal("")]),
  name: z.string().trim().min(2, "Enter a name").max(120),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes"),
  category: z.enum(["", "hsc_1st", "hsc_2nd", "admission"]).transform((v) => v || null),
  idPrefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,10}$/, "1-10 letters/numbers"),
  idDigits: z.coerce.number().int().min(2).max(8),
  nextSerial: z.coerce.number().int().min(1),
  status: z.enum(["active", "archived"]),
  startDate: optionalDate,
  endDate: optionalDate,
  courseId: z.union([z.uuid(), z.literal("")]).transform((v) => v || null),
});

export async function saveBatch(_p: AccountState, fd: FormData): Promise<AccountState> {
  if (!(await getAdmin())) return DENIED;
  const raw = pick(fd, ["id", "name", "slug", "category", "idPrefix", "idDigits", "nextSerial", "status", "startDate", "endDate", "courseId"]);
  const parsed = batchSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values: raw, error: "Please fix the highlighted fields." };
  const d = parsed.data;
  const row = {
    name: d.name, slug: d.slug, category: d.category, id_prefix: d.idPrefix, id_digits: d.idDigits,
    next_serial: d.nextSerial, status: d.status, start_date: d.startDate, end_date: d.endDate, course_id: d.courseId,
  };
  const supabase = await createClient();
  const { error } = d.id ? await supabase.from("batches").update(row).eq("id", d.id) : await supabase.from("batches").insert(row);
  if (error) {
    console.error("[admin batches]", error.message);
    const msg = /overlaps/.test(error.message)
      ? "This ID prefix overlaps another batch's prefix (e.g. 26 and 2627). Choose a different one."
      : error.code === "23505"
        ? "That slug or ID prefix is already used by another batch."
        : "Could not save the batch.";
    return { error: msg, values: raw };
  }
  updateTag("batches");
  refresh();
  return { success: d.id ? "Batch updated." : "Batch created." };
}

export async function deleteBatch(_p: AccountState, fd: FormData): Promise<AccountState> {
  if (!(await getAdmin())) return DENIED;
  const id = UUID.safeParse(fd.get("id"));
  if (!id.success) return { error: "Invalid batch." };
  const supabase = await createClient();
  const { count } = await supabase.from("profiles").select("id", { count: "exact", head: true }).eq("batch_id", id.data);
  if (count) return { error: `This batch has ${count} students. Archive it instead of deleting.` };
  const { error } = await supabase.from("batches").delete().eq("id", id.data);
  if (error) return { error: "Could not delete the batch." };
  updateTag("batches");
  refresh();
  return { success: "Batch deleted." };
}
