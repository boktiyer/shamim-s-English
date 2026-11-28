import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/env";

/**
 * Data Access Layer for authentication.
 * Every server-side "who is logged in?" check goes through here.
 *
 * getClaims() verifies the session token's signature, so (unlike
 * getSession()) it can't be fooled by a tampered cookie.
 */

export type SessionUser = {
  id: string;
  email: string | null;
  /** Supabase session id (one per login); used for "single active session". */
  sessionId: string | null;
};

/** The logged-in user, or null. Cached for the duration of one request. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  // Always run at request time (never during prerendering): the session
  // check reads cookies and Supabase compares token expiry with the clock.
  await connection();
  if (!getSupabaseEnv()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  return {
    id: data.claims.sub,
    email: (data.claims.email as string | undefined) ?? null,
    sessionId: (data.claims.session_id as string | undefined) ?? null,
  };
});

/**
 * Use in protected pages: returns the user or redirects to the login page.
 * For students it also enforces (on the server, every request):
 *  - single active session: an older login is signed out after a newer one
 *  - suspended accounts are signed out
 *  - a temporary password must be changed first (/change-password)
 */
export async function requireUser(nextPath = "/dashboard", opts: { allowPasswordChange?: boolean } = {}): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  const profile = await getCurrentProfile();
  if (profile && profile.role === "student") {
    if (profile.account_status !== "active") redirect("/auth/signout?reason=suspended");
    if (profile.active_session_id && profile.active_session_id !== user.sessionId) {
      redirect("/auth/signout?reason=session");
    }
    if (profile.must_change_password && !opts.allowPasswordChange) redirect("/change-password");
  }
  return user;
}

/**
 * Use in admin pages: returns the admin's profile, sends logged-out users to
 * login and non-admins to their student dashboard. The role is read from the
 * database on the server, never from the browser.
 */
export async function requireAdmin(nextPath = "/admin"): Promise<StudentProfile> {
  await requireUser(nextPath);
  const profile = await getCurrentProfile();
  if (profile?.role !== "admin") redirect("/dashboard");
  return profile;
}

/** Use in admin server actions: the admin's profile, or null if not an admin. */
export async function getAdmin(): Promise<StudentProfile | null> {
  const profile = await getCurrentProfile();
  return profile?.role === "admin" ? profile : null;
}

export type StudentProfile = {
  id: string;
  student_id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  college: string | null;
  role: "student" | "admin";
  created_at: string;
  account_status: "pending" | "active" | "suspended";
  batch_id: string | null;
  contact_email: string | null;
  must_change_password: boolean;
  active_session_id: string | null;
};

/** The logged-in user's own profile (RLS guarantees it can only be their own). */
export const getCurrentProfile = cache(async (): Promise<StudentProfile | null> => {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, student_id, full_name, email, phone, college, role, created_at, account_status, batch_id, contact_email, must_change_password, active_session_id")
    .eq("id", user.id)
    .single();

  if (error) {
    console.error("Failed to load profile:", error.message);
    return null;
  }
  return data as StudentProfile;
});
