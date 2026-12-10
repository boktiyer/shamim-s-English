import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowDown, ArrowLeft, ArrowUp, ListPlus, Settings2, Upload } from "lucide-react";
import { requireAdmin } from "@/lib/auth/dal";
import { siteConfig } from "@/lib/site-config";
import { createClient } from "@/lib/supabase/server";
import { batchOptions, getAdminBatches } from "@/lib/admin/accounts-data";
import { getAdminExam, toDhakaInput } from "@/lib/admin/exams-data";
import { deleteExam, deleteQuestion, duplicateExam, moveQuestion, publishExam } from "../actions";
import { DashboardSkeleton, PageHeader, Panel } from "@/components/dashboard/ui";
import { StatusPill } from "@/components/admin/ui";
import { ActionButton } from "@/components/admin/forms";
import { CopyUrlButton } from "@/components/admin/shared-exam-forms";
import { ExamForm, QuestionForm } from "@/components/admin/exam-forms";
import { QuestionImport } from "@/components/admin/question-import";
import { FormAlert } from "@/components/auth/form-parts";
import { buttonClass } from "@/lib/button-class";

export const metadata: Metadata = { title: "Edit exam" };

/** True when the ISO time is later than now. */
function isFuture(iso: string | null) {
  return !!iso && Date.parse(iso) > Date.now();
}

