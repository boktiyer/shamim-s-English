import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarClock, ClipboardList, Clock, FileCheck2 } from "lucide-react";
import { getActiveGuestSession, getGuestExams } from "@/lib/shared-exam";
import { buttonClass } from "@/lib/button-class";
import { Container } from "@/components/layout/container";
import { cn } from "@/lib/utils";
import { GuestSignOutButton, GuestStartExamButton } from "@/components/exam/guest-exam-forms";
import { DashboardSkeleton, EmptyState, PageHeader, Panel } from "@/components/dashboard/ui";

export const metadata: Metadata = {
  title: "Available Batch Exams",
  robots: { index: false },
};

const dtFmt = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Dhaka",
});

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function GuestExamsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Container className="max-w-4xl py-8 sm:py-12">
      <Suspense fallback={<DashboardSkeleton />}>
        <GuestExamsLobby searchParams={searchParams} />
      </Suspense>
    </Container>
  );
}

async function GuestExamsLobby({ searchParams }: { searchParams: SearchParams }) {
  const [session, params] = await Promise.all([getActiveGuestSession(), searchParams]);
  if (!session) redirect("/batch-exam?error=session");

  const rawTarget = typeof params.exam === "string" ? params.exam : "";
  const targetExamId = /^[0-9a-f-]{36}$/i.test(rawTarget) ? rawTarget : undefined;
  const rawExams = await getGuestExams(session);
  const exams = targetExamId
    ? [...rawExams].sort((a, b) => (a.id === targetExamId ? -1 : b.id === targetExamId ? 1 : 0))
    : rawExams;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${session.studentName}${session.studentRoll ? ` (${session.studentRoll})` : ""}`}
        description={`${session.accessLabel}${session.batchName ? ` · ${session.batchName}` : ""}`}
        action={<GuestSignOutButton label="Exit Exam Hall" />}
      />

      {exams.length === 0 ? (
        <Panel>
          <EmptyState
            icon={ClipboardList}
            title="No exams available right now"
            text="Your teacher has not published or enabled any exams for this batch login yet."
          />
        </Panel>
      ) : (
        <ul className="space-y-4">
          {exams.map((e) => {
            const isTarget = e.id === targetExamId;
            const canStart = (e.inProgressId || (e.state === "live" && e.attemptsLeft > 0)) && e.questionCount > 0;
            return (
              <li
                key={e.id}
                className={cn(
                  "rounded-2xl border bg-card p-5 shadow-xs sm:p-6",
                  isTarget && "border-primary ring-2 ring-primary/20"
                )}
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-h3">{e.title}</h2>
                      {isTarget && (
                        <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground">
                          Selected Exam
                        </span>
                      )}
                      <span
                        className={
                          e.state === "live"
                            ? "rounded-full bg-success/15 px-2.5 py-0.5 text-xs font-semibold text-success"
                            : e.state === "upcoming"
                              ? "rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300"
                              : "rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground"
                        }
                      >
                        {e.state === "live" ? "Live" : e.state === "upcoming" ? "Upcoming" : "Ended"}
                      </span>
                    </div>

                    {e.description && (
                      <p className="text-sm text-muted-foreground">{e.description}</p>
                    )}

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground sm:text-sm">
                      <span className="inline-flex items-center gap-1">
                        <ClipboardList className="size-4" aria-hidden />
                        {e.questionCount} questions ({e.totalMarks} marks)
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-4" aria-hidden />
                        {e.duration_minutes} min
                      </span>
                      {e.negative_marking > 0 && (
                        <span>−{e.negative_marking} negative per wrong</span>
                      )}
                      <span>
                        Attempts: <strong>{e.attemptsUsed} / {e.maxAttempts}</strong>
                      </span>
                    </div>

                    {(e.start_at || e.end_at) && (
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <CalendarClock className="size-3.5" aria-hidden />
                        {e.start_at ? `Starts ${dtFmt.format(new Date(e.start_at))}` : "Open now"}
                        {e.end_at ? ` · Ends ${dtFmt.format(new Date(e.end_at))}` : ""}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-col gap-2 sm:items-end">
                    {canStart && (
                      <GuestStartExamButton
                        examId={e.id}
                        label={e.inProgressId ? "Resume Exam" : "Start Exam"}
                      />
                    )}
                    {!canStart && e.state === "live" && e.attemptsLeft <= 0 && (
                      <span className="rounded-lg bg-muted px-3 py-1.5 text-xs font-medium text-muted-foreground">
                        Attempt limit reached
                      </span>
                    )}
                    {e.latestResult && (
                      <Link
                        href={`/batch-exam/result/${e.latestResult.id}`}
                        className={buttonClass({ variant: "outline", size: "sm", className: "h-10 gap-1.5 px-4" })}
                      >
                        <FileCheck2 className="size-4" aria-hidden />
                        View Result ({e.latestResult.score} / {e.totalMarks})
                      </Link>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
