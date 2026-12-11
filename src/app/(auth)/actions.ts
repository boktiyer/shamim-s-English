"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { siteConfig } from "@/config/site";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { getCurrentUser, requireUser } from "@/lib/auth/dal";
import { safeNextPath } from "@/lib/auth/redirects";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { loginEmailFor } from "@/lib/auth/accounts";
import {
  forgotIdentifierSchema,
  forgotPasswordSchema,
  loginSchema,
  registrationRequestSchema,
  resetPasswordSchema,
  type FormState,
} from "@/lib/auth/validation";

/**
 * Server Actions for authentication. They run only on the server (Next.js
 * checks the Origin header, so they are CSRF-protected). Passwords go
 * straight to Supabase Auth and are never stored or logged by us.
 */

function pick(formData: FormData, keys: string[]) {
  return Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? "")]));
}

function fieldErrors(error: z.ZodError) {
  return z.flattenError(error).fieldErrors as Record<string, string[] | undefined>;
}

/** Turns Supabase error codes into friendly messages. */
function friendlyAuthError(code: string | undefined, fallback: string) {
  switch (code) {
    case "invalid_credentials":
      return GENERIC_LOGIN_ERROR;
    case "weak_password":
      return "That password is too weak. Try a longer one with letters and numbers.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many attempts. Please wait a minute and try again.";
    case "same_password":
      return "Your new password must be different from the old one.";
    default:
      return fallback;
  }
}

const NOT_CONFIGURED: FormState = {
  error: "Login isn't available yet: Supabase keys are missing in .env.local.",
};
const GENERIC_LOGIN_ERROR = "Incorrect Student ID/email or password. / আইডি বা পাসওয়ার্ড সঠিক নয়।";
const LOCK_AFTER_FAILS = 5;
const LOCK_MINUTES = 15;

const confirmUrl = (next: string) =>
  `${siteConfig.url}/auth/confirm?next=${encodeURIComponent(next)}`;

/** The session id inside a Supabase access token (the token was just issued by Supabase). */
function sessionIdFromToken(token: string): string | null {
  try {
    return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).session_id ?? null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------
// Registration request (public). Creates a PENDING request, no login.
// ---------------------------------------------------------------------
export async function requestRegistration(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!getSupabaseEnv()) return NOT_CONFIGURED;
  const raw = pick(formData, ["fullName", "phone", "email", "college", "batchId", "paymentMethod", "transactionId"]);
  const parsed = registrationRequestSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values: raw };

  const d = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_registration", {
    p_full_name: d.fullName,
    p_phone: d.phone,
    p_email: d.email ?? null,
    p_college: d.college || null,
    p_batch: d.batchId,
    p_payment_method: d.paymentMethod ?? null,
    p_transaction_id: d.transactionId ?? null,
  });
  if (error) {
    const known = /already pending|not open/i.test(error.message);
    if (!known) console.error("[register]", error.message);
    return { error: known ? error.message : "Could not send your request. Please try again.", values: raw };
  }
  return {
    success:
      "Request received! / আবেদন জমা হয়েছে। We'll verify it and send your Student ID and password by WhatsApp/SMS (or email). After that you can log in.",
  };
}

// ---------------------------------------------------------------------
// Login: Student ID or email + password
//  - 5 failed attempts lock the account for 15 minutes
//  - generic error (doesn't reveal whether the ID exists)
//  - students: a new login signs out all their other sessions
// ---------------------------------------------------------------------
type LoginAccount = {
  id: string;
  email: string | null;
  role: "student" | "admin";
  account_status: string;
  failed_login_count: number;
  locked_until: string | null;
  must_change_password: boolean;
};

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!getSupabaseEnv()) return NOT_CONFIGURED;
  const raw = pick(formData, ["identifier", "password", "next"]);
  const values = { identifier: raw.identifier };

  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const { identifier, password } = parsed.data;
  const isEmail = identifier.includes("@");

  const adminDb = createAdminClient();
  let account: LoginAccount | null = null;
  if (adminDb) {
    const selectCols = "id, email, role, account_status, failed_login_count, locked_until, must_change_password";
    const { data } = await (
      isEmail
        ? adminDb.from("profiles").select(selectCols).eq("email", identifier)
        : adminDb.from("profiles").select(selectCols).eq("student_id", identifier)
    ).maybeSingle();
    account = data as LoginAccount | null;
    // Fallback for earlier accounts whose auth email used the batch ID while profiles.student_id got SE...
    if (!account && !isEmail) {
      const { data: byLoginEmail } = await adminDb
        .from("profiles")
        .select(selectCols)
        .eq("email", loginEmailFor(identifier))
        .maybeSingle();
      account = byLoginEmail as LoginAccount | null;
    }
  } else if (!isEmail) {
    return { error: "Student ID login isn't available yet. Please try again later.", values };
  }
  if (!isEmail && !account?.email) return { error: GENERIC_LOGIN_ERROR, values };

  if (account?.locked_until && new Date(account.locked_until) > new Date()) {
    const minutes = Math.ceil((new Date(account.locked_until).getTime() - Date.now()) / 60000);
    return { error: `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`, values };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: isEmail ? identifier : account!.email!,
    password,
  });

  if (error) {
    if (error.code === "email_not_confirmed" && isEmail) {
      redirect(`/verify-email?email=${encodeURIComponent(identifier)}&reason=unverified`);
    }
    if (account && adminDb && error.code === "invalid_credentials") {
      const fails = account.failed_login_count + 1;
      const lock = fails >= LOCK_AFTER_FAILS;
      await adminDb
        .from("profiles")
        .update({
          failed_login_count: lock ? 0 : fails,
          locked_until: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null,
        })
        .eq("id", account.id);
    }
    return { error: friendlyAuthError(error.code, "Could not log you in. Please try again."), values };
  }

  if (account?.account_status === "suspended") {
    await supabase.auth.signOut({ scope: "local" });
    return { error: "Your account is suspended. Please contact us. / তোমার অ্যাকাউন্ট স্থগিত আছে।", values };
  }

  if (account && adminDb) {
    const isStudent = account.role === "student";
    await adminDb
      .from("profiles")
      .update({
        failed_login_count: 0,
        locked_until: null,
        last_login_at: new Date().toISOString(),
        active_session_id: isStudent ? sessionIdFromToken(data.session.access_token) : null,
      })
      .eq("id", account.id);
    // Single active session: end every other login of this student.
    if (isStudent) await supabase.auth.signOut({ scope: "others" });
  }

  if (account?.must_change_password) redirect("/change-password");
  if (account?.role === "admin" && !raw.next) redirect("/admin");
  redirect(safeNextPath(raw.next));
}

