"use client";

import { useActionState } from "react";
import { LoaderCircle } from "lucide-react";
import { saveExam, saveQuestion } from "@/app/admin/exams/actions";
import type { FormState } from "@/lib/auth/validation";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/auth/form-parts";
import { Field, Select, TextArea, TextInput } from "./fields";
import { useActionToast } from "./toast";

type Option = { value: string; label: string };

export type ExamFormValues = {
  id: string;
  title: string;
  description: string;
  durationMinutes: string;
  marksPerQuestion: string;
  negativeMarking: string;
  passMark: string;
  startAt: string;
  endAt: string;
  maxAttempts: string;
  reviewPolicy: string;
  status: string;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  isPublicDemo: boolean;
  batchIds: string[];
};

const FieldError = ({ s, k }: { s: FormState; k: string }) =>
  s.fieldErrors?.[k]?.[0] ? <span className="text-sm text-destructive">{s.fieldErrors[k]![0]}</span> : null;

function Submit({ pending, label }: { pending: boolean; label: string }) {
  return (
    <Button type="submit" size="lg" disabled={pending} className="h-11 px-5">
      {pending && <LoaderCircle className="animate-spin" aria-hidden />}
      {label}
    </Button>
  );
}

function Toggle({ name, label, hint, defaultChecked }: { name: string; label: string; hint?: string; defaultChecked: boolean }) {
  return (
    <label className="flex min-h-11 items-start gap-3 rounded-lg border p-3">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-0.5 size-5 accent-primary" />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
}

/** Create / edit exam settings. Times are Bangladesh time. */
export function ExamForm({ exam, batches }: { exam: ExamFormValues; batches: Option[] }) {
  const [state, action, pending] = useActionState(saveExam, {});
  useActionToast(state);
  const v = (k: keyof ExamFormValues) => (state.values?.[k] ?? exam[k]) as string;

  return (
    <form action={action} className="space-y-5" noValidate>
      {state.error && <FormAlert type="error">{state.error}</FormAlert>}
      <input type="hidden" name="id" value={exam.id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Title" className="sm:col-span-2">
          <TextInput name="title" required defaultValue={v("title")} aria-invalid={!!state.fieldErrors?.title} />
          <FieldError s={state} k="title" />
        </Field>
        <Field label="Description / instructions (optional)" className="sm:col-span-2">
          <TextArea name="description" defaultValue={v("description")} />
        </Field>
        <Field label="Duration (minutes)">
          <TextInput name="durationMinutes" type="number" min={1} max={600} required defaultValue={v("durationMinutes")} />
          <FieldError s={state} k="durationMinutes" />
        </Field>
        <Field label="Attempts allowed">
          <TextInput name="maxAttempts" type="number" min={1} max={50} required defaultValue={v("maxAttempts")} />
        </Field>
        <Field label="Marks per question">
          <TextInput name="marksPerQuestion" type="number" step="0.25" min={0.25} required defaultValue={v("marksPerQuestion")} />
        </Field>
        <Field label="Negative marks per wrong answer (0 = off)">
          <TextInput name="negativeMarking" type="number" step="0.05" min={0} required defaultValue={v("negativeMarking")} />
        </Field>
        <Field label="Pass mark">
          <TextInput name="passMark" type="number" step="0.5" min={0} required defaultValue={v("passMark")} />
        </Field>
        <Field label="Show answers & explanations">
          <Select
            name="reviewPolicy"
            defaultValue={v("reviewPolicy")}
            options={[
              { value: "after_submit", label: "Right after the student submits" },
              { value: "after_end", label: "After the exam end time" },
              { value: "never", label: "Never (score only)" },
            ]}
          />
        </Field>
        <Field label="Starts (Bangladesh time, optional)">
          <TextInput name="startAt" type="datetime-local" defaultValue={v("startAt")} />
        </Field>
        <Field label="Ends (Bangladesh time, optional)">
          <TextInput name="endAt" type="datetime-local" defaultValue={v("endAt")} />
          <FieldError s={state} k="endAt" />
        </Field>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Batches that can take this exam</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {batches.map((b) => (
            <label key={b.value} className="flex min-h-11 items-center gap-3 rounded-lg border px-3">
              <input type="checkbox" name="batchIds" value={b.value} defaultChecked={exam.batchIds.includes(b.value)} className="size-5 accent-primary" />
              <span className="text-sm">{b.label}</span>
            </label>
          ))}
        </div>
        <FieldError s={state} k="batchIds" />
      </fieldset>

      <div className="grid gap-2 sm:grid-cols-3">
        <Toggle name="shuffleQuestions" label="Shuffle questions" hint="Different order for each student" defaultChecked={exam.shuffleQuestions} />
        <Toggle name="shuffleOptions" label="Shuffle options" hint="A–D in a different order" defaultChecked={exam.shuffleOptions} />
        <Toggle name="isPublicDemo" label="Public demo exam" hint="Anyone can try it from the homepage (no login, nothing saved)" defaultChecked={exam.isPublicDemo} />
      </div>

      <div className="flex flex-wrap items-end gap-4 border-t pt-5">
        <Field label="Status" className="w-56">
          <Select name="status" defaultValue={v("status")} options={[{ value: "draft", label: "Draft (hidden)" }, { value: "published", label: "Published" }]} />
        </Field>
        <Submit pending={pending} label={exam.id ? "Save exam" : "Create exam"} />
      </div>
    </form>
  );
}

export type QuestionFormValues = {
  id: string;
  question: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  answer: string;
  explanation: string;
  topic: string;
};

export const emptyQuestion: QuestionFormValues = { id: "", question: "", option_a: "", option_b: "", option_c: "", option_d: "", answer: "", explanation: "", topic: "" };

/** Add or edit one question (Bangla supported). */
export function QuestionForm({ examId, question = emptyQuestion }: { examId: string; question?: QuestionFormValues }) {
  const [state, action, pending] = useActionState(saveQuestion, {});
  useActionToast(state);
  const v = (k: keyof QuestionFormValues) => (state.error ? state.values?.[k] : undefined) ?? question[k];

  return (
    <form action={action} className="space-y-4" lang="bn">
      <input type="hidden" name="examId" value={examId} />
      <input type="hidden" name="id" value={question.id} />
      <Field label="Question">
        <TextArea name="question" required defaultValue={v("question")} className="min-h-20" aria-invalid={!!state.fieldErrors?.question} />
        <FieldError s={state} k="question" />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        {(["a", "b", "c", "d"] as const).map((l) => (
          <Field key={l} label={`Option ${l.toUpperCase()}`}>
            <TextInput name={`option_${l}`} required defaultValue={v(`option_${l}`)} aria-invalid={!!state.fieldErrors?.[`option_${l}`]} />
            <FieldError s={state} k={`option_${l}`} />
          </Field>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Correct answer">
          <Select
            name="answer"
            required
            defaultValue={v("answer")}
            options={[{ value: "", label: "Choose" }, ...["A", "B", "C", "D"].map((x) => ({ value: x, label: `Option ${x}` }))]}
          />
          <FieldError s={state} k="answer" />
        </Field>
        <Field label="Topic (optional)" className="sm:col-span-2">
          <TextInput name="topic" defaultValue={v("topic")} placeholder="e.g. Tense, Vocabulary" />
        </Field>
      </div>
      <Field label="Explanation (optional, shown in the review)">
        <TextArea name="explanation" defaultValue={v("explanation")} />
      </Field>
      <Submit pending={pending} label={question.id ? "Save question" : "Add question"} />
    </form>
  );
}