export default function EditExamPage({ params, searchParams }: PageProps<"/admin/exams/[examId]">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <EditExam params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function EditExam({ params, searchParams }: Pick<PageProps<"/admin/exams/[examId]">, "params" | "searchParams">) {
  const { examId } = await params;
  await requireAdmin(`/admin/exams/${examId}`);
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(examId)) notFound();
  const [data, batches] = await Promise.all([getAdminExam(examId), getAdminBatches()]);
  if (!data) notFound();
  const { exam, questions } = data;
  const supabase = await createClient();
  const { count: students } = exam.batchIds.length
    ? await supabase.from("batch_enrollments").select("profile_id", { count: "exact", head: true }).in("batch_id", exam.batchIds).eq("status", "active")
    : { count: 0 };
  const problems = [
    exam.status !== "published" && "It is a Draft. Open Exam settings, set Status to Published and save.",
    !exam.batchIds.length && "No batch is ticked. Tick the batch(es) in Exam settings.",
    exam.batchIds.length > 0 && !students && "The ticked batches have no active students yet. Approve a registration, add a student, or approve a course payment for that batch.",
    questions.length === 0 && "There are no questions.",
    isFuture(exam.start_at) && "The start time is in the future: students see it under Upcoming until then.",
    exam.end_at && !isFuture(exam.end_at) && "The end time has passed: students can no longer start it.",
  ].filter(Boolean) as string[];

  return (
    <div className="space-y-6">
      <Link href="/admin/exams" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Exams
      </Link>
      <PageHeader
        title={exam.title}
        description={`${questions.length} questions · ${exam.duration_minutes} min · ${exam.batchNames.join(", ") || "no batch yet"}`}
        action={
          <div className="flex flex-wrap gap-2">
            <StatusPill status={exam.status} />
            <CopyUrlButton url={`${siteConfig.url}/batch-exam?exam=${exam.id}`} label="Copy Exam Link" />
            <Link href={`/admin/results/${exam.id}`} className={buttonClass({ variant: "outline", className: "h-10 px-3" })}>Results</Link>
            <ActionButton action={duplicateExam} fields={{ id: exam.id }} label="Duplicate" />
          </div>
        }
      />
      {sp.created && <FormAlert type="success">Exam created.</FormAlert>}
      {problems.length ? (
        <FormAlert type="error">
          <p className="font-semibold">Students can&apos;t take this exam yet:</p>
          <ul className="mt-1 list-disc pl-5">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
          {exam.status !== "published" && exam.batchIds.length > 0 && questions.length > 0 && (
            <div className="mt-3">
              <ActionButton action={publishExam} fields={{ id: exam.id }} label="Publish now" variant="default" />
            </div>
          )}
        </FormAlert>
      ) : (
        <FormAlert type="success">Live: {students} active student{students === 1 ? "" : "s"} can see this exam in Dashboard → Exams.</FormAlert>
      )}
      {sp.duplicated && <FormAlert type="success">This is a copy (saved as draft). Change the title and schedule, then publish.</FormAlert>}
      {exam.status === "published" && questions.length === 0 && <FormAlert type="error">This exam is published but has no questions. Students can&apos;t start it.</FormAlert>}

      <Panel>
        <details>
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold">
            <Settings2 className="size-5 text-primary" aria-hidden /> Exam settings
          </summary>
          <div className="mt-5">
            <ExamForm
              batches={batchOptions(batches)}
              exam={{
                id: exam.id,
                title: exam.title,
                description: exam.description ?? "",
                durationMinutes: String(exam.duration_minutes),
                marksPerQuestion: String(exam.marks_per_question),
                negativeMarking: String(exam.negative_marking),
                passMark: String(exam.pass_mark),
                startAt: toDhakaInput(exam.start_at),
                endAt: toDhakaInput(exam.end_at),
                maxAttempts: String(exam.max_attempts),
                reviewPolicy: exam.review_policy,
                status: exam.status,
                shuffleQuestions: exam.shuffle_questions,
                shuffleOptions: exam.shuffle_options,
                isPublicDemo: exam.is_public_demo,
                batchIds: exam.batchIds,
              }}
            />
            <div className="mt-6 border-t pt-4">
              <ActionButton
                action={deleteExam}
                fields={{ id: exam.id }}
                label="Delete exam"
                variant="destructive"
                confirmText={`Delete "${exam.title}" with all its questions and ${exam.attemptCount} attempts? This cannot be undone.`}
              />
            </div>
          </div>
        </details>
      </Panel>

      <Panel>
        <details open={questions.length === 0}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold">
            <ListPlus className="size-5 text-primary" aria-hidden /> Add a question
          </summary>
          <div className="mt-5">
            <QuestionForm examId={exam.id} />
          </div>
        </details>
      </Panel>

      <Panel>
        <details>
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold">
            <Upload className="size-5 text-primary" aria-hidden /> Import questions (CSV, Excel or paste)
          </summary>
          <div className="mt-5">
            <QuestionImport examId={exam.id} existing={questions.map((q) => q.question_text)} />
          </div>
        </details>
      </Panel>

      <section aria-labelledby="questions-heading" className="space-y-3">
        <h2 id="questions-heading" className="text-h3">Questions ({questions.length})</h2>
        {questions.length === 0 && <p className="text-muted-foreground">No questions yet.</p>}
        <ol className="space-y-3" lang="bn">
          {questions.map((q, i) => (
            <li key={q.id} className="rounded-2xl border bg-card p-4">
              <details>
                <summary className="flex cursor-pointer list-none gap-3">
                  <span className="font-semibold tabular-nums">{i + 1}.</span>
                  <div className="min-w-0 flex-1">
                    <p className="whitespace-pre-line">{q.question_text}</p>
                    <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                      {(["A", "B", "C", "D"] as const).map((l) => (
                        <li key={l} className={l === q.correct_option ? "font-semibold text-success" : "text-muted-foreground"}>
                          {l}) {q[`option_${l.toLowerCase()}` as "option_a"]}
                        </li>
                      ))}
                    </ul>
                    {q.topic && <p className="mt-1 text-xs text-muted-foreground">Topic: {q.topic}</p>}
                  </div>
                  <span className="shrink-0 text-sm font-medium text-primary">Edit</span>
                </summary>
                <div className="mt-4 border-t pt-4">
                  <QuestionForm
                    examId={exam.id}
                    question={{
                      id: q.id, question: q.question_text, option_a: q.option_a, option_b: q.option_b, option_c: q.option_c,
                      option_d: q.option_d, answer: q.correct_option, explanation: q.explanation ?? "", topic: q.topic ?? "",
                    }}
                  />
                </div>
              </details>
              <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
                {i > 0 && (
                  <form action={async (fd) => { "use server"; await moveQuestion({}, fd); }}>
                    <input type="hidden" name="id" value={q.id} />
                    <input type="hidden" name="examId" value={exam.id} />
                    <input type="hidden" name="dir" value="up" />
                    <button type="submit" className="flex size-10 items-center justify-center rounded-lg border hover:bg-accent" aria-label={`Move question ${i + 1} up`}>
                      <ArrowUp className="size-4" aria-hidden />
                    </button>
                  </form>
                )}
                {i < questions.length - 1 && (
                  <form action={async (fd) => { "use server"; await moveQuestion({}, fd); }}>
                    <input type="hidden" name="id" value={q.id} />
                    <input type="hidden" name="examId" value={exam.id} />
                    <input type="hidden" name="dir" value="down" />
                    <button type="submit" className="flex size-10 items-center justify-center rounded-lg border hover:bg-accent" aria-label={`Move question ${i + 1} down`}>
                      <ArrowDown className="size-4" aria-hidden />
                    </button>
                  </form>
                )}
                <div className="ml-auto">
                  <ActionButton action={deleteQuestion} fields={{ id: q.id }} label="Delete" variant="destructive" confirmText={`Delete question ${i + 1}?`} />
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
