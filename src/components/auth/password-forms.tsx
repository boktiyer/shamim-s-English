"use client";

import { useActionState } from "react";
import { changePassword, forgotPassword, resendVerification, resetPassword } from "@/app/(auth)/actions";
import type { FormState } from "@/lib/auth/validation";
import { Button } from "@/components/ui/button";
import { FormAlert, FormField, SubmitButton } from "./form-parts";

/** Asks for an email and sends a reset link. */
export function ForgotPasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(forgotPassword, {});

  if (state.success) return <FormAlert type="success">{state.success}</FormAlert>;

  return (
    <form action={action} className="space-y-5" noValidate>
      {state.error && <FormAlert type="error">{state.error}</FormAlert>}
      <FormField
        name="identifier"
        label="Student ID or Email"
        type="text"
        autoComplete="username"
        autoCapitalize="characters"
        placeholder="e.g. 2627001"
        required
        defaultValue={state.values?.identifier}
        errors={state.fieldErrors?.identifier}
      />
      <SubmitButton pendingText="Sending link…">Send reset link</SubmitButton>
    </form>
  );
}

/**
 * Sets a new password: "reset" after an email link, "change" after a
 * temporary password or from the profile page.
 */
export function ResetPasswordForm({ mode = "reset" }: { mode?: "reset" | "change" }) {
  const [state, action] = useActionState<FormState, FormData>(mode === "change" ? changePassword : resetPassword, {});

  return (
    <form action={action} className="space-y-5" noValidate>
      {state.error && <FormAlert type="error">{state.error}</FormAlert>}
      <FormField
        name="password"
        label="New password"
        type="password"
        autoComplete="new-password"
        placeholder="At least 8 characters"
        hint="Use letters and at least one number."
        required
        errors={state.fieldErrors?.password}
      />
      <FormField
        name="confirmPassword"
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        placeholder="Type it again"
        required
        errors={state.fieldErrors?.confirmPassword}
      />
      <SubmitButton pendingText="Saving…">Update password</SubmitButton>
    </form>
  );
}

/** "Didn't get the email?" button on the verify-email page. */
export function ResendVerificationForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(resendVerification, {});

  return (
    <form action={action} className="space-y-4">
      {state.error && <FormAlert type="error">{state.error}</FormAlert>}
      {state.success && <FormAlert type="success">{state.success}</FormAlert>}
      <input type="hidden" name="email" value={email} />
      <Button type="submit" variant="outline" size="lg" disabled={pending} className="h-11 w-full">
        {pending ? "Sending…" : "Resend verification email"}
      </Button>
    </form>
  );
}
