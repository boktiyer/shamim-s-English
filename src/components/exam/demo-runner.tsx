"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { LoaderCircle } from "lucide-react";
import { gradeDemo, type DemoResult } from "@/app/exam/actions";
import type { DemoExam } from "@/lib/exams";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/auth/form-parts";
import { buttonClass } from "@/lib/button-class";
import { cn } from "@/lib/utils";

/** Free sample exam: answer, submit, see score + review. Nothing is saved. */
export function DemoRunner({ exam }: { exam: DemoExam }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<DemoResult>();
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const answered = Object.keys(answers).length;

  if (result) {
    const pct = result.total_marks ? Math.max(0, Math.round((Number(result.score) / Number(result.total_marks)) * 100)) : 0;
    return (
      <div className="space-y-6">
        <div className="rounded-3xl bg-brand-gradient p-6 text-primary-foreground">
          <p className="text-sm opacity-80">Your score</p>
          <p className="font-heading text-5xl font-bold tabular-nums">
            {Number(result.score)}<span className="text-2xl opacity-80"> / {Number(result.total_marks)}</span>
          </p>
          <p className="mt-1">{pct}% · ✓ {result.correct} · ✗ {result.wrong} · – {result.skipped}</p>
        </div>
        <ol className="space-y-4" lang="bn">
          {result.review.map((q, i) => (
            <li key={q.id} className="rounded-2xl border bg-card p-4">
              <p className="font-medium whitespace-pre-line">{i + 1}. {q.text}</p>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {q.options.map((o) => (
                  <li
                    key={o.key}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-sm",
                      o.key === q.correct && "border-success bg-success/10 font-medium",
                      o.key === q.selected && o.key !== q.correct && "border-destructive bg-destructive/10"
                    )}
                  >
                    {o.key}) {o.text}
                  </li>
                ))}
              </ul>
              {q.explanation && <p className="mt-3 rounded-lg bg-muted/60 p-3 text-sm"><strong>Explanation:</strong> {q.explanation}</p>}
            </li>
          ))}
        </ol>
        <div className="rounded-2xl border bg-card p-5">
          <p className="font-semibold">Want full exams with ranking every week?</p>
          <Link href="/register" className={buttonClass({ size: "lg", className: "mt-3 h-12 px-6" })}>
            Register for a batch
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-24">
      <ol className="space-y-5" lang="bn">
        {exam.questions.map((q, i) => (
          <li key={q.id} className="rounded-2xl border bg-card p-4">
            <fieldset>
              <legend className="font-medium whitespace-pre-line">{i + 1}. {q.text}</legend>
              <div className="mt-3 space-y-2">
                {q.options.map((o) => {
                  const checked = answers[q.id] === o.key;
                  return (
                    <label
                      key={o.key}
                      className={cn(
                        "relative flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 px-3 py-2 has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                        checked ? "border-primary bg-primary/5" : "hover:border-primary/40"
                      )}
                    >
                      <input type="radio" name={q.id} value={o.key} checked={checked} onChange={() => setAnswers((a) => ({ ...a, [q.id]: o.key }))} className="sr-only" />
                      <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold", checked && "border-primary bg-primary text-primary-foreground")}>{o.key}</span>
                      {o.text}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </li>
        ))}
      </ol>
      {error && <FormAlert type="error">{error}</FormAlert>}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <p className="flex-1 text-sm">{answered}/{exam.questions.length} answered</p>
          <Button
            type="button"
            disabled={pending}
            className="h-12 px-6"
            onClick={() => {
              if (answered < exam.questions.length && !window.confirm("Some questions are not answered. Submit anyway?")) return;
              start(async () => {
                const res = await gradeDemo(answers);
                if ("error" in res) setError(res.error);
                else {
                  setResult(res);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }
              });
            }}
          >
            {pending && <LoaderCircle className="animate-spin" aria-hidden />}
            Submit & see score
          </Button>
        </div>
      </div>
    </div>
  );
}
