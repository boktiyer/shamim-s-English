import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser, getCurrentProfile } from "@/lib/auth/dal";
import { AuthCard } from "@/components/auth/auth-card";
import { FormAlert } from "@/components/auth/form-parts";
import { ResetPasswordForm } from "@/components/auth/password-forms";

export const metadata: Metadata = { title: "Change password", robots: { index: false } };

export default function ChangePasswordPage() {
  return (
    <AuthCard title="Change your password" description="পাসওয়ার্ড পরিবর্তন করো। Choose a new password only you know.">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <ChangePasswordGate />
      </Suspense>
    </AuthCard>
  );
}

async function ChangePasswordGate() {
  await requireUser("/change-password", { allowPasswordChange: true });
  const profile = await getCurrentProfile();
  return (
    <div className="space-y-5">
      {profile?.must_change_password && (
        <FormAlert type="info">
          You logged in with a temporary password. Set your own password to continue. / অস্থায়ী পাসওয়ার্ড বদলে নিজের পাসওয়ার্ড দাও।
        </FormAlert>
      )}
      {profile?.student_id && (
        <p className="rounded-lg bg-muted px-4 py-3 text-sm">
          Student ID: <strong className="font-mono text-base">{profile.student_id}</strong>
        </p>
      )}
      <ResetPasswordForm mode="change" />
    </div>
  );
}