// ---------------------------------------------------------------------
// Logout
// ---------------------------------------------------------------------
export async function logout() {
  if (!getSupabaseEnv()) redirect("/login");
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login?message=logged_out");
}

// ---------------------------------------------------------------------
// Resend verification email (older email-registered accounts)
// ---------------------------------------------------------------------
export async function resendVerification(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!getSupabaseEnv()) return NOT_CONFIGURED;
  const parsed = forgotPasswordSchema.safeParse(pick(formData, ["email"]));
  if (!parsed.success) return { error: "Enter a valid email address." };

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data.email,
    options: { emailRedirectTo: confirmUrl("/dashboard") },
  });

  if (error && error.code?.startsWith("over_")) {
    return { error: friendlyAuthError(error.code, "") };
  }
  return { success: "If this account still needs verifying, a new email is on its way." };
}

// ---------------------------------------------------------------------
// Forgot password: emails a time-limited reset link when we have an email
// for the account; otherwise the student asks an admin to reset it.
// ---------------------------------------------------------------------
export async function forgotPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!getSupabaseEnv()) return NOT_CONFIGURED;
  const raw = pick(formData, ["identifier"]);
  const parsed = forgotIdentifierSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values: raw };
  const { identifier } = parsed.data;

  // Same answer whether or not the account exists (prevents account discovery).
  const done: FormState = {
    success:
      "If we found your account and it has an email, a reset link is on its way (valid for 1 hour). No email on file? Contact us on WhatsApp and we'll reset your password.",
  };

  if (identifier.includes("@")) {
    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(identifier, { redirectTo: confirmUrl("/reset-password") });
    if (error?.code?.startsWith("over_")) return { error: friendlyAuthError(error.code, ""), values: raw };
    return done;
  }

  const adminDb = createAdminClient();
  if (!adminDb || !isEmailConfigured()) return done;
  const { data: profile } = await adminDb
    .from("profiles")
    .select("email, contact_email, full_name")
    .eq("student_id", identifier)
    .maybeSingle();
  if (profile?.email && profile.contact_email) {
    const { data: link } = await adminDb.auth.admin.generateLink({ type: "recovery", email: profile.email });
    const hashed = link?.properties?.hashed_token;
    if (hashed) {
      const url = `${siteConfig.url}/auth/confirm?token_hash=${encodeURIComponent(hashed)}&type=recovery&next=${encodeURIComponent("/reset-password")}`;
      await sendEmail({
        to: profile.contact_email,
        subject: `${siteConfig.name}: reset your password`,
        text: `Hi ${profile.full_name},\n\nOpen this link to set a new password (valid for 1 hour):\n${url}\n\nIf you didn't ask for this, ignore this email.`,
      });
    }
  }
  return done;
}

// ---------------------------------------------------------------------
// Set a new password: after a reset link, after a temporary password
// (forced on first login), or from the profile page.
// ---------------------------------------------------------------------
async function setNewPassword(formData: FormData): Promise<FormState | null> {
  const parsed = resetPasswordSchema.safeParse(pick(formData, ["password", "confirmPassword"]));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return { error: friendlyAuthError(error.code, "Could not update your password. Please try again.") };
  }
  const user = await getCurrentUser();
  const adminDb = createAdminClient();
  if (user && adminDb) {
    await adminDb.from("profiles").update({ must_change_password: false }).eq("id", user.id);
  }
  return null;
}

export async function resetPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!getSupabaseEnv()) return NOT_CONFIGURED;
  const user = await getCurrentUser();
  if (!user) return { error: "Your reset link has expired. Please request a new one." };
  const failed = await setNewPassword(formData);
  if (failed) return failed;
  redirect("/dashboard?message=password_updated");
}

export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!getSupabaseEnv()) return NOT_CONFIGURED;
  await requireUser("/change-password", { allowPasswordChange: true });
  const failed = await setNewPassword(formData);
  if (failed) return failed;
  redirect("/dashboard?message=password_updated");
}
