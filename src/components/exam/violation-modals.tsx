"use client";

import { AlertTriangle, LoaderCircle, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

const dtFmt = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Dhaka",
});

export function TabWarningModal({
  open,
  violationCount,
  onContinue,
}: {
  open: boolean;
  violationCount: number;
  onContinue: () => void;
}) {
  if (!open) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="tab-warning-title"
      aria-describedby="tab-warning-desc"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl border border-amber-300 bg-background p-5 shadow-2xl sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex size-11 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
            <AlertTriangle className="size-6" aria-hidden />
          </span>
          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900 tabular-nums">
            Warning Count: {violationCount}/2
          </span>
        </div>

        <h2 id="tab-warning-title" className="mt-4 text-lg font-bold tracking-tight text-foreground sm:text-xl">
          WARNING – TAB SWITCH DETECTED
        </h2>

        <p id="tab-warning-desc" className="mt-2.5 text-sm leading-relaxed text-foreground">
          WARNING! You have switched away from your examination window. Please do not switch tabs again. If you leave the
          examination page one more time, your examination will be automatically submitted.
        </p>

        <p className="mt-2 text-xs text-muted-foreground">
          Please return to the exam and do not switch tabs again.
        </p>

        <div className="mt-5 flex justify-end">
          <Button type="button" onClick={onContinue} className="h-11 w-full sm:w-auto sm:px-6" autoFocus>
            I Understand – Continue Exam
          </Button>
        </div>
      </div>
    </div>
  );
}

export function AutoSubmittedModal({
  open,
  pendingSync,
  syncError,
  submittedAt,
  onRetry,
  onViewResult,
}: {
  open: boolean;
  pendingSync: boolean;
  syncError?: string;
  submittedAt: string | null;
  onRetry: () => void;
  onViewResult: () => void;
}) {
  if (!open) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="auto-submit-title"
      aria-describedby="auto-submit-desc"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-destructive/40 bg-background p-5 shadow-2xl sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex size-11 items-center justify-center rounded-xl bg-destructive/15 text-destructive">
            <ShieldAlert className="size-6" aria-hidden />
          </span>
          <span className="rounded-full bg-destructive/15 px-3 py-1 text-xs font-bold text-destructive tabular-nums">
            Warning Count: 2/2
          </span>
        </div>

        <h2 id="auto-submit-title" className="mt-4 text-lg font-bold tracking-tight text-destructive sm:text-xl">
          EXAM AUTOMATICALLY SUBMITTED
        </h2>

        <p id="auto-submit-desc" className="mt-2.5 text-sm leading-relaxed text-foreground">
          Your examination has been automatically submitted because you switched tabs for the second time.
        </p>

        <p className="mt-2 text-xs text-muted-foreground">
          You have exceeded the permitted tab-switch limit. Your latest answers are locked and no further edits are allowed.
        </p>

        {submittedAt && !Number.isNaN(Date.parse(submittedAt)) && (
          <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
            Submitted at: <strong className="text-foreground">{dtFmt.format(new Date(submittedAt))}</strong>
          </p>
        )}

        {pendingSync ? (
          <div className="mt-5 flex items-center justify-center gap-2 rounded-xl border bg-muted/40 px-4 py-3 text-sm font-medium">
            <LoaderCircle className="size-4 animate-spin text-primary" aria-hidden />
            Saving latest answers &amp; finalizing submission…
          </div>
        ) : syncError ? (
          <div className="mt-4 space-y-3">
            <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
              {syncError}
            </p>
            <Button type="button" onClick={onRetry} className="h-11 w-full">
              Retry Auto-Submission
            </Button>
          </div>
        ) : (
          <div className="mt-5">
            <Button type="button" onClick={onViewResult} className="h-11 w-full" autoFocus>
              View Exam Result
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
