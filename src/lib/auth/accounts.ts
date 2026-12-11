import "server-only";
import { randomInt, randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { siteConfig } from "@/lib/site-config";

/**
 * Student accounts (server only, uses the service-role key).
 *
 * Passwords live in Supabase Auth (bcrypt): we set them but can never read
 * them back. A Student-ID account logs in through a hidden auth email
 * "<id>@<STUDENT_LOGIN_EMAIL_DOMAIN>"; the student only ever types the ID.
 */

const LOGIN_DOMAIN = process.env.STUDENT_LOGIN_EMAIL_DOMAIN || "students.shamims-english.vercel.app";

export const loginEmailFor = (studentId: string) => `${studentId.toLowerCase()}@${LOGIN_DOMAIN}`;
export const isLoginOnlyEmail = (email: string | null | undefined) => !!email?.endsWith(`@${LOGIN_DOMAIN}`);

/** 10 characters, no look-alikes (0/O, 1/l/I), always letters + digits. */
export function generateTempPassword() {
  const letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "23456789";
  const all = letters + digits;
  const chars = [letters[randomInt(letters.length)], digits[randomInt(digits.length)]];
  while (chars.length < 10) chars.push(all[randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

export type Credentials = {
  profileId: string;
  studentId: string;
  name: string;
  phone: string;
  password: string;
  emailed: boolean;
};

export function credentialsText(c: Pick<Credentials, "studentId" | "name" | "password">) {
  return [
    `${siteConfig.name}`,
    `প্রিয় ${c.name}, তোমার অ্যাকাউন্ট তৈরি হয়েছে।`,
    `Student ID: ${c.studentId}`,
    `Password: ${c.password}`,
    `Login: ${siteConfig.url}/login`,
    `প্রথমবার লগইন করে পাসওয়ার্ড পরিবর্তন করতে হবে। (Change your password after the first login.)`,
  ].join("\n");
}

/** wa.me link that opens WhatsApp with the credentials message to this phone. */
export function whatsappShareLink(phone: string, text: string) {
  const digits = phone.replace(/\D/g, "").replace(/^0/, "880");
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export class AccountError extends Error {}

function admin() {
  const client = createAdminClient();
  if (!client) throw new AccountError("Server is missing SUPABASE_SECRET_KEY, so accounts can't be created yet.");
  return client;
}

/**
 * Creates an active student with a generated Student ID + temporary
 * password, enrolled (active) in the batch. Returns the credentials ONCE.
 */
export async function createStudentAccount(input: {
  fullName: string;
  phone: string;
  email?: string;
  college?: string;
  batchId: string;
  approvedBy: string;
  paymentMethod?: string;
  transactionId?: string;
}): Promise<Credentials> {
  const supabase = admin();
  const { data: studentId, error: idError } = await supabase.rpc("next_student_id", { p_batch: input.batchId });
  if (idError || typeof studentId !== "string") throw new AccountError(idError?.message ?? "Could not generate a Student ID");

  const password = generateTempPassword();
  const { data: created, error } = await supabase.auth.admin.createUser({
    email: loginEmailFor(studentId),
    password,
    email_confirm: true,
    user_metadata: { full_name: input.fullName, phone: input.phone, college: input.college ?? null },
    app_metadata: {
      student_id: studentId,
      batch_id: input.batchId,
      contact_email: input.email ?? null,
      must_change_password: true,
    },
  });
  if (error || !created.user) throw new AccountError(error?.message ?? "Could not create the account");
  const profileId = created.user.id;

  // Ensure profiles.student_id, batch_id, contact_email and must_change_password match
  // even if the auth trigger ran before app_metadata was committed.
  let actualStudentId = studentId;
  const { data: finalizedId, error: finalizeError } = await supabase.rpc("finalize_created_student_profile", {
    p_profile: profileId,
    p_student_id: studentId,
    p_batch: input.batchId,
    p_contact_email: input.email ?? null,
    p_must_change: true,
  });

  if (!finalizeError && typeof finalizedId === "string" && finalizedId) {
    actualStudentId = finalizedId;
  } else {
    // Fallback if migration 20 has not run yet: still sync mutable profile fields and
    // read back the exact stored student_id so WhatsApp/credentials never mismatch.
    await supabase
      .from("profiles")
      .update({
        batch_id: input.batchId,
        contact_email: input.email ?? null,
        must_change_password: true,
      })
      .eq("id", profileId);

    const { data: storedProfile } = await supabase
      .from("profiles")
      .select("student_id")
      .eq("id", profileId)
      .maybeSingle();
    if (storedProfile?.student_id) {
      actualStudentId = storedProfile.student_id;
    }
  }

  const { error: enrollError } = await supabase.from("batch_enrollments").insert({
    profile_id: profileId,
    batch_id: input.batchId,
    status: "active",
    payment_method: input.paymentMethod ?? null,
    transaction_id: input.transactionId ?? null,
    approved_by: input.approvedBy,
    approved_at: new Date().toISOString(),
  });
  if (enrollError) console.error("[accounts] enrollment", enrollError.message);

  const creds = { profileId, studentId: actualStudentId, name: input.fullName, phone: input.phone, password };
  const emailed = input.email
    ? await sendEmail({ to: input.email, subject: `${siteConfig.name}: your Student ID and password`, text: credentialsText(creds) })
    : false;
  return { ...creds, emailed };
}

/**
 * New temporary password. Also logs the student out everywhere (the
 * session id no longer matches) and forces a password change.
 */
export async function resetStudentPassword(profileId: string): Promise<Credentials> {
  const supabase = admin();
  const { data: profile, error: pErr } = await supabase
    .from("profiles")
    .select("id, student_id, full_name, phone, contact_email")
    .eq("id", profileId)
    .single();
  if (pErr || !profile) throw new AccountError("Student not found");

  const password = generateTempPassword();
  const { error } = await supabase.auth.admin.updateUserById(profileId, { password });
  if (error) throw new AccountError(error.message);
  await supabase
    .from("profiles")
    .update({ must_change_password: true, active_session_id: randomUUID(), failed_login_count: 0, locked_until: null })
    .eq("id", profileId);

  const creds = { profileId, studentId: profile.student_id, name: profile.full_name, phone: profile.phone ?? "", password };
  const emailed = profile.contact_email
    ? await sendEmail({ to: profile.contact_email, subject: `${siteConfig.name}: your new password`, text: credentialsText(creds) })
    : false;
  return { ...creds, emailed };
}
