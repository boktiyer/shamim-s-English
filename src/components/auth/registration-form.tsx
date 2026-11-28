"use client";

import { useActionState } from "react";
import Link from "next/link";
import { requestRegistration } from "@/app/(auth)/actions";
import type { FormState } from "@/lib/auth/validation";
import { FormAlert, FormField, SubmitButton } from "./form-parts";
import { buttonClass } from "@/lib/button-class";

type Option = { value: string; label: string };

const selectClass =
  "h-11 w-full rounded-lg border border-input bg-background px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive sm:text-sm";

/** Public batch registration: creates a PENDING request for admin approval. */
export function RegistrationForm({ batches, paymentMethods }: { batches: Option[]; paymentMethods: Option[] }) {
  const [state, action] = useActionState<FormState, FormData>(requestRegistration, {});
  const v = state.values ?? {};
  const err = state.fieldErrors ?? {};

  if (state.success) {
    return (
      <div className="space-y-5">
        <FormAlert type="success">{state.success}</FormAlert>
        <Link href="/" className={buttonClass({ variant: "outline", size: "lg", className: "h-11 w-full" })}>
          Back to home
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-5" noValidate>
      {state.error && <FormAlert type="error">{state.error}</FormAlert>}
      <FormField name="fullName" label="Full name / পূর্ণ নাম" autoComplete="name" required defaultValue={v.fullName} errors={err.fullName} />
      <FormField name="phone" label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" placeholder="01712345678" required defaultValue={v.phone} errors={err.phone} />
      <FormField name="email" label="Email (optional)" type="email" autoComplete="email" hint="Your password can be emailed to you if you add one." defaultValue={v.email} errors={err.email} />
      <FormField name="college" label="College (optional)" defaultValue={v.college} errors={err.college} />

      <div className="space-y-2">
        <label htmlFor="field-batchId" className="text-sm font-medium">Batch / ব্যাচ</label>
        <select id="field-batchId" name="batchId" required defaultValue={v.batchId ?? ""} aria-invalid={!!err.batchId} className={selectClass}>
          <option value="" disabled>Choose your batch</option>
          {batches.map((b) => (
            <option key={b.value} value={b.value}>{b.label}</option>
          ))}
        </select>
        {err.batchId && <p className="text-sm text-destructive">{err.batchId[0]}</p>}
      </div>

      <fieldset className="space-y-4 rounded-xl border p-4">
        <legend className="px-1 text-sm font-medium">Payment (optional) / পেমেন্ট</legend>
        <div className="space-y-2">
          <label htmlFor="field-paymentMethod" className="text-sm font-medium">Paid with</label>
          <select id="field-paymentMethod" name="paymentMethod" defaultValue={v.paymentMethod ?? ""} className={selectClass}>
            <option value="">Not paid yet</option>
            {paymentMethods.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </div>
        <FormField name="transactionId" label="Transaction ID (TrxID)" autoCapitalize="characters" spellCheck={false} placeholder="e.g. 9A7B6C5D4E" defaultValue={v.transactionId} errors={err.transactionId} />
      </fieldset>

      <SubmitButton pendingText="Sending…">Send request</SubmitButton>
    </form>
  );
}
