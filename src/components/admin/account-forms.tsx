"use client";

import { useActionState, useState } from "react";
import { Check, Copy, Download, LoaderCircle, MessageCircle, TriangleAlert } from "lucide-react";
import type { AccountState, CredentialView } from "@/app/admin/account-actions";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/auth/form-parts";
import { toCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";
import { useActionToast } from "./toast";

type Action = (prev: AccountState, fd: FormData) => Promise<AccountState>;

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
      className="inline-flex h-10 items-center gap-1.5 rounded-lg border bg-background px-3 text-sm font-medium hover:bg-accent"
      aria-label={`Copy ${label}`}
    >
      {done ? <Check className="size-4 text-success" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      {done ? "Copied" : label}
    </button>
  );
}

/** Generated Student IDs + temporary passwords. Shown ONCE (never stored in readable form). */
export function CredentialsPanel({ credentials }: { credentials: CredentialView[] }) {
  if (!credentials.length) return null;
  const download = () => {
    const csv = toCsv([["student_id", "name", "phone", "temporary_password"], ...credentials.map((c) => [c.studentId, c.name, c.phone, c.password])]);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `student-credentials-${Date.now()}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-3 rounded-2xl border-2 border-amber-500/40 bg-amber-500/5 p-4">
      <p className="flex items-start gap-2 text-sm font-medium">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
        Save or send these now. Passwords are shown only once and can&apos;t be viewed again (you can reset them).
      </p>
      {credentials.length > 1 && (
        <Button type="button" variant="outline" onClick={download} className="h-10">
          <Download data-icon="inline-start" aria-hidden /> Download all as CSV
        </Button>
      )}
      <ul className="space-y-3">
        {credentials.map((c) => (
          <li key={c.studentId} className="rounded-xl border bg-background p-3">
            <p className="font-medium">{c.name}</p>
            <dl className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Student ID</dt>
                <dd className="font-mono text-lg font-bold select-all">{c.studentId}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Temporary password</dt>
                <dd className="font-mono text-lg font-bold select-all">{c.password}</dd>
              </div>
            </dl>
            {c.emailed && <p className="mt-1 text-xs text-success">Also emailed to the student.</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <CopyButton value={c.studentId} label="ID" />
              <CopyButton value={c.password} label="Password" />
              <CopyButton value={c.text} label="Message" />
              {c.phone && (
                <a
                  href={c.whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#25D366] px-3 text-sm font-semibold text-white hover:bg-[#1ebe5a]"
                >
                  <MessageCircle className="size-4" aria-hidden /> Share via WhatsApp
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Form for an account action; shows field errors, toasts and any generated credentials. */
export function AccountForm({
  action,
  children,
  submitLabel,
  className,
  resetOnSuccess = true,
}: {
  action: Action;
  children: (state: AccountState) => React.ReactNode;
  submitLabel: string;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  useActionToast(state);
  return (
    <div className="space-y-4">
      <form action={formAction} className={cn("space-y-4", className)} key={resetOnSuccess && state.credentials ? state.success : undefined}>
        {state.error && !state.credentials && <FormAlert type="error">{state.error}</FormAlert>}
        {children(state)}
        <Button type="submit" size="lg" disabled={pending} className="h-11 px-5">
          {pending && <LoaderCircle className="animate-spin" aria-hidden />}
          {submitLabel}
        </Button>
      </form>
      {state.rowErrors && state.rowErrors.length > 0 && (
        <FormAlert type="error">
          <ul className="list-disc pl-4">
            {state.rowErrors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </FormAlert>
      )}
      {state.credentials && <CredentialsPanel credentials={state.credentials} />}
    </div>
  );
}

/** One-click account action (approve, reset, suspend…) with optional confirm; shows credentials below. */
export function AccountButton({
  action,
  fields,
  label,
  confirmText,
  variant = "outline",
}: {
  action: Action;
  fields: Record<string, string>;
  label: string;
  confirmText?: string;
  variant?: "default" | "outline" | "destructive" | "secondary" | "ghost";
}) {
  const [state, formAction, pending] = useActionState(action, {});
  useActionToast(state);
  if (state.credentials) return <div className="w-full"><CredentialsPanel credentials={state.credentials} /></div>;
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (confirmText && !window.confirm(confirmText)) e.preventDefault();
      }}
    >
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Button type="submit" variant={variant} disabled={pending} className="h-10 px-3">
        {pending && <LoaderCircle className="animate-spin" aria-hidden />}
        {label}
      </Button>
    </form>
  );
}
