"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff, LoaderCircle, LogOut, Play, UserCheck } from "lucide-react";
import {
  createGuestIdentity,
  signOutGuest,
  startGuestExam,
  verifySharedCredentials,
  type GuestAuthState,
} from "@/app/batch-exam/actions";
import { FormAlert } from "@/components/auth/form-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function FieldErr({ state, name }: { state: GuestAuthState; name: string }) {
  const msg = state.fieldErrors?.[name]?.[0];
  return msg ? <p className="text-xs text-destructive">{msg}</p> : null;
}

export function SharedLoginForm({
  notice,
  examId,
}: {
  notice?: { type: "error" | "info"; text: string };
  examId?: string;
}) {
  const [state, action, pending] = useActionState(verifySharedCredentials, {});
  const [show, setShow] = useState(false);

  return (
    <form action={action} className="space-y-4">
      {examId && <input type="hidden" name="examId" value={examId} />}
      {notice && <FormAlert type={notice.type}>{notice.text}</FormAlert>}
      {state.error && <FormAlert type="error">{state.error}</FormAlert>}

      <div className="space-y-1.5">
        <Label htmlFor="batch-username">Batch Username / ব্যাচ ইউজারনেম</Label>
        <Input
          id="batch-username"
          name="username"
          required
          autoCapitalize="none"
          autoComplete="username"
          placeholder="e.g. hsc28-friday"
          className="h-11"
        />
        <FieldErr state={state} name="username" />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="batch-password">Shared Password / পাসওয়ার্ড</Label>
        <div className="relative">
          <Input
            id="batch-password"
            name="password"
            type={show ? "text" : "password"}
            required
            autoComplete="current-password"
            placeholder="Enter shared exam password"
            className="h-11 pr-11"
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            aria-label={show ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground"
          >
            {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        </div>
        <FieldErr state={state} name="password" />
      </div>

      <Button type="submit" size="lg" disabled={pending} className="h-11 w-full">
        {pending && <LoaderCircle className="animate-spin" aria-hidden />}
        Continue to Exam
      </Button>
    </form>
  );
}

export function GuestIdentifyForm({ accessLabel, examId }: { accessLabel: string; examId?: string }) {
  const [state, action, pending] = useActionState(createGuestIdentity, {});

  return (
    <form action={action} className="space-y-4">
      {examId && <input type="hidden" name="examId" value={examId} />}
      <div className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm">
        <p className="font-semibold text-primary">{accessLabel}</p>
        <p className="mt-0.5 text-xs text-muted-foreground" lang="bn">
          তোমার নিজের নাম ও কলেজের নাম (এবং চাইলে রোল) লিখো যাতে রেজাল্ট ও র‍্যাংক আলাদাভাবে সেভ থাকে।
        </p>
      </div>

      {state.error && <FormAlert type="error">{state.error}</FormAlert>}

      <div className="space-y-1.5">
        <Label htmlFor="guest-name">Your Full Name / তোমার পূর্ণ নাম *</Label>
        <Input
          id="guest-name"
          name="studentName"
          required
          autoComplete="name"
          placeholder="e.g. Nusrat Jahan"
          className="h-11"
        />
        <FieldErr state={state} name="studentName" />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="guest-college">College Name / কলেজের নাম (Optional)</Label>
        <Input
          id="guest-college"
          name="studentCollege"
          maxLength={40}
          placeholder="e.g. Chittagong College"
          className="h-11"
        />
        <FieldErr state={state} name="studentCollege" />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="guest-roll">Roll Number / রোল নম্বর (Optional)</Label>
        <Input
          id="guest-roll"
          name="studentRoll"
          maxLength={20}
          placeholder="e.g. 104"
          className="h-11"
        />
        <FieldErr state={state} name="studentRoll" />
      </div>

      <Button type="submit" size="lg" disabled={pending} className="h-11 w-full gap-2">
        {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <UserCheck className="size-4" aria-hidden />}
        Enter Exam Hall
      </Button>
    </form>
  );
}

export function GuestStartExamButton({ examId, label }: { examId: string; label: string }) {
  const [state, action, pending] = useActionState(startGuestExam, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="examId" value={examId} />
      {state.error && <FormAlert type="error">{state.error}</FormAlert>}
      <Button type="submit" size="lg" disabled={pending} className="h-11 w-full gap-2 px-5 sm:w-auto">
        {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Play className="size-4" aria-hidden />}
        {label}
      </Button>
    </form>
  );
}

export function GuestSignOutButton({ label = "Switch / Exit" }: { label?: string }) {
  return (
    <form action={signOutGuest}>
      <Button type="submit" variant="outline" size="sm" className="h-10 gap-1.5 px-3">
        <LogOut className="size-4" aria-hidden />
        {label}
      </Button>
    </form>
  );
}
