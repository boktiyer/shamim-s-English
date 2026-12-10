"use client";

import { useActionState, useEffect } from "react";
import { LoaderCircle, Play } from "lucide-react";
import { startExam } from "@/app/exam/actions";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/auth/form-parts";

/** Start (or resume) button. The server creates the attempt and sets its deadline. */
export function StartExamButton({ examId, label }: { examId: string; label: string }) {
  const [state, action, pending] = useActionState(startExam, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="examId" value={examId} />
      {state.error && <FormAlert type="error">{state.error}</FormAlert>}
      <Button type="submit" size="lg" disabled={pending} className="h-12 w-full px-6 text-base sm:w-auto">
        {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Play data-icon="inline-start" aria-hidden />}
        {label}
      </Button>
    </form>
  );
}

/** Removes this attempt's offline copy once the result is shown. */
export function ClearExamStorage({ attemptId }: { attemptId: string }) {
  useEffect(() => {
    try {
      localStorage.removeItem(`exam-answers:${attemptId}`);
      localStorage.removeItem(`exam-pending-violation:${attemptId}`);
      localStorage.removeItem(`exam-tabs:${attemptId}`);
    } catch {
      /* ignore */
    }
  }, [attemptId]);
  return null;
}
