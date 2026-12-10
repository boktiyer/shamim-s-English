"use client";

import { useActionState, useState } from "react";
import { Check, Copy, LoaderCircle, Pencil } from "lucide-react";
import { saveSharedAccess } from "@/app/admin/shared-exams/actions";
import type { FormState } from "@/lib/auth/validation";
import type { SharedAccessRow } from "@/lib/shared-exam";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/auth/form-parts";
import { Checkbox, Field, Select, TextInput } from "./fields";
import { useActionToast } from "./toast";

type Option = { value: string; label: string };
type ExamOption = { id: string; title: string; status: string };

const err = (s: FormState, k: string) =>
  s.fieldErrors?.[k]?.[0] ? <span className="text-xs text-destructive">{s.fieldErrors[k]![0]}</span> : null;

/** Copy-to-clipboard button for the /batch-exam login URL. */
export function CopyUrlButton({ url, label = "Copy Login Link" }: { url: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={async () => {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }}
      className="h-10 gap-1.5 px-3"
    >
      {copied ? <Check className="size-4 text-success" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      {copied ? "Copied!" : label}
    </Button>
  );
}

export function SharedAccessForm({
  access,
  batches,
  exams,
  defaultExpiresValue = "",
}: {
  access?: SharedAccessRow;
  batches: Option[];
  exams: ExamOption[];
  defaultExpiresValue?: string;
}) {
  const [state, formAction, pending] = useActionState(saveSharedAccess, {});
  useActionToast(state);

  return (
    <form action={formAction} className="space-y-4">
      {access && <input type="hidden" name="id" value={access.id} />}
      {state.error && <FormAlert type="error">{state.error}</FormAlert>}
      {state.success && <FormAlert type="success">{state.success}</FormAlert>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Label / Title">
          <TextInput
            name="label"
            required
            defaultValue={access?.label ?? ""}
            placeholder="e.g. HSC 28 Friday Model Test"
          />
          {err(state, "label")}
        </Field>

        <Field label="Shared Username">
          <TextInput
            name="username"
            required
            defaultValue={access?.username ?? ""}
            placeholder="e.g. hsc28-friday"
            className="font-mono lowercase"
          />
          {err(state, "username")}
        </Field>

        <Field label={access ? "New Password (leave blank to keep)" : "Shared Password"}>
          <TextInput
            name="password"
            type="text"
            required={!access}
            placeholder={access ? "Leave blank to keep existing" : "e.g. Exam@2026"}
          />
          {err(state, "password")}
        </Field>

        <Field label="Permitted Batch">
          <Select
            name="batchId"
            defaultValue={access?.batch_id ?? ""}
            options={[{ value: "", label: "All batches (use selected exams)" }, ...batches]}
          />
        </Field>

        <Field label="Attempt limit per student">
          <TextInput
            name="attemptLimit"
            type="number"
            min={1}
            max={50}
            required
            defaultValue={access?.attempt_limit ?? 1}
          />
          {err(state, "attemptLimit")}
        </Field>

        <Field label="Disable automatically after (optional, BD time)">
          <TextInput
            name="expiresAt"
            type="datetime-local"
            defaultValue={defaultExpiresValue}
          />
          {err(state, "expiresAt")}
        </Field>
      </div>

      <div>
        <p className="mb-2 text-sm font-medium">
          Permitted Examinations{" "}
          <span className="font-normal text-muted-foreground">
            (leave unchecked to allow all published exams of the selected batch)
          </span>
        </p>
        {exams.length === 0 ? (
          <p className="text-xs text-muted-foreground">No exams created yet.</p>
        ) : (
          <div className="grid max-h-48 gap-2 overflow-y-auto rounded-xl border bg-muted/20 p-3 sm:grid-cols-2">
            {exams.map((e) => (
              <label key={e.id} className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="examIds"
                  value={e.id}
                  defaultChecked={access?.examIds.includes(e.id) ?? false}
                  className="size-4 accent-primary"
                />
                <span className="truncate">
                  {e.title}
                  {e.status !== "published" && (
                    <span className="ml-1 text-xs text-amber-600">(draft)</span>
                  )}
                </span>
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
        <Checkbox
          name="isEnabled"
          label="Enable shared login immediately"
          defaultChecked={access ? access.is_enabled : true}
        />
        <Button type="submit" size="lg" disabled={pending} className="h-10 px-6">
          {pending && <LoaderCircle className="animate-spin" aria-hidden />}
          {access ? "Save Changes" : "Create Shared Login"}
        </Button>
      </div>
    </form>
  );
}

export function EditSharedAccessToggle({
  access,
  batches,
  exams,
  defaultExpiresValue,
}: {
  access: SharedAccessRow;
  batches: Option[];
  exams: ExamOption[];
  defaultExpiresValue: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen((v) => !v)}
        className="h-9 gap-1.5 px-3"
      >
        <Pencil className="size-3.5" aria-hidden />
        {open ? "Close Editor" : "Edit"}
      </Button>

      {open && (
        <div className="rounded-xl border bg-muted/30 p-4">
          <SharedAccessForm
            access={access}
            batches={batches}
            exams={exams}
            defaultExpiresValue={defaultExpiresValue}
          />
        </div>
      )}
    </div>
  );
}
